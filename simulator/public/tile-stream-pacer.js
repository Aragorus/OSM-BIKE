// A single admission slot for streamed tile work, independent of the renderer.
// This limits new CPU/GPU work, never the rendering of resident geometry.
export class TileStreamPacer {
  constructor({now=()=>performance.now(),baseGap=90,maxGap=650,maxWait=900,sampleEvery=500}={}){
    Object.assign(this,{now,baseGap,maxGap,maxWait,sampleEvery});this.reset();
  }
  reset(){
    this.epoch=(this.epoch??0)+1;this.active=null;this.lastKind=null;this.startup=true;
    this.nextStart=0;this.waitSince=null;this.targetMs=1000/60;this.cpuMs=0;this.frameMs=0;this.queueMs=0;this.pipelineCount=0;
    this.queueSample=null;this.nextSample=0;this.previousFrame=null;
    this.started=0;this.finished=0;this.deferred=0;this.forced=0;this.peakActive=0;
  }
  setStartup(startup){
    if(this.startup===startup)return;
    this.startup=startup;this.waitSince=null;this.previousFrame=null;
    if(startup)this.nextStart=0;
  }
  pressure(){
    const queueAge=this.queueSample?this.now()-this.queueSample.started:0;
    return Math.max(this.cpuMs/(this.targetMs*.8),this.frameMs/(this.targetMs*1.35),Math.max(this.queueMs,queueAge)/(this.targetMs*2),this.pipelineCount/4);
  }
  gap(){return Math.min(this.maxGap,this.baseGap+Math.max(0,this.pressure()-1)*120);}
  tryStart(kind,id,{urgent=false}={}){
    if(this.active)return null;
    const now=this.now();
    if(!this.startup&&!urgent){
      if(now<this.nextStart){this.deferred++;return null;}
      if(this.pressure()>1){
        this.waitSince??=now;
        if(now-this.waitSince<this.maxWait){this.deferred++;return null;}
        this.forced++;
      }
    }
    this.waitSince=null;
    const token={kind,id,started:now,epoch:this.epoch};
    this.active=token;this.lastKind=kind;this.started++;this.peakActive=1;
    return token;
  }
  finish(token){
    if(!token||this.active!==token)return false;
    this.active=null;this.finished++;
    this.nextStart=this.now()+(this.startup?0:this.gap());
    return true;
  }
  observeFrame({cpuMs,targetMs,frameAt,queue,pipelineCount=0}){
    if(!Number.isFinite(cpuMs)||!Number.isFinite(targetMs)||targetMs<=0)return;
    this.targetMs=targetMs;this.pipelineCount=pipelineCount;
    const ema=(old,value)=>old?old*.8+value*.2:value;
    this.cpuMs=ema(this.cpuMs,cpuMs);
    if(this.previousFrame!==null&&Number.isFinite(frameAt)){
      const dt=frameAt-this.previousFrame;
      if(dt>0)this.frameMs=ema(this.frameMs,Math.min(dt,1000));
    }
    if(Number.isFinite(frameAt))this.previousFrame=frameAt;
    const now=this.now();
    if(!queue?.onSubmittedWorkDone||this.queueSample||now<this.nextSample)return;
    const sample={started:now};this.queueSample=sample;this.nextSample=now+this.sampleEvery;
    // Observe submitted work asynchronously; never fence or await a frame.
    const complete=ok=>{if(this.queueSample!==sample)return;this.queueSample=null;if(ok)this.queueMs=ema(this.queueMs,this.now()-sample.started);};
    try{Promise.resolve(queue.onSubmittedWorkDone()).then(()=>complete(true),()=>complete(false));}catch{complete(false);}
  }
  report(){
    const round=n=>Math.round(n*100)/100;
    return {startup:this.startup,active:this.active?{kind:this.active.kind,id:this.active.id,ms:round(this.now()-this.active.started)}:null,
      started:this.started,finished:this.finished,deferred:this.deferred,forced:this.forced,peakActive:this.peakActive,
      cpuMs:round(this.cpuMs),frameMs:round(this.frameMs),queueMs:round(this.queueMs),pendingPipelines:this.pipelineCount,pressure:round(this.pressure()),gapMs:round(this.gap())};
  }
}
