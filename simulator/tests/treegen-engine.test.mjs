import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../public/vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {streamingForest,forestMeshWeight,FOREST_BLEND_MS} from '../public/proctree-forest-engine.js';
import {makeMaterial,makeDepth,PROC_IMPOSTOR_BRIGHTNESS,PROC_IMPOSTOR_LINEAR_GAIN} from '../public/proctree-vegetation.js?v=alpine-realism1';
import {streamedGrassWindow} from '../public/ground-grass.js?v=alpine-realism1';
import {Cover as C} from '../public/earth-cover.js?v=alpine-realism1';

function fixture(){
 const root=new T.Group(),rec={spec:{key:'oak'}},farGeo=new T.PlaneGeometry(1,1).translate(0,.5,0),nearGeo=new T.BoxGeometry(1,1,1).translate(0,.5,0),material=new T.MeshBasicMaterial();
 const engine=streamingForest(root,(parent,record,lod,sites)=>{
  const mesh=new T.InstancedMesh(lod===3?farGeo:nearGeo,material,sites.length);
  mesh.name=lod===3?'far':'near';mesh.userData.treeCasters=new Uint8Array(sites.length);
  mesh.userData.procSetQuality=()=>{};parent.add(mesh);return mesh;
 });
 const group=(start,n,onlySprite=false)=>[{rec,shrub:false,onlySprite,sites:Array.from({length:n},(_,i)=>{
  const k=start+i,x=5+k%40*3,z=5+Math.floor(k/40)*3;
  return {x,z,matrix:new T.Matrix4().makeScale(12,18,12).setPosition(x,0,z),tint:new T.Color(.6,.7,.5)};
 })}];
 return {root,rec,engine,group};
}

test('streamed TreeGen renderer shares far buffers across tiles and enforces a global near budget',()=>{
 const {root,engine,group}=fixture(),a=engine.attach(group(0,671)),b=engine.attach(group(671,671));
 engine.update(null,50,50,1);
 let stats=engine.stats();assert.equal(stats.trees,1342);assert.equal(stats.batches,1);assert.equal(stats.nearTrees,80);assert.equal(stats.drawCalls,2);
 const far=root.children.find(m=>m.name==='far'),near=root.children.find(m=>m.name==='near');
 assert.equal(far.count,1342);assert.equal(near.count,80);
 assert.equal(far.geometry.attributes.procMeshWeight.array.slice(0,far.count).filter(v=>v===1).length,80);
 assert.ok(far.userData.treeCasters.subarray(0,far.count).every(v=>v===1));
 assert.ok(near.userData.treeCasters.every(v=>v===0));
 const version=far.instanceMatrix.version,uploads=stats.uploads;
 engine.update(null,50,50,500);assert.equal(engine.stats().uploads,uploads);
 engine.update(null,70,70,600);assert.equal(far.instanceMatrix.version,version);
 engine.setBudget(32);engine.update(null,70,70,601);assert.equal(engine.stats().nearTrees,32);
 engine.setBudget(0);engine.update(null,70,70,602);assert.equal(engine.stats().nearTrees,0);assert.ok(far.geometry.attributes.procMeshWeight.array.slice(0,far.count).every(v=>v===0));
 a.dispose();engine.update(null,50,50,603);assert.equal(engine.stats().trees,671);assert.equal(root.children.find(m=>m.name==='far'),far);
 b.dispose();engine.update(null,50,50,604);assert.equal(root.children.length,0);
 engine.dispose();
});

test('screen visibility and the 150m limit constrain actual mesh promotion',()=>{
 const {root,engine,group}=fixture();engine.attach(group(0,1342));
 const camera=new T.PerspectiveCamera(60,1,.1,1000);camera.position.set(45,5,45);camera.lookAt(45,5,100);camera.updateMatrixWorld();
 engine.update(camera,45,45,1);const first=engine.stats().nearTrees;
 assert.ok(first>0&&first<=80);
 camera.position.set(1000,5,1000);camera.lookAt(1000,5,1010);
 engine.update(camera,1000,1000,200);assert.ok(engine.stats().nearTrees>0);
 engine.update(camera,1000,1000,700);assert.equal(engine.stats().nearTrees,0);
 engine.dispose();
});

