// Loading is a cancellable transaction: stale voyages cannot commit a map change.
export class ShipTransfer{
 constructor({preload,commit,latest,onChange=()=>{},timeout=90000}){Object.assign(this,{preload,commit,latest,onChange,timeout});this.generation=0;this.pending=null;}
 async start(target){
  this.cancel();const generation=this.generation,controller=new AbortController(),pending={target,controller,stage:'preload',started:Date.now(),error:null};this.pending=pending;this.onChange(pending);
  const timer=setTimeout(()=>controller.abort(Error('Arrival loading timed out.')),this.timeout);
  try{
   for(let attempt=0;attempt<4;attempt++){
    await this.preload(target,controller.signal);if(controller.signal.aborted||generation!==this.generation)return false;
    const current=this.latest?.(target)??target;if(current.mapId!==target.mapId){target=current;pending.target=target;continue;}
    target=current;pending.target=target;await this.commit(target,controller.signal);if(controller.signal.aborted||generation!==this.generation)return false;
    pending.stage='deck';pending.deckTimer=setTimeout(()=>{if(this.pending!==pending)return;pending.error=Error('Ship deck loading timed out.');pending.stage='error';this.onChange(pending);},this.timeout);pending.deckTimer.unref?.();this.onChange(pending);return true;
   }
   throw Error('The ship moved while the arrival was loading. Retry the crossing.');
  }catch(error){if(generation!==this.generation)return false;pending.error=error;pending.stage='error';this.onChange(pending);return false;}
  finally{clearTimeout(timer);}
 }
 finish(ready){if(this.pending?.stage!=='deck'||!ready)return false;clearTimeout(this.pending.deckTimer);this.pending=null;this.onChange(null);return true;}
 cancel(){this.generation++;this.pending?.controller.abort();clearTimeout(this.pending?.deckTimer);this.pending=null;}
}
