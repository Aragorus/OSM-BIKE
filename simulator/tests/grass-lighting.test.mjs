import {bladeAtlas} from '../public/grass-assets.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../public/vendor/three.module.js';
import {grassWindow,grassTint,meadowTexture} from '../public/ground-grass.js?v=alpine-realism1';
import {SceneryShadows} from '../public/scenery-shadows.js';

test('grass interpolates real pixel colours and ignores missing or blue samples',()=>{
  const rgb=new Uint8Array(66*66*4);
  const a=4*(66+1);
  const sample=u=>grassTint(new T.Color(1,1,1),rgb,u,.5/64);
  assert.deepEqual(sample(.5/64).toArray(),[1,1,1]);
  rgb.set([40,85,155,255],a);
  assert.deepEqual(sample(.5/64).toArray(),[1,1,1]);
  rgb.set([130,105,66,1,65,112,52,240],a);
  const dry=sample(.5/64),mid=sample(1/64),fresh=sample(1.5/64);
  assert.ok(dry.r>dry.g&&fresh.g>fresh.r&&mid.r<dry.r&&mid.r>fresh.r);
});

test('grass uses a single regional cutout batch and a bounded near shadow pass',()=>{
  const scene=new T.Scene(),group=new T.Group();
  scene.add(group);
  const grid={east:0,north:0,land:new Uint8Array(4096).fill(1),cover:new Uint8Array(65536).fill(1)};
  const move=grassWindow(group,grid,()=>3,true);
  move(-100,-100);
  assert.equal(group.children.length,1);
  assert.equal(new Set(group.children.map(m=>m.material.map)).size,1);
  for(const [i,m] of group.children.entries()){
    assert.equal(m.geometry.index.count,24);
    assert.ok(m.material.isMeshLambertMaterial&&m.material.alphaTest>0&&m.receiveShadow);
    assert.ok(Array.from({length:6},(_,k)=>bladeAtlas(k)).includes(m.material.map));
    const data=m.material.map.image.data;
    let coverage=0;
    for(let k=3;k<data.length;k+=4)if(data[k]>82)coverage++;
    assert.ok(coverage>5000&&coverage<data.length/8);
  }
  const pos=new T.Vector3(-100,3,-100);
  const near=new SceneryShadows(scene,{includeGrass:true}),far=new SceneryShadows(scene);
  const shadows=near.select(group.children,pos,600);
  assert.equal(shadows.length,1);
  assert.equal(far.select(group.children,pos,600).length,0);
  for(const m of shadows){
    assert.ok(m.material.map&&m.material.alphaTest>.1);
    assert.ok(m.customDepthMaterial.map===m.material.map);
    const matrix=new T.Matrix4();
    for(let j=0;j<m.count;j++){
      m.getMatrixAt(j,matrix);
      assert.ok(new T.Vector3().setFromMatrixPosition(matrix).distanceTo(pos)<21);
    }
  }
  near.dispose();far.dispose();
});

test('one grass asset per climate, different climates reuse different assets',()=>{
  const grid={east:0,north:0,latitude:39,longitude:3,land:new Uint8Array(4096).fill(1),cover:new Uint8Array(65536).fill(1)};
  const region=(latitude,longitude)=>{
    const group=new T.Group(),move=grassWindow(group,{...grid,latitude,longitude},()=>3);
    move(-100,-100);
    assert.equal(group.children.length,1);
    assert.equal(move.streamSites.length,0);
    return {file:move.climate,map:group.children[0].material.map};
  };
  const mallorca=region(39,3),malaga=region(37,-4),dolomites=region(46,12),tropical=region(14,100);
  assert.deepEqual(mallorca,malaga);
  assert.equal(new Set([mallorca.file,dolomites.file,tropical.file]).size,3);
  assert.equal(new Set([mallorca.map,dolomites.map,tropical.map]).size,3);
});

test('grass window movement retains committed fade state by ID and keeps native membership stable',()=>{
  const group=new T.Group();
  const grid={east:0,north:0,latitude:39,longitude:3,land:new Uint8Array(4096).fill(1),cover:new Uint8Array(65536).fill(1)};
  const move=grassWindow(group,grid,()=>3,true,null,true);
  move(-100,-100);
  const old=new Map(move.streamSites.map(s=>[s.id,{x:s.x,z:s.z}]));
  const starts=new Map(move.streamSites.map(s=>['m2/'+s.id,42]));
  const key='reference/'+move.streamSites[0].file;
  const records=new Map([[key,{loaded:true,meshes:[{}],loadFade:{starts}}]]);
  move.sync(records);
  move(-108,-100);
  let retained=0,newSites=0;
  for(const s of move.streamSites){
    const value=s.mesh.geometry.attributes.referenceStart.getX(s.index);
    if(old.has(s.id)){
      assert.equal(value,42,'retained native plant must not flash its fallback while reindexing');
      assert.deepEqual({x:s.x,z:s.z},old.get(s.id));
      retained++;
    }else{
      assert.equal(value,1e8,'uncommitted plants must retain fallback');
      newSites++;
    }
  }
  assert.ok(retained>100&&newSites>0);
  const next=new Set(move.streamSites.map(s=>s.id));
  for(const [id,p] of old)if(Math.hypot(p.x+108,p.z+100)<50)assert.ok(next.has(id));
  move.sync(new Map());
  assert.ok(move.streamSites.every(s=>s.mesh.geometry.attributes.referenceStart.getX(s.index)===1e8));
});
