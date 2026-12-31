import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../public/vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {streamingForest,forestTriangleBudget,FOREST_CELL,buildSpatialIndex,spatialRangeIds} from '../public/proctree-forest-engine.js';
import {streamedGrassMaterials,streamedGrassWindow} from '../public/ground-grass.js?v=alpine-realism1';
import {Cover as C} from '../public/earth-cover.js?v=alpine-realism1';
import {decodeGrid,gridGeometry} from '../public/dolomites-grid.js';
import {prepareTerrainBuffers,terrainMesh,disposeTerrain,setTerrainMaterial} from '../public/terrain-mesh.js';

function record(key,triangles){
  const models=triangles.map(n=>{
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute([-.5,0,0,.5,0,0,0,1,0],3));
    g.setIndex(Array.from({length:3*n},(_,i)=>i%3));g.computeBoundingSphere();return g;
  });
  return {spec:{key,triangles},models,atlasData:{size:512}};
}
function fixture(opts){
  const root=new T.Group(),far=new T.PlaneGeometry(1,1).translate(0,.5,0),material=new T.MeshBasicMaterial();
  const forest=streamingForest(root,(parent,rec,lod,sites)=>{
    const mesh=new T.InstancedMesh(lod===3?far:rec.models[lod],material,sites.length);
    mesh.name=rec.spec.key+'/'+lod;mesh.userData.treeCasters=new Uint8Array(sites.length);
    mesh.userData.procSetQuality=d=>{mesh.userData.quality=d;};parent.add(mesh);return mesh;
  },opts);
  return {root,forest};
}
const site=(x,z)=>({x,z,matrix:new T.Matrix4().makeScale(5,10,5).setPosition(x,0,z),tint:new T.Color()});
test('triangle profile budgets actual selected geometry including active transition meshes',()=>{
  const {root,forest}=fixture({triangleMode:true,budget:8});
  const oak=record('oak',[15000,6000,4000]),shrub=record('shrub',[4000,1000,250]);
  forest.attach([{rec:oak,shrub:false,sites:Array.from({length:10},(_,i)=>site(0,5+i*2))},
    {rec:shrub,shrub:true,sites:Array.from({length:40},(_,i)=>site(20+i*.1,5))}]);
  const check=()=>{
    const s=forest.stats(),submitted=root.children.filter(m=>m.visible&&m.userData.forestLOD!==3).reduce((n,m)=>n+m.geometry.index.count/3*m.count,0);
    assert.equal(s.nearTriangles,submitted);assert.ok(submitted<=s.triangleBudget);
    assert.equal(s.nearTrees+s.impostors,50);
  };
  forest.update(null,0,0,0);check();assert.equal(forest.stats().triangleBudget,16000);
  forest.setDetail('high');forest.update(null,0,0,100);check();forest.update(null,0,0,600);check();
  forest.setDetail('low');forest.setBudget(32);forest.update(null,0,0,700);check();forest.update(null,0,0,1300);check();
  assert.ok(forest.stats().nearTrees>8);
  forest.setBudget(0);forest.update(null,0,0,1400);check();assert.equal(forest.stats().nearTriangles,0);
  assert.equal(forestTriangleBudget('distance'),1200000);
  forest.dispose();assert.equal(root.children.length,0);
});
test('coarse species batching merges adjacent former cells, retains exact placements and bounds HD priority',()=>{
  const {root,forest}=fixture({triangleMode:true,budget:0,hdLimit:1});
  const a=record('a',[10,10,10]),b=record('b',[10,10,10]);
  forest.attach([{rec:a,shrub:false,sites:[site(750,0),site(790,0)]},{rec:b,shrub:false,sites:[site(900,0)]}]);
  forest.update(null,750,0,0);
  assert.equal(FOREST_CELL,1536);assert.equal(forest.stats().batches,2);
  assert.equal(forest.stats().trees,3);assert.equal(forest.stats().hdSpecies,1);
  assert.ok(Number.isFinite(root.children.find(m=>m.name==='a/3').userData.quality));
  assert.equal(root.children.find(m=>m.name==='b/3').userData.quality,Infinity);
  forest.dispose();
});
test('spatial shadow query conservatively includes all nearby sphere intersections, excludes remote subcells',()=>{
  const spheres=new Float32Array(400*4),box=new T.Box3();
  for(let i=0;i<400;i++){const x=i%20*40,z=Math.floor(i/20)*40;spheres.set([x,4,z,6],i*4);box.expandByPoint(new T.Vector3(x,4,z));}
  box.expandByScalar(6);const spatial=buildSpatialIndex(spheres,400,box);
  const hits=spatialRangeIds(spatial,spheres,400,20,20,70),set=new Set(hits);
  assert.ok(hits.length<400);
  for(let i=0;i<400;i++)if(Math.hypot(spheres[i*4]-20,spheres[i*4+2]-20)<=76)assert.ok(set.has(i));
});
test('shared grass materials are reused across tiles and retired only after final release',()=>{
  const pool=streamedGrassMaterials(),a=pool.acquire('meadow',0),b=pool.acquire('meadow',1);
  assert.equal(a,b);assert.equal(pool.stats(),1);let disposed=0;a.addEventListener('dispose',()=>disposed++);
  pool.release('meadow');assert.equal(disposed,0);pool.release('meadow');assert.equal(disposed,1);assert.equal(pool.stats(),0);
  const group=new T.Group(),grid={east:0,north:0,latitude:55.7,longitude:12.5,land:new Uint8Array(4096).fill(C.meadow),cover:new Uint8Array(65536).fill(C.meadow)};
  const update=streamedGrassWindow(group,grid,()=>3,false,null,pool);
  update(-30,-30,null,1000);assert.ok(group.children.length);assert.ok(pool.stats());
  update(-1000,-1000,null,0);assert.equal(group.children.length,0);assert.equal(pool.stats(),0);
  update.dispose();
});
test('OSM tile reuses its picking geometry and unload does not dispose shared surface material',()=>{
  const grid=decodeGrid(new Float32Array(65*65).fill(10).buffer,32,32),data=gridGeometry(grid);
  data.meshBuffers=prepareTerrainBuffers(data,{x:0,z:0});assert.equal(data.meshBuffers.batches,null);
  const material=new T.MeshBasicMaterial(),mesh=terrainMesh(data,material);let disposed=0;material.addEventListener('dispose',()=>disposed++);
  assert.equal(mesh.userData.renderMeshes[0],mesh);assert.equal(mesh.children.length,0);assert.equal(mesh.matrixAutoUpdate,false);
  const next=new T.MeshBasicMaterial();setTerrainMaterial(mesh,next);assert.equal(mesh.material,next);disposeTerrain(mesh);assert.equal(mesh.userData.renderMeshes.length,0);assert.equal(disposed,0);
  material.dispose();next.dispose();
});
