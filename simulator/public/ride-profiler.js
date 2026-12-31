import {materialTraceEnabled,traceStall} from './gpu-material-trace.js';
// Opt-in diagnostics: ?profile=1, then wowbikePerformance() in the console.
// Keep only bounded summaries and slow frames; never retain scene/model data.
export class RideProfiler{
  constructor({enabled=false,now=()=>performance.now(),sampleLimit=600}={}){this.enabled=enabled;this.now=now;this.sampleLimit=sampleLimit;this.metrics=new Map();this.slowFrames=[];this.longTasks=[];this.frame=null;this.frameTimes=[];this.frameIntervals=[];this.previousFrame=null;}
  begin(){if(!this.enabled)return;this.frame={started:this.now(),stages:{}};this.last=this.frame.started;if(this.previousFrame!==null){const gap=this.last-this.previousFrame;pushSample(this.frameIntervals,gap,this.sampleLimit);if(materialTraceEnabled&&gap>=160)traceStall('frame-gap',{ms:Math.round(gap),at:Math.round(this.last),hidden:document.hidden,focused:document.hasFocus()});}this.previousFrame=this.last;}
  mark(name){if(!this.frame)return;const time=this.now(),ms=time-this.last;this.frame.stages[name]=ms;this.record(name,ms);this.last=time;}
  record(name,ms){if(!this.enabled)return;const m=this.metrics.get(name)||{calls:0,totalMs:0,maxMs:0};m.calls++;m.totalMs+=ms;m.maxMs=Math.max(m.maxMs,ms);this.metrics.set(name,m);}
  measure(name,work){if(!this.enabled)return work();const started=this.now();try{return work();}finally{this.record(name,this.now()-started);}}
  end(){if(!this.frame)return;this.frame.ms=this.now()-this.frame.started;pushSample(this.frameTimes,this.frame.ms,this.sampleLimit);if(this.frame.ms>=50){if(materialTraceEnabled&&this.frame.ms>=90)traceStall('slow-frame',{at:Math.round(this.frame.started),ms:Math.round(this.frame.ms),phases:Object.fromEntries(Object.entries(this.frame.stages).map(([k,v])=>[k,Math.round(v)]))});this.slowFrames.push(this.frame);if(this.slowFrames.length>60)this.slowFrames.shift();}this.frame=null;}
  observe(){
    if(!this.enabled||typeof PerformanceObserver==='undefined')return;
    try{this.observer=new PerformanceObserver(list=>{for(const entry of list.getEntries()){this.longTasks.push({at:entry.startTime,ms:entry.duration});if(this.longTasks.length>60)this.longTasks.shift();}});this.observer.observe({type:'longtask',buffered:true});}catch{}
  }
  reset(){this.metrics.clear();this.slowFrames.length=0;this.longTasks.length=0;this.frameTimes.length=0;this.frameIntervals.length=0;this.previousFrame=null;}
  report(extra={}){return {...extra,frameCpu:summarize(this.frameTimes),frameInterval:summarize(this.frameIntervals),stages:Object.fromEntries([...this.metrics].map(([key,m])=>[key,{calls:m.calls,meanMs:m.totalMs/m.calls,maxMs:m.maxMs}])),slowFrames:this.slowFrames.slice(),longTasks:this.longTasks.slice()};}
  dispose(){this.observer?.disconnect();}
}
function pushSample(list,ms,limit){list.push(ms);if(list.length>limit)list.shift();}
function summarize(list){const a=[...list].sort((a,b)=>a-b);return a.length?{samples:a.length,meanMs:a.reduce((x,y)=>x+y,0)/a.length,p50Ms:a[Math.ceil(.5*a.length)-1],p95Ms:a[Math.ceil(.95*a.length)-1],maxMs:a.at(-1)}:{samples:0};}
const query=typeof location!=='undefined'?new URLSearchParams(location.search):null;
const meshoptComparison=['0','1'].includes(query?.get('meshopt'));
// 30 seconds at the maximum 60 FPS cap fit in the full test window.
export const rideProfiler=new RideProfiler({enabled:materialTraceEnabled||query?.get('profile')==='1'||meshoptComparison||['0','1','2','3'].includes(query?.get('gpuStage')),sampleLimit:meshoptComparison?3600:600});
