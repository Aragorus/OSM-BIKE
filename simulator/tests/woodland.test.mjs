import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../public/vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {woodlandGeometry,foliageAtlas,woodlandLibrary,treeHalf} from '../public/woodland.js?v=regional-landscape1';
import {createScenery} from '../public/dolomites-scenery.js?v=alpine-realism1';
import {decodeGrid} from '../public/dolomites-grid.js';

test('leaf panels have open space, bark stays opaque and every shape keeps the requested height',()=>{
  const map=foliageAtlas(),counts=Array(8).fill(0);
  for(let i=0;i<1024*512;i++)if(map.image.data[i*4+3]>117)counts[(i>>18)*4+((i%1024)>>8)]++;
  assert.equal(counts[7],65536);
  for(const n of counts.slice(0,7))assert.ok(n>12000&&n<39000);
  for(let i=0;i<=21;i++){
    const near=woodlandGeometry(i),far=woodlandGeometry(i,false);
    for(const g of [near,far]){
      assert.ok(g.attributes.position.array.every(Number.isFinite));
      assert.ok(Math.abs(g.boundingBox.max.y-1)<.00001);
      if(g.index)assert.ok(g.index.array.every(k=>k<g.attributes.position.count));
    }
    assert.ok((far.index?.count??far.attributes.position.count)<(near.index?.count??near.attributes.position.count));
    near.dispose();far.dispose();
  }
  map.dispose();
});

test('bush LODs overlap only in their transition and share geometry between tiles',()=>{
  const lib=woodlandLibrary(),a=new T.Group(),b=new T.Group(),sites=[[0,0,10,1.3,2]];
  const move=lib.populate(a,sites,{east:0,north:0});
  lib.populate(b,sites,{east:0,north:0});
  assert.equal(a.children[0].geometry,b.children[0].geometry);
  assert.equal(a.children[1].geometry,b.children[1].geometry);
  assert.equal(a.children[1].material.map,b.children[1].material.map);
  assert.equal(a.children[1].userData.treeSprite,true);
  const counts=()=>a.children.map(m=>m.count);
  move(0,0);assert.deepEqual(counts(),[1,0]);
  move(44,0);assert.deepEqual(counts(),[1,0]);
  lib.setMeshDistance(50);move(44,0);assert.deepEqual(counts(),[1,1]);
  move(105,0);assert.deepEqual(counts(),[0,1]);
  lib.setMeshDistance(150);move(105,0);assert.deepEqual(counts(),[1,0]);
  move(360,0);assert.deepEqual(counts(),[0,0]);
  for(const mesh of a.children.concat(b.children))mesh.dispose();
  lib.dispose();
});

test('changing tree mode preserves planting, skips native requests in original and releases old batches',()=>{
  const preview={scenery:(id,houses,trees)=>({houses,trees})};
  const scene=createScenery({x:0,z:0},{foliage:new T.Texture()},preview);
  const file={x:32,y:32};
  const grid=decodeGrid(new Float32Array(4225).fill(50).buffer,32,32);
  const scenery={trees:[[-7,-9,10,1],[-12,-5,1.4,2]],houses:[]};
  const models=Object.fromEntries([189927,189697].map(id=>[id,{type:'m2',skin:1,textures:[2],bounds:[0,0,0,1,1,10],vegetation:true}]));
  const planned=()=>{const ids=[];scene.planTrees(models,(_,p)=>ids.push(p.id));return ids;};
  scene.sync([file],new Map([['32/32',{file,data:{grid,scenery},segments:[]}]]));
  assert.equal(scene.counts.error,0);assert.equal(scene.counts.plants,2);
  assert.deepEqual(planned(),[]);
  const group=scene.root.children[0],initial=group.children.length;
  scene.setTreeMode('compare');
  assert.equal(treeHalf.legacy.value,-1);assert.equal(treeHalf.original.value,1);
  assert.equal(planned().length,2);
  assert.ok(group.children.length>initial);
  scene.setTreeMode('wow');assert.ok(group.children.every(m=>!m.userData.woodland));
  assert.equal(planned().length,2);
  scene.setTreeMode('original');assert.equal(group.children.length,initial);
  assert.deepEqual(planned(),[]);assert.equal(treeHalf.original.value,0);
  const oldMeshes=group.children.slice(),plantCount=scene.counts.plants;
  scene.setTreeMode('impostors');
  // The change is queued; unrelated tile groups are not torn down.
  assert.deepEqual(group.children,oldMeshes);
  scene.update(new T.Vector3());
  assert.equal(scene.root.children[0],group);
  assert.equal(scene.counts.plants,plantCount);
  assert.ok(group.children.filter(m=>m.userData.woodland).every(m=>m.userData.treeSprite));
  assert.deepEqual(planned(),[]);
  scene.setTreeMode('original');scene.update(new T.Vector3());
  assert.ok(group.children.some(m=>m.userData.woodlandNear));
  assert.equal(scene.counts.plants,plantCount);
  scene.dispose();assert.equal(group.children.length,0);
});

