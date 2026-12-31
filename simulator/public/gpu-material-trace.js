// Opt-in crash-surviving diagnostics. Logs only shader/pipeline misses and periodic
// queue heartbeats; deliberately not used for measuring frame-rate.
import {materialLab} from './gpu-material-stages.js';
const params=typeof location==='undefined'?new URLSearchParams():new URLSearchParams(location.search);
export const materialTraceEnabled=materialLab.active||params.has('gpuTrace');
const run=Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,8);
let serial=0,context=null,lastFrame=0,pending=false,frames=0;
// Stall mode batches asynchronously so the logger does not block the render loop.
// ?traceMode=crash retains synchronous, durable pre-call checkpoints when needed.
const syncTrace=params.get('traceMode')==='crash';
let batch=[],batchSize=0,flushTimer=0;
function flush(){
 if(flushTimer){clearTimeout(flushTimer);flushTimer=0;}
 if(!batch.length)return;
 const rows=batch;batch=[];batchSize=0;
 const body=JSON.stringify({run,seq:rows[0].seq,time:rows[0].time,stage:materialLab.stage,event:'batch',rows});
 try{if(!navigator.sendBeacon('./api/gpu-material-trace',body))fetch('./api/gpu-material-trace',{method:'POST',body,keepalive:true}).catch(()=>{});}catch{}
}
function emit(event,details={}){
 if(!materialTraceEnabled)return;
 const record={run,seq:++serial,time:new Date().toISOString(),stage:materialLab.stage,event,...details};
 if(syncTrace){try{const req=new XMLHttpRequest();req.open('POST','./api/gpu-material-trace',false);req.setRequestHeader('Content-Type','application/json');req.send(JSON.stringify(record));}catch(e){console.debug('GPU trace unavailable',e.message);}return;}
 const length=JSON.stringify(record).length;
 // Server permits 8 KiB per POST. Keep records well below that boundary.
 if(batchSize+length>5500)flush();
 batch.push(record);batchSize+=length;
 if(event==='device-lost'||event==='device-error'||event==='render-object-error'||event==='long-task'||event==='long-animation-frame'||event==='slow-frame'||event==='visibility'||event==='frame-gap')flush();
 else if(!flushTimer)flushTimer=setTimeout(flush,150);
}
export function traceStall(event,details){emit(event,details);}
export function materialGroup(o,m){const u=m?.userData??{},d=o?.userData??{};return u.gpuTerrain?'terrain':u.gpuHorizon?'horizon':u.gpuDeck?'deck':u.nativeRiderOutfit?'rider':u.gpuSky?'sky':u.gpuWater?'water':d.grassPreset||d.grass||d.farGrass||u.gpuGrass?'grass':d.woodland||d.gpuTree||u.gpuTree||d.flora?'trees':'stock/other';}
export function materialIdentity(o,m){return {group:materialGroup(o,m),material:m?.name||m?.type||'',id:m?.id,object:o?.name||o?.type||'',mesh:o?.id,geometry:o?.geometry?.id,vertices:o?.geometry?.attributes?.position?.count,instances:o?.count};}
function current(){return context?materialIdentity(context.o,context.m):{};}
function observeStalls(){
 if(typeof PerformanceObserver==='undefined')return;
 for(const type of ['longtask','long-animation-frame'])try{
  const observer=new PerformanceObserver(list=>{for(const entry of list.getEntries())if(entry.duration>=100){
   const details={at:Math.round(entry.startTime),ms:Math.round(entry.duration),hidden:document.hidden};
   if(type==='long-animation-frame')Object.assign(details,{blockingMs:Math.round(entry.blockingDuration||0),renderAt:Math.round(entry.renderStart||0),scripts:[...(entry.scripts||[])].sort((a,b)=>b.duration-a.duration).slice(0,5).map(x=>({ms:Math.round(x.duration),source:x.sourceURL?.split('/').pop()?.slice(0,180),fn:x.sourceFunctionName?.slice(0,100),invoker:x.invokerType,layoutMs:Math.round(x.forcedStyleAndLayoutDuration||0)}))});
   emit(type==='longtask'?'long-task':type,details);
  }});observer.observe({type,buffered:true});
 }catch{}
 document.addEventListener('visibilitychange',()=>emit('visibility',{hidden:document.hidden,state:document.visibilityState}));
 window.addEventListener('pagehide',()=>{emit('visibility',{hidden:document.hidden,state:'pagehide'});flush();});
 window.addEventListener('blur',()=>emit('focus',{focused:false}));window.addEventListener('focus',()=>emit('focus',{focused:true}));
}
function signature(code=''){let hash=2166136261;for(let i=0;i<code.length;i++)hash=Math.imul(hash^code.charCodeAt(i),16777619);return {characters:code.length,lines:code.split('\n').length,hash:(hash>>>0).toString(16),textureSamples:(code.match(/textureSample\w*\(/g)||[]).length,derivatives:(code.match(/\bdpdx\(|\bdpdy\(/g)||[]).length};}
function around(owner,key,record){const fn=owner?.[key];if(typeof fn!=='function')return;owner[key]=function(...args){const info=record(...args),start=performance.now();if(info)emit(key+'-begin',info);try{const result=fn.apply(this,args);if(info)emit(key+'-end',{...info,ms:Math.round(performance.now()-start),...(key==='getForRender'?{fragment:signature(result?.fragmentShader),vertex:signature(result?.vertexShader)}:{})});return result;}catch(e){emit(key+'-error',{...info,message:String(e?.message||e),stack:e?.stack?.slice(0,2000)});throw e;}};}
export function installMaterialTrace(renderer){
 if(!materialTraceEnabled)return;observeStalls();emit('start',{url:location.pathname+location.search,device:renderer.backend.device?.adapterInfo?.description||null});
 const nodes=renderer._nodes,backend=renderer.backend;
 around(nodes,'getForRender',r=>!nodes.get(r).nodeBuilderState&&!nodes.nodeBuilderCache.has(nodes.getForRenderCacheKey(r))?materialIdentity(r.object,r.material):null);
 for(const name of ['_renderObjectDirect','_createObjectPipeline']){const fn=renderer[name];if(!fn)continue;renderer[name]=function(o,m,...args){const old=context;context={o,m};try{return fn.call(this,o,m,...args);}catch(e){emit('render-object-error',{...current(),message:String(e?.message||e)});throw e;}finally{context=old;}};}
 around(backend,'createProgram',p=>({...current(),shader:p.stage,shaderName:p.name,...signature(p.code)}));
 around(backend,'createRenderPipeline',r=>materialIdentity(r.object,r.material));
 around(backend,'createComputePipeline',p=>({group:'compute',shaderName:p.computeProgram?.name||'',...signature(p.computeProgram?.code)}));
 const warning=console.warn;console.warn=function(...args){if(String(args[0]).includes('THREE.TSL:'))emit('tsl-warning',{...current(),message:String(args[0]).slice(0,500)});return warning.apply(this,args);};
 backend.device?.addEventListener('uncapturederror',e=>emit('device-error',{...current(),message:e.error?.message}));
 backend.device?.lost.then(info=>emit('device-lost',{message:info.message,reason:info.reason}));
}
export function traceFrameBegin(renderer){if(!materialTraceEnabled)return false;frames++;if(performance.now()-lastFrame<2000&&lastFrame!==0)return false;lastFrame=performance.now();emit('frame-begin',{frames,drawCalls:renderer.info?.render?.drawCalls,triangles:renderer.info?.render?.triangles,textures:renderer.info?.memory?.textures,geometries:renderer.info?.memory?.geometries,queuePending:pending,hidden:document.hidden,focused:document.hasFocus()});return true;}
export function traceFrameEnd(renderer,sampled){if(!sampled)return;emit('frame-end',{frames,ms:Math.round(performance.now()-lastFrame),asyncPipelines:renderer.wowbikeAsyncPipelines?.report(),tilePacing:renderer.wowbikeTilePacer?.report()});if(pending)return;pending=true;const start=performance.now(),at=frames;renderer.backend.device.queue.onSubmittedWorkDone().then(()=>{pending=false;emit('queue-complete',{frames:at,ms:Math.round(performance.now()-start)});},e=>{pending=false;emit('queue-error',{message:String(e)});});}
