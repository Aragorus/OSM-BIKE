import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../public/vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {initialWebGLMaterials,preflightWebGL,preflightWebGLRaster} from '../public/benchmark-webgl-preflight.js';
test('preflight collects visible shader variants without mutating meshes',()=>{
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(60,1,.1,100),g=new T.BoxGeometry(1,1,1),m=new T.MeshStandardMaterial();
 const a=new T.Mesh(g,m),b=new T.Mesh(g,m),c=new T.InstancedMesh(g,m,1),hidden=new T.Mesh(g,new T.MeshBasicMaterial()),far=new T.Mesh(g,new T.MeshBasicMaterial());
 a.position.z=b.position.z=c.position.z=hidden.position.z=-5;far.position.set(100,0,-5);hidden.visible=false;scene.add(a,b,c,hidden,far);
 const jobs=initialWebGLMaterials(scene,camera);assert.equal(jobs.length,2);assert.ok(jobs.some(j=>j.object===a));assert.ok(jobs.some(j=>j.object===c));assert.equal(hidden.visible,false);assert.equal(a.parent,scene);
});
test('raster preparation fences each larger draw and restores scissor and draw function even on failure',async()=>{
 for(const fail of [false,true]){
  const calls=[],progress={},original=()=>calls.push('draw');
  const gl={SYNC_GPU_COMMANDS_COMPLETE:1,ALREADY_SIGNALED:2,WAIT_FAILED:3,isContextLost:()=>false,fenceSync:()=>({}),flush:()=>{},clientWaitSync:()=>fail?3:2,deleteSync:()=>calls.push('fence')};
  const r={getContext:()=>gl,getSize:v=>v.set(800,600),getScissor:v=>v.set(10,20,300,400),getScissorTest:()=>false,setScissor:(...a)=>calls.push(a[0]?.isVector4?a[0].toArray():a),setScissorTest:v=>calls.push(v),renderBufferDirect:original};
  const start=preflightWebGLRaster(r,progress,()=>r.renderBufferDirect(null,null,{attributes:{}},{type:'MeshStandardMaterial'},{name:'terrain'}),{yieldWork:()=>Promise.resolve()});
  if(fail){await assert.rejects(start,/fence wait failed/);assert.equal(progress.rasterCompleted,0);assert.equal(progress.done,false);assert.equal(r.wowbikeGpuRenderContext.lastDraw.object,'terrain');}
  else{await start;assert.equal(progress.rasterCompleted,4);assert.equal(progress.done,true);assert.equal(calls.filter(v=>v==='fence').length,4);assert.ok(calls.some(v=>Array.isArray(v)&&v.join(',')==='0,0,800,600'));}
  assert.deepEqual(calls.slice(-2),[[10,20,300,400],false]);assert.equal(r.renderBufferDirect,original);
 }
});
test('preflight uploads shared textures once and keeps shader variants and scene intact',async()=>{
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(60,1,.1,100),g=new T.BoxGeometry(1,1,1),map=new T.DataTexture(new Uint8Array([0,0,0,255]),1,1),m1=new T.MeshStandardMaterial({map}),m2=new T.MeshStandardMaterial({map});
 const a=new T.Mesh(g,m1),b=new T.Mesh(g,m2);a.position.z=b.position.z=-5;scene.add(a,b);const calls=[];
 const gl={SYNC_GPU_COMMANDS_COMPLETE:1,ALREADY_SIGNALED:2,isContextLost:()=>false,fenceSync:()=>({}),flush:()=>{},clientWaitSync:()=>2,deleteSync:()=>{}};
 const renderer={getContext:()=>gl,properties:{get:()=>({uniforms:{}})},compileAsync:async(root,c,target)=>{assert.equal(c,camera);assert.equal(target,scene);assert.equal(root.children.length,1);calls.push('compile')},initTexture:t=>{assert.equal(t,map);calls.push('texture')}};
 const progress={};await preflightWebGL(renderer,scene,camera,progress,{yieldWork:()=>Promise.resolve()});assert.deepEqual(calls,['compile','texture','compile']);assert.equal(progress.done,true);assert.equal(progress.uploaded,1);assert.equal(progress.compiled,2);assert.equal(a.material,m1);assert.equal(a.parent,scene);
});
