// At most two decoders run concurrently. Input byte buffers are transferred;
// retained terrain structures are cloned, never detached from the live world.
export class AssetDecoders{
  constructor({limit=(globalThis.navigator?.hardwareConcurrency||4)<=4?1:2,createWorker}={}){this.limit=limit;this.createWorker=createWorker||(()=>{const url=new URL('./asset-decode-worker.js?v=ride-balance1',import.meta.url);url.search=new URL(import.meta.url).search;return new Worker(url,{type:'module',name:'WoW asset decoder'});});this.workers=[];this.queue=[];this.serial=0;this.disabled=typeof Worker==='undefined'&&!createWorker;}
  decode(type,args,{signal,priority=0}={}){
    if(signal?.aborted)return Promise.reject(signal.reason||new DOMException('Aborted','AbortError'));
    return new Promise((resolve,reject)=>{
      const job={id:++this.serial,type,args,resolve,reject,signal,priority};
      job.abort=()=>{job.cancelled=true;this.queue=this.queue.filter(item=>item!==job);reject(signal.reason||new DOMException('Aborted','AbortError'));};
      signal?.addEventListener('abort',job.abort,{once:true});this.queue.push(job);this.queue.sort((a,b)=>b.priority-a.priority);this.pump();
    });
  }
  finish(job,error,value){job.signal?.removeEventListener('abort',job.abort);if(!job.cancelled)(error?job.reject(error):job.resolve(value));}
  fallback(job){import('./asset-decode-tasks.js?v=ride-balance1').then(({decodeTask})=>job.cancelled?undefined:decodeTask(job.type,job.args)).then(value=>this.finish(job,null,value),error=>this.finish(job,error));}
  pump(){
    if(this.disabled){for(const job of this.queue.splice(0))this.fallback(job);return;}
    while(this.workers.length<Math.min(this.limit,this.queue.length+this.workers.filter(w=>w.job).length)){
      let worker;try{worker=this.createWorker();}catch{this.disable();return;}
      const slot={worker,ready:false,job:null};this.workers.push(slot);
      slot.timer=setTimeout(()=>this.disable(Error('Asset worker startup timed out')),15000);
      worker.onmessage=({data})=>{
        if(data.ready){clearTimeout(slot.timer);slot.ready=true;this.pump();return;}
        const job=slot.job;if(!job||data.id!==job.id)return;clearTimeout(slot.timer);slot.job=null;
        this.finish(job,data.error?Object.assign(Error(data.error.message),{name:data.error.name}):null,data.value);this.pump();
      };
      worker.onerror=event=>{event.preventDefault?.();this.disable(Error(event.message||'Asset decoder failed'));};
    }
    for(const slot of this.workers){
      if(!slot.ready||slot.job)continue;const job=this.queue.shift();if(!job)break;if(job.cancelled)continue;
      slot.job=job;slot.timer=setTimeout(()=>this.disable(Error('Asset decoding timed out')),30000);
      try{slot.worker.postMessage({id:job.id,type:job.type,args:job.args},[...new Set(job.args.filter(value=>value instanceof ArrayBuffer))]);}
      catch(error){clearTimeout(slot.timer);slot.job=null;this.finish(job,error);}
    }
  }
  disable(error){
    if(error&&error.name!=='AbortError'){this.failure=error.message;console.warn('Asset worker unavailable; using main-thread decoding:',error.message);}
    this.disabled=true;for(const slot of this.workers){clearTimeout(slot.timer);slot.worker.terminate();if(slot.job)this.finish(slot.job,error||Error('Asset decoder stopped'));}this.workers=[];this.pump();
  }
  dispose(){const error=new DOMException('Decoder disposed','AbortError');for(const job of this.queue.splice(0))this.finish(job,error);this.disable(error);}
}
export const assetDecoders=new AssetDecoders();
export const decodeAsset=(type,args,options)=>assetDecoders.decode(type,args,options);
