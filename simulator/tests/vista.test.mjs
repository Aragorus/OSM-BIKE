import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../public/vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {earthFrame} from '../public/earth-track.js';
import {reliefAxis,overviewGrid,overviewArea,backdropSource,VIEW_RANGE,COARSE_PHOTO_RANGE} from '../public/relief-overview.js';
import {createHorizon} from '../public/dolomites-horizon.js?v=alpine-realism1';
import {vistaUniforms,attachHouseFade} from '../public/vista-material.js';
import {GroupLoadFade} from '../public/asset-fade.js?v=0.1.0-alpha.3-outland';
import {METRES_PER_WORLD_UNIT as M} from '../public/units.js';
import {TILE_SIZE} from '../public/adt.js';

test('city relief preserves the inner tile spacing and keeps coverage during recentring',()=>{
 const step=TILE_SIZE*M/8,axis=reliefAxis(step);
 assert.equal(axis.length,513);
 assert.equal(VIEW_RANGE,30000);
 for(let i=128;i<=384;i++)assert.equal(axis[i],step*i);
 assert.ok(axis[256]-axis[0]>VIEW_RANGE+2900+step*4);
 for(const lat of [0,34.18,49.28,70,84.95]){
  const frame=earthFrame([lat,179.99]);
  for(const [zoom,min,r,cap] of [[11,COARSE_PHOTO_RANGE/2,COARSE_PHOTO_RANGE,25],[10,Math.max(21000,2*(axis[256]-axis[0])/3),axis[256]-axis[0],16]]){
   const grid=overviewGrid(frame,zoom,min);
   const area=overviewArea(grid,0,0,r);
   assert.ok(area.jobs.length<=cap);
   const [x,z]=grid.world(area.left,area.top);
   assert.ok(x>=r&&z>=r&&x-area.width*grid.span<=-r&&z-area.height*grid.span<=-r);
  }
 }
});
test('failed photo requests leave the terrain palette available and limit concurrency',async()=>{
 const old=globalThis.OffscreenCanvas;
 globalThis.OffscreenCanvas=class {getContext(){return {};}};
 try{
  let peak=0,busy=0,n=0;
  const loader={async fetch(kind,url){
   assert.equal(kind,'satellite');n++;peak=Math.max(peak,++busy);
   await Promise.resolve();busy--;return {ok:false};
  }};
  const result=await backdropSource(earthFrame([34.18,-118.05]),new AbortController().signal,loader)(0,0);
  assert.equal(result,null);assert.equal(peak,2);assert.ok(n<=25);
 }finally{globalThis.OffscreenCanvas=old;}
});
test('rolling backdrop holds the same atlas through a window change and releases it on exit',async()=>{
 const textures={},axis=reliefAxis(60.96),data={cols:513,rows:513,x:-axis[256],z:-axis[256],range:VIEW_RANGE,axis,step:60.96,heights:new Int16Array(513**2),deferred:true};
 const first=createHorizon(data,{x:0,z:0},textures),next=createHorizon(data,{x:0,z:0},textures);
 assert.ok(await first.prepare(0,0,new AbortController().signal));
 assert.ok(first.root.children.length<=64);
 let max=0;
 for(const mesh of first.root.children){
  const pos=mesh.geometry.attributes.position;
  for(let i=0;i<pos.count;i++)max=Math.max(max,pos.getX(i)*M);
 }
 assert.ok(max>=VIEW_RANGE);
 first.setBackdrop({canvas:{},bounds:[10,20,.001,.001]});
 const uniforms=vistaUniforms(textures);
 const photo={canvas:{},bounds:[10,20,.001,.001],times:new Uint8Array(4),width:1,height:1,range:16000,started:0};
 first.setDistantPhoto(photo);
 const sharp=uniforms.uDistantMap.value,mask=uniforms.uDistantMask.value;
 let distantDisposed=0;for(const tex of [sharp,mask])tex.addEventListener('dispose',()=>distantDisposed++);
 photo.times[3]=255;first.setDistantPhoto(photo);assert.equal(uniforms.uDistantMap.value,sharp);assert.equal(uniforms.uDistantMask.value,mask);
 let disposed=0;
 uniforms.uVistaMap.value.addEventListener('dispose',()=>disposed++);
 next.inheritBackdrop(first);first.dispose();assert.equal(disposed,0);assert.equal(distantDisposed,0);
 next.dispose();assert.equal(disposed,1);assert.equal(uniforms.uVistaMap.value,null);assert.equal(distantDisposed,2);assert.equal(uniforms.uDistantRange.value,0);
});
test('building distance fade works through load fade and shadow material restoration',()=>{
 const mesh=new T.Mesh(new T.BoxGeometry(),new T.MeshLambertMaterial());
 const eye={value:new T.Vector3(0,0,1024)};
 attachHouseFade(mesh,eye);
 const fade=new GroupLoadFade(mesh);
 for(const loading of [true,false]){
  if(!loading)fade.dispose();
  for(const mat of [mesh.material,mesh.customDepthMaterial]){
   const src=mat.isMeshDepthMaterial?T.ShaderLib.depth:T.ShaderLib.lambert;
   const shader={...src,uniforms:{}};
   mat.onBeforeCompile(shader);
   assert.equal(shader.uniforms.uHouseEye,eye);
   assert.ok(shader.vertexShader.includes('vHouseDelta='));
   assert.ok(shader.fragmentShader.includes('length(vHouseDelta)'));
   assert.ok(shader.fragmentShader.includes('houseNoise'));
   assert.equal(shader.fragmentShader.includes('loadNoise'),loading);
  }
 }
 mesh.material.dispose();mesh.geometry.dispose();
});
