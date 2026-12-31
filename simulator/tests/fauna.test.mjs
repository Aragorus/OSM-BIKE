import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {Cover as C} from '../public/earth-cover.js?v=alpine-realism1';
import {FAUNA,FAUNA_MODELS,habitatAllows} from '../public/fauna-habitats.js';
import {faunaSite,faunaCandidates,MapFauna} from '../public/fauna.js';
import {faunaClips,animalMotion,advanceAnimalMotion,advanceOriginalAnimalMotion,fallbackAnimalPose,riderHitsAnimal} from '../public/fauna-motion.js';
import * as T from '../public/vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {GLTFLoader} from '../public/vendor/GLTFLoader.js?v=0.1.0-alpha.3-outland';

const inventory=JSON.parse(readFileSync(new URL('../public/assets/fauna/inventory.json',import.meta.url),'utf8'));
const modelPath=name=>new URL('../public/assets/fauna/'+name+'.glb',import.meta.url);
const active=inventory.filter(r=>r.included);
const region=(id,lat,lon,cover,extra={})=>habitatAllows(FAUNA.find(d=>d.id===id),{lat,lon,cover,height:40,slope:.02,nearBuildings:false,fresh:false,ocean:false,...extra});
test('coastal, local, and exotic wildlife use habitat and geographic gates',()=>{
 assert.ok(region('squirrel',55.67,12.55,C.wood));
 assert.ok(region('gull',55.67,12.55,C.sand,{ocean:true}));
 assert.ok(!region('gull',55.67,12.55,C.grass));
 assert.ok(region('duck',55.67,12.55,C.meadow,{fresh:true}));
 assert.ok(!region('duck',55.67,12.55,C.meadow));
 assert.ok(!region('prairie-dog',55.67,12.55,C.meadow));
 assert.ok(region('prairie-dog',40,-104,C.meadow));
 assert.ok(region('gazelle',-1,36,C.scrub));
 assert.ok(!region('gazelle',55.67,12.55,C.meadow));
 assert.ok(!region('wild-boar',39.7,2.7,C.wood));
 assert.ok(!region('chicken',55.67,12.55,C.meadow,{pasture:true,livestock:['horse']}));
 assert.ok(region('chicken',55.67,12.55,C.meadow,{pasture:true,livestock:['chicken']}));
 assert.ok(region('butterfly',55.67,12.55,C.meadow));
 assert.ok(!region('butterfly',55.67,12.55,C.urban));
 assert.ok(region('polecat',55.67,12.55,C.wood));
 assert.ok(region('mallorca-red-goat',39.80,2.76,C.scrub,{height:460,slope:.7}));
 assert.ok(region('mallorca-red-goat',39.80,2.76,C.rock,{height:800}));
 assert.ok(!region('mallorca-red-goat',39.80,2.76,C.scrub,{height:460,nearBuildings:true}));
 assert.ok(!region('mallorca-red-goat',39.80,2.76,C.scrub,{height:20}));
 assert.ok(!region('mallorca-red-goat',39.80,2.76,C.urban,{height:460}));
 assert.ok(!region('mallorca-red-goat',39.97,4.08,C.scrub,{height:460}));
});
test('placement stays off road, structures, crop land and steep ground and is deterministic',()=>{
 const tile={data:{grid:{east:0,north:0,values:new Float32Array(65*65).fill(20),cover:new Uint8Array(256*256).fill(C.wood),buildingBounds:[],clearRoad:()=>true},liquids:[]}};
 const geo=()=>[55.67,12.55];
 assert.ok(faunaSite(tile,-200,-200,geo));
 tile.data.grid.buildingBounds=[[-190,-190,-170,-170]];assert.equal(faunaSite(tile,-200,-200,geo),null);
 tile.data.grid.buildingBounds=[];tile.data.grid.clearRoad=()=>false;assert.equal(faunaSite(tile,-200,-200,geo),null);
 tile.data.grid.clearRoad=()=>true;
 tile.data.grid.cover.fill(C.farm);assert.equal(faunaSite(tile,-200,-200,geo),null);
 tile.data.grid.cover.fill(C.wood);
 const a=faunaCandidates(tile,geo),b=faunaCandidates(tile,geo);
 assert.ok(a.length>0);assert.deepEqual(a.map(r=>[r.id,r.x,r.z,r.model]),b.map(r=>[r.id,r.x,r.z,r.model]));
 assert.ok(a.every(r=>habitatAllows(r.species,r.site)));
});
test('walking is bounded, validated against unsafe sites, and respects motion disable',()=>{
 const row={x:0,y:0,z:0,seed:14,yaw:0};
 const moving=animalMotion(row,true),still=animalMotion(row,false);
 let moved=false;const safe=(x,z)=>Math.hypot(x,z)<2?{y:0}:null;
 for(let i=0;i<1800;i++){
  advanceAnimalMotion(moving,1/30,safe,.8,4);advanceAnimalMotion(still,1/30,safe,.8,4);
  moved ||= Math.hypot(moving.x,moving.z)>.1;
  assert.ok(Math.hypot(moving.x,moving.z)<2.001);
 }
 assert.ok(moved);assert.equal(still.x,0);assert.equal(still.z,0);
});
test('classic creature wandering drives rigid animals with safe interpolated steps',()=>{
 const row={x:0,y:0,z:0,seed:14,yaw:0};
 const a=animalMotion(row,true),b=animalMotion(row,true),blocked=animalMotion(row,true);
 const safe=(x,z)=>Math.hypot(x,z)<2?{y:0}:null;let moved=false,samples=0;
 for(let i=0;i<3600;i++){
  advanceOriginalAnimalMotion(a,1/60,(x,z)=>{samples++;return safe(x,z);},.6,4);
  advanceOriginalAnimalMotion(b,1/60,safe,.6,4);
  advanceOriginalAnimalMotion(blocked,1/60,()=>null,.6,4);
  assert.ok(Math.hypot(a.x,a.z)<2.001);moved ||= Math.hypot(a.x,a.z)>.1;
 }
 assert.ok(moved);assert.equal(a.x,b.x);assert.equal(a.z,b.z);assert.equal(blocked.x,0);assert.equal(blocked.z,0);
 assert.ok(samples<=301,'terrain should not be sampled every animation frame');
 assert.ok(fallbackAnimalPose(1,.2,1.5,true).lift<.05);
 a.state='dead';const {x,z}=a;advanceOriginalAnimalMotion(a,.2,safe,.6,4);assert.equal(a.x,x);assert.equal(a.z,z);
});
test('swept rider contact checks ground elevation and ignores teleport/stationary/open gaps',()=>{
 const a={x:0,y:0,z:0},p={x:-1,y:0,z:0},q={x:1,y:0,z:0};
 assert.ok(riderHitsAnimal(p,q,a,.5));
 assert.ok(!riderHitsAnimal({...p,y:3},{...q,y:3},a,.5));
 assert.ok(!riderHitsAnimal(p,p,a,.5));
 assert.ok(!riderHitsAnimal({x:-30,y:0,z:0},q,a,.5));
 assert.ok(!riderHitsAnimal({...p,z:2},{...q,z:2},a,.5));
});
test('every configured animal asset is installed, embedded and checksum-verified',()=>{
 assert.deepEqual(new Set(active.map(r=>r.name)),new Set(FAUNA_MODELS));
 for(const r of active){
  const b=readFileSync(modelPath(r.name));assert.equal(createHash('sha256').update(b).digest('hex'),r.sha256);
  const j=JSON.parse(b.subarray(20,20+b.readUInt32LE(12)));
  assert.ok(j.skins.length);assert.equal(j.buffers.length,1);assert.ok(j.images?.every(i=>!i.uri)??true);
  assert.ok(j.meshes.every(m=>m.primitives.every(p=>p.material===undefined||p.material<(j.materials??[]).length)),r.name+' invalid material');
  assert.equal((j.animations??[]).length,r.animations.length);
  for(const view of j.bufferViews)assert.ok((view.byteOffset??0)+view.byteLength<=j.buffers[0].byteLength);
 }
 assert.equal(active.filter(r=>r.rigMatch==='identical').length,9);
 assert.equal(active.filter(r=>r.animations.length>0).length,23);
 const turkey=readFileSync(modelPath('turkeyskin05'));const j=JSON.parse(turkey.subarray(20,20+turkey.readUInt32LE(12)));
 assert.ok(j.meshes.every(m=>m.primitives.every(p=>!j.materials[p.material].name.startsWith('turkeycooked'))));
});
test('production GLTFLoader decodes every animal and applies actual skeletal tracks to animated variants',async()=>{
 // Node has no image decoding surface; use actual embedded PNG dimensions
 // as a lightweight bitmap stand-in. Geometry, skin and animations are
 // decoded and mixed by the production loader, without substituting tracks.
 globalThis.self=globalThis;
 globalThis.createImageBitmap=async blob=>{
  const b=Buffer.from(await blob.arrayBuffer());
  assert.equal(b.subarray(1,4).toString('ascii'),'PNG');
  return {width:b.readUInt32BE(16),height:b.readUInt32BE(20),close(){}};
 };
 const loader=new GLTFLoader();
 for(const r of active){
  const raw=readFileSync(modelPath(r.name));
  const gltf=await loader.parseAsync(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength),'');
  const clips=faunaClips(gltf.animations);
  if(!r.animations.length){
   let meshes=0;gltf.scene.traverse(o=>{if(o.isMesh){meshes++;assert.ok(o.material);}});assert.ok(meshes,r.name);
   if(r.name==='deerskin'){
    const fauna=new MapFauna(new T.Scene(),{x:0,z:0});
    gltf.bounds=new T.Box3().setFromObject(gltf.scene,true);gltf.size=gltf.bounds.getSize(new T.Vector3());gltf.clips=clips;
    fauna.cache.set(r.name,{template:gltf,users:0});
    const tile={data:{grid:{east:0,north:0,values:new Float32Array(65*65).fill(20),cover:new Uint8Array(256*256).fill(C.wood),buildingBounds:[],clearRoad:()=>true},liquids:[]}};
    const geo=()=>[55.67,12.55],site=faunaSite(tile,-200,-200,geo);
    const row={...site,site,tile,scale:1,yaw:0,phase:0,model:r.name,species:FAUNA.find(d=>d.id==='deer'),id:'static',seed:14};
    const a=fauna.create(row,gltf);let moved=false;assert.equal(a.mixer,null);
    for(let i=0;i<1800;i++){fauna.place(a,1/30,geo);moved ||= Math.hypot(a.root.position.x-row.x,a.root.position.z-row.z)>.1;}
    assert.ok(moved,'static deer must wander in the real renderer');
    assert.ok(fauna.kill(a,0));fauna.place(a,.3,geo);assert.ok(a.root.rotation.x>0);
    fauna.live.set(row.id,a);fauna.dispose();
   }
   continue;
  }
  assert.ok(clips.idle&&clips.walk&&clips.death,r.name);
  const bones=[];gltf.scene.traverse(o=>{if(o.isBone)bones.push(o);});
  assert.ok(bones.length,r.name);
  const snapshot=()=>bones.flatMap(b=>[...b.position.toArray(),...b.quaternion.toArray(),...b.scale.toArray()]);
  const mixer=new T.AnimationMixer(gltf.scene);mixer.clipAction(clips.walk).play();mixer.update(0);
  const first=snapshot();mixer.update(clips.walk.duration*.37);const second=snapshot();
  assert.ok(second.every(Number.isFinite),r.name);
  assert.ok(second.some((v,i)=>Math.abs(v-first[i])>1e-5),r.name+' walk did not animate the rig');
  mixer.stopAllAction();mixer.uncacheRoot(gltf.scene);
  if(['gull','duck-green','butterfly-purple','raven2_black','eagle','eagle-brown'].includes(r.name))assert.ok(clips.fly,r.name);
  if(r.name==='otter'){
   const scene=new T.Scene(),fauna=new MapFauna(scene,{x:0,z:0});
   gltf.bounds=new T.Box3().setFromObject(gltf.scene,true);gltf.size=gltf.bounds.getSize(new T.Vector3());gltf.clips=clips;
   fauna.cache.set(r.name,{template:gltf,users:0});
   const row={x:0,y:0,z:0,scale:1,yaw:0,phase:0,model:r.name,species:FAUNA.find(d=>d.id==='otter'),id:'test',seed:1};
   const a=fauna.create(row,gltf);assert.equal(a.role,'idle');
   assert.ok(fauna.kill(a,0));assert.equal(a.role,'death');assert.equal(a.action.loop,T.LoopOnce);assert.ok(a.action.clampWhenFinished);
   assert.ok(!fauna.kill(a,1));a.mixer.update(clips.death.duration+.25);
   assert.equal(a.action.time,clips.death.duration);
   fauna.live.set(row.id,a);fauna.dispose();
  }
 }
});
