// Opt-in WebGPU streaming experiment. Existing render objects keep drawing
// while new scenery pipelines compile on the browser's GPU worker. Limit the
// synchronous Three.js shader/geometry preparation done per frame as well.
import {materialGroup} from './gpu-material-trace.js';
const TERRAIN_GROUPS=['terrain','deck','horizon'],VEGETATION_GROUPS=['trees'];
export function asyncPipelineGroups(value){
 if(value==='terrain')return [...TERRAIN_GROUPS];
 if(value==='vegetation')return [...VEGETATION_GROUPS];
 if(value==='1')return [...TERRAIN_GROUPS,...VEGETATION_GROUPS];
 return [];
}
export function installAsyncStreamingPipelines(renderer,{groups=asyncPipelineGroups('1'),fallbackMaterial=()=>null,maxNew=4,maxPending=8,cpuBudgetMs=2.5,now=()=>performance.now(),onError=()=>{}}={}){
 const backend=renderer.backend;
 if(!groups.length||!backend.isWebGPUBackend||typeof backend.device?.createRenderPipelineAsync!=='function')return null;
 const create=backend.createRenderPipeline,draw=backend.draw,render=renderer._renderObjectDirect,eligible=new Set(groups);
 const pending=new WeakSet();let inFlight=0,prepared=0,prepMs=0;
 const stats={started:0,completed:0,failed:0,deferred:0,pendingDraws:0,fallbackDraws:0,peakPending:0,maxPrepMs:0},byGroup={};
 const groupStats=group=>byGroup[group]??=( {started:0,completed:0,failed:0,deferred:0,pendingDraws:0,fallbackDraws:0} );
 const count=(key,group)=>{stats[key]++;groupStats(group)[key]++;};
 backend.createRenderPipeline=function(renderObject,promises=null){
  // Explicit compileAsync calls and render bundles retain Three's semantics.
  const category=materialGroup(renderObject.object,renderObject.material);
  if(promises!==null||renderer._currentRenderBundle!=null||!eligible.has(category))return create.call(this,renderObject,promises);
  const pipeline=renderObject.pipeline,work=[];
  pending.add(pipeline);inFlight++;count('started',category);stats.peakPending=Math.max(stats.peakPending,inFlight);
  try{create.call(this,renderObject,work);}catch(error){pending.delete(pipeline);inFlight--;count('failed',category);throw error;}
  Promise.all(work).then(()=>{pending.delete(pipeline);inFlight--;count('completed',category);},error=>{pending.delete(pipeline);inFlight--;count('failed',category);onError(error);});
 };
 backend.draw=function(renderObject,...args){
  if(renderObject.pipeline&&pending.has(renderObject.pipeline)){count('pendingDraws',materialGroup(renderObject.object,renderObject.material));return;}
  return draw.call(this,renderObject,...args);
 };
 renderer._renderObjectDirect=function(object,material,scene,camera,lightsNode,group,clippingContext,passId){
  const category=materialGroup(object,material);
  if(this._currentRenderBundle!=null||!eligible.has(category))return render.call(this,object,material,scene,camera,lightsNode,group,clippingContext,passId);
  const ro=this._objects.get(object,material,scene,camera,lightsNode,this._currentRenderContext,clippingContext,passId),pipeline=ro.pipeline;
  // Terrain must remain visible while its detailed pipeline is unavailable.
  // Use the same geometry (including bridge decks), with an inexpensive
  // shared material. It is not enrolled in the asynchronous queue itself.
  const fallback=()=>{const preview=fallbackMaterial(object,material,category);if(preview&&preview!==material){count('fallbackDraws',category);return render.call(this,object,preview,scene,camera,lightsNode,group,clippingContext,passId);}};
  const submit=()=>{const result=render.call(this,object,material,scene,camera,lightsNode,group,clippingContext,passId);if(ro.pipeline&&pending.has(ro.pipeline))fallback();return result;};
  if(pipeline&&pending.has(pipeline)){count('pendingDraws',category);return fallback();}
  // Cached, ready geometry is never delayed by a busy compilation queue.
  if(pipeline&&backend.get(pipeline).pipeline)return submit();
  if(prepared>=maxNew||inFlight>=maxPending||prepMs>=cpuBudgetMs){count('deferred',category);return fallback();}
  prepared++;const start=now();
  try{return submit();}
  finally{prepMs+=Math.max(0,now()-start);stats.maxPrepMs=Math.max(stats.maxPrepMs,prepMs);}
 };
 // The renderer stores the direct-render handler at construction time.
 // Replace that bound dispatch as well, or the per-frame budget is bypassed.
 renderer._handleObjectFunction=renderer._renderObjectDirect;
 return {beginFrame(){prepared=0;prepMs=0;},report(){return {...stats,groups:[...eligible],byGroup:Object.fromEntries(Object.entries(byGroup).map(([k,v])=>[k,{...v}])),inFlight,prepared,prepMs:Math.round(prepMs*100)/100};}};
}
// Keep the isolated vegetation-only configuration for the earlier experiment.
export function installAsyncVegetationPipelines(renderer,options={}){return installAsyncStreamingPipelines(renderer,{...options,groups:VEGETATION_GROUPS});}