test('TreeGen grass builds packed instanced cards within time budget and keeps map exclusions',()=>{
 const group=new T.Group(),grid={east:0,north:0,latitude:55.7,longitude:12.5,land:new Uint8Array(4096).fill(C.meadow),cover:new Uint8Array(65536).fill(C.meadow),clearTunnel:(x,z)=>x< -30};
 const move=streamedGrassWindow(group,grid,()=>3);
 move(-50,-50,null,0);assert.equal(group.children.length,0);
 move(-50,-50,null,1000);assert.ok(group.children.length>0);
 const mesh=group.children[0],g=mesh.geometry;
 assert.equal(g.isInstancedBufferGeometry,true);assert.equal(g.index.count,6);assert.ok(g.instanceCount>0);
 assert.ok(g.attributes.place.array.filter((v,i)=>i%4===0).every(x=>x< -29));
 assert.ok(group.children.every(m=>m.material===mesh.material));
 const shader={...T.ShaderLib.standard,uniforms:{}};mesh.material.onBeforeCompile(shader);
 assert.match(shader.vertexShader,/attribute vec4 place, shape, look, soilColor/);
 assert.match(shader.vertexShader,/grassPoint/);assert.match(shader.vertexShader,/smoothstep\(98\.,126\.,far\)/);
 move(-50,-50,null,1000);assert.equal(group.children[0],mesh);
 grid.buildingBounds=[[-500,-500,0,0]];
 move(-50,-50,null,0);assert.equal(group.children.length,0);
 move(-50,-50,null,1000);assert.equal(group.children.length,0);
 grid.buildingBounds=[];move(-50,-50,null,1000);assert.ok(group.children.length>0);
 move(-1000,-1000,null,0);assert.equal(group.children.length,0);
 move.dispose();assert.equal(group.children.length,0);
});


test('range and budget LOD changes crossfade using complementary per-instance weights without extra near meshes',()=>{
 const {root,engine,group}=fixture(),g=group(0,2),sites=g[0].sites;
 // A pair sufficiently separated for a priority swap in the same model batch.
 sites[0].x=0;sites[0].z=0;sites[0].matrix.setPosition(0,0,0);
 sites[1].x=110;sites[1].z=0;sites[1].matrix.setPosition(110,0,0);
 const initialHandle=engine.attach(g);engine.setBudget(1);engine.update(null,0,0,0);
 const far=root.children.find(m=>m.name==='far'),near=root.children.find(m=>m.name==='near');
 const phase=far.geometry.attributes.procMeshWeight,nearPhase=near.geometry.attributes.procMeshWeight;
 assert.equal(phase.getX(0),1);assert.equal(phase.getX(1),0);
 assert.equal(nearPhase.getX(0),1);const version=far.instanceMatrix.version;
 engine.update(null,110,0,100);assert.ok(phase.getX(0)>0&&phase.getX(0)<1);assert.equal(phase.getX(1),0);assert.equal(engine.stats().nearTrees,1);
 engine.update(null,110,0,200);assert.ok(phase.getX(0)>0&&phase.getX(0)<.6);assert.ok(Math.abs(nearPhase.getX(0)-phase.getX(0))<1e-6);
 engine.update(null,110,0,550);assert.equal(phase.getX(0),0);assert.ok(phase.getX(1)<.01);assert.equal(engine.stats().nearTrees,1);
 engine.update(null,110,0,760);assert.ok(phase.getX(1)>.45&&phase.getX(1)<.55);assert.equal(far.instanceMatrix.version,version);
 // Reversing the choice mid-fade does not jump to the opposite LOD.
 const before=phase.getX(1);engine.update(null,0,0,800);assert.ok(phase.getX(1)<before&&phase.getX(1)>0);assert.equal(phase.getX(0),0);
 engine.update(null,0,0,1300);assert.ok(phase.getX(0)<.01);assert.equal(phase.getX(1),0);
 engine.update(null,0,0,1800);assert.equal(phase.getX(0),1);
 // New tiles do not reset existing weight, tint or shadow placement.
 const more=engine.attach(group(30,1));engine.update(null,0,0,1900);const replacement=root.children.find(m=>m.name==='far');assert.equal(replacement.geometry.attributes.procMeshWeight.getX(0),1);
 assert.ok(replacement.userData.treeCasters.subarray(0,replacement.count).every(v=>v===1));
 more.dispose();
 initialHandle.dispose();engine.attach([{...g[0],sites:sites.map(site=>({...site,matrix:site.matrix.clone(),tint:site.tint.clone()}))}]);
 engine.update(null,0,0,2000);assert.equal(root.children.find(m=>m.name==='far').geometry.attributes.procMeshWeight.getX(0),1,'same placement retained across tile refresh');
 engine.dispose();assert.equal(root.children.length,0);
 assert.equal(forestMeshWeight(135),1);assert.equal(forestMeshWeight(150),0);assert.ok(Math.abs(forestMeshWeight(142.5)-.5)<1e-8);
 assert.equal(FOREST_BLEND_MS,420);
});

