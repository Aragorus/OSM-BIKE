import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../public/vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {Cover as C} from '../public/earth-cover.js?v=alpine-realism1';
import {TILE_SIZE} from '../public/adt.js';
import {METRES_PER_WORLD_UNIT as M} from '../public/units.js';
import {cropBundleSites} from '../public/crop-rows.js';
import {buildAgriculture,cropAt,cropCardRange} from '../public/osm-agriculture.js';
const rect=(l,b,r,t)=>[[l,b],[r,b],[r,t],[l,t]];
const parcel=(b,tag='maize',holes=[])=>({bounds:b,rings:[rect(...b),...holes],t:{landuse:'farmland',crop:tag},osmId:'way/123',code:C.farm});
const grid=(p,east=0)=>({east,north:0,cover:new Uint8Array(256**2).fill(C.farm),fields:[p]});
const sites=(g,h=()=>20,kind='corn')=>[...cropBundleSites(g,h,tags=>tags.fieldId==='way/123'?{kind}:null)].flat();
const near=(a,b)=>Math.abs(a-b)<1e-5;
test('staggered crop bundles are deterministic, with unique centres across tile boundaries',()=>{
 const seam=-TILE_SIZE*M,p=parcel([seam-55,-44,seam+55,-4]);
 const a=sites(grid(p)),b=sites(grid(p,-TILE_SIZE)),all=[...a,...b];
 assert.ok(a.length>450&&b.length>450);
 assert.ok(a.every(s=>s.x>seam)&&b.every(s=>s.x<=seam));
 assert.equal(new Set(all.map(s=>s.x+'/'+s.z)).size,all.length);
 assert.deepEqual(a,sites(grid(p)));
 assert.ok(a.some(s=>s.x<seam+2)&&b.some(s=>s.x>seam-2));
 assert.ok(new Set(a.map(s=>Math.atan2(s.dz,s.dx).toFixed(2))).size>25);
});
test('bundles follow the terrain and respect parcel holes, roads, tunnels and buildings',()=>{
 const p=parcel([-110,-95,-10,-15],'maize',[rect(-65,-65,-55,-45)]),g=grid(p);
 g.cover.fill(C.meadow);for(let j=0;j<256;j++)for(let i=0;i<256;i++){
  const x=-(i+.5)*TILE_SIZE*M/256,z=-(j+.5)*TILE_SIZE*M/256;
  if(x>=-110&&x<=-10&&z>=-95&&z<=-15)g.cover[j*256+i]=C.farm;
 }
 g.clearRoad=x=>x<-80||x>-75;g.clearTunnel=(x,z)=>z<-38||z>-33;g.buildingBounds=[[-40,-80,-30,-70]];
 const h=(x,z)=>20+.15*x+.05*z,out=sites(g,h);
 assert.ok(out.length>1000);
 for(const s of out){
  assert.ok(near(s.dy,.15*s.dx+.05*s.dz));assert.ok(near(s.dyCross,-.15*s.dz+.05*s.dx));assert.ok(near(s.y,h(s.x,s.z)));
  for(const [x,z] of [[s.x,s.z],[s.x+s.dx/2,s.z+s.dz/2],[s.x-s.dx/2,s.z-s.dz/2],[s.x-s.dz/2,s.z+s.dx/2],[s.x+s.dz/2,s.z-s.dx/2]]){
   assert.ok(x>=-110&&x<=-10&&z>=-95&&z<=-15);
   assert.ok(!(x>-65&&x<-55&&z>-65&&z<-45));
   assert.ok(g.clearRoad(x,z)&&g.clearTunnel(x,z));
   assert.ok(!(x>-42&&x<-28&&z>-82&&z<-68));
  }
 }
});
test('wheat bundles vary size, orientation and position, not continuous strips; vegetables are individual plants',()=>{
 const p=parcel([-500,-500,0,0],'wheat'),g=grid(p);
 const out=sites(g,()=>20,'wheat');
 assert.ok(out.length>50000&&out.length<60000);
 assert.ok(out.every(s=>Math.hypot(s.dx,s.dz)<2.6));
 assert.ok(new Set(out.slice(0,200).map(s=>s.z.toFixed(3))).size>180);
 assert.ok(new Set(out.slice(0,200).map(s=>s.heightScale.toFixed(3))).size>100);
 const cab=sites(g,()=>20,'cabbage');
 assert.ok(cab.length>50000&&cab.every(s=>Math.hypot(s.dx,s.dz)<1));
});
test('late authoritative parcel crop replaces earlier inference without growing fallow fields',()=>{
 const p=parcel([-500,-500,0,0],'wheat'),g=grid(p);
 assert.equal(cropAt(g,-100,-100),'wheat');
 g.vegetationZones=[{...p,t:{landuse:'farmland',crop:'fallow'}}];
 assert.equal(cropAt(g,-100,-100),null);
 const root=new T.Group();for(const _ of buildAgriculture(root,g,()=>10)){}
 assert.equal(root.children.length,0);
});

test('wheat uses crossed clumps, root-fixed GPU wind and distant two-triangle cards',()=>{
 const g=grid(parcel([-500,-500,0,0],'wheat')),root=new T.Group();
 let step,it=buildAgriculture(root,g,()=>10);do{step=it.next();}while(!step.done);
 const mesh=root.children[0],shader={vertexShader:T.ShaderLib.lambert.vertexShader,fragmentShader:T.ShaderLib.lambert.fragmentShader,uniforms:{}};
 mesh.material.onBeforeCompile(shader);
 assert.ok(shader.vertexShader.includes('attribute float cropPlane'));
 assert.ok(shader.vertexShader.includes('uv.y*uv.y'));
 assert.ok(shader.vertexShader.includes('1.-crossFade'));
 assert.equal(mesh.geometry.index.count,12);
 assert.ok(shader.fragmentShader.includes('fieldFade')&&shader.uniforms.uCropClock);
 assert.ok(root.children.reduce((sum,m)=>sum+m.count,0)<60000);
 const b=mesh.boundingBox,c=b.getCenter(new T.Vector3());
 step.value(c.x,c.z);assert.equal(mesh.geometry.drawRange.count,12);
 step.value(b.max.x+cropCardRange.crossEnd+15,c.z);assert.ok(mesh.visible);assert.equal(mesh.geometry.drawRange.count,6);
 step.value(10000,10000);assert.ok(root.children.every(m=>!m.visible));
});