test('managed LOD dither masks are complementary and only visible impostors are darkened',()=>{
 const compile=(m,shader)=>{const copy={...shader,uniforms:{}};m.onBeforeCompile(copy);return copy;};
 const far=compile(makeMaterial(null,true,[0,0,1250,1650],null,true),T.ShaderLib.lambert);
 const near=compile(makeMaterial(null,false,[0,0,1e5,100001],null,true),T.ShaderLib.lambert);
 const shadow=compile(makeDepth(null,true),T.ShaderLib.depth);
 assert.match(far.vertexShader,/attribute float procMeshWeight/);assert.match(near.vertexShader,/attribute float procMeshWeight/);
 assert.match(far.fragmentShader,/if\(pattern<vProcMeshWeight\)discard/);assert.match(near.fragmentShader,/if\(pattern>=vProcMeshWeight\)discard/);
 const gain=PROC_IMPOSTOR_LINEAR_GAIN.toFixed(5);assert.ok(far.fragmentShader.includes('diffuseColor.rgb *= '+gain));assert.equal(PROC_IMPOSTOR_BRIGHTNESS,.6);
 assert.ok(!near.fragmentShader.includes('diffuseColor.rgb *= '+gain));assert.doesNotMatch(shadow.fragmentShader,/vProcMeshWeight/);assert.ok(!shadow.fragmentShader.includes('diffuseColor.rgb *= '+gain));
});

test('both tree and shrub mesh promotions follow live distance and quality while reusing impostors',()=>{
 const {root,engine,group}=fixture(),g=group(0,2);g[0].sites[0].x=0;g[0].sites[0].z=0;g[0].sites[0].matrix.setPosition(0,0,0);g[0].sites[1].x=120;g[0].sites[1].z=0;g[0].sites[1].matrix.setPosition(120,0,0);
 const bush=group(2,1);bush[0].shrub=true;bush[0].sites[0].x=100;bush[0].sites[0].z=0;bush[0].sites[0].matrix.setPosition(100,0,0);
 engine.attach(g);engine.attach(bush);engine.update(null,0,0,0);assert.equal(engine.stats().nearTrees,3);
 const far=root.children.filter(m=>m.name==='far'),versions=far.map(m=>m.instanceMatrix.version);
 engine.setDetail('high');engine.update(null,0,0,100);assert.ok(root.children.filter(m=>m.name==='near').every(m=>m.userData.forestLOD===0));
 engine.setDetail('low');engine.update(null,0,0,200);assert.ok(root.children.filter(m=>m.name==='near').every(m=>m.userData.forestLOD===2));
 engine.setDistance(50);engine.update(null,0,0,250);engine.update(null,0,0,800);assert.equal(engine.stats().nearTrees,1);
 engine.setDistance(200);engine.update(null,0,0,900);engine.update(null,0,0,1500);assert.equal(engine.stats().nearTrees,3);
 assert.deepEqual(root.children.filter(m=>m.name==='far'),far);assert.deepEqual(far.map(m=>m.instanceMatrix.version),versions);
 assert.ok(Math.abs(forestMeshWeight(190,200)-.5)<1e-8);engine.dispose();
});


test('distance-only mode overrides the old 80-model cap even with a stationary camera',()=>{
 const {root,engine,group}=fixture(),g=group(0,200);
 // Four bands with 50 trees in each, stretching well beyond the old radius.
 for(const [i,site] of g[0].sites.entries()){
  site.x=30+Math.floor(i/50)*120;site.z=(i%50)*.5;site.matrix.setPosition(site.x,0,site.z);
 }
 engine.attach(g);engine.setBudget('distance');engine.setDistance(100);
 engine.update(null,0,0,0);assert.equal(engine.stats().nearTrees,50);
 engine.setDistance(500);engine.update(null,0,0,100);assert.ok(engine.stats().nearTrees<=178,'promotion uploads are throttled');
 engine.update(null,0,0,200);engine.update(null,0,0,800);
 assert.equal(engine.stats().nearTrees,200);assert.equal(engine.stats().budget,'distance');
 const near=root.children.find(m=>m.name==='near');assert.equal(near.count,200);
 engine.setDistance(200);engine.update(null,0,0,900);engine.update(null,0,0,1500);assert.equal(engine.stats().nearTrees,100);
 engine.setBudget(32);engine.update(null,0,0,1600);assert.equal(engine.stats().nearTrees,32);
 engine.setBudget(0);engine.update(null,0,0,1700);assert.equal(engine.stats().nearTrees,0);
 engine.dispose();
});
