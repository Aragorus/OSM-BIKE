import {restartClickV2} from './controller-recovery.js?v=0.1.0-alpha.3-outland';
import {bleDelay} from './ble.js';

// Opt-in diagnostic workaround, explicitly targeted at the selected LEFT pod.
// It renews the temporary boot window, not Zwift authorization. No other pod
// is reset or disconnected. A bounded failure stops the loop for inspection.
export class LeftClickRecovery{
 constructor(controllers,{now=()=>performance.now(),delay=bleDelay,period=45000,schedule=(fn,ms)=>globalThis.setInterval(fn,ms),cancel=timer=>globalThis.clearInterval(timer),onEvent=()=>{}}={}){Object.assign(this,{controllers,now,delay,period,schedule,cancel,onEvent});this.generation=0;this.state=null;this.timer=null;}
 emit(type,extra={}){this.onEvent({type,deviceId:this.state?.device.id,...extra});}
 start(id){
  const r=this.controllers.devices.get(id);
  if(!r||r.kind!=='click'||r.protocol==='click'||!r.write||!r.device.gatt?.connected)throw Error('Connect the left Click v2 first.');
  if(this.controllers.connecting)throw Error('Wait for controller pairing to finish.');
  this.stop();this.state={device:r.device,nextAt:this.now(),recovering:false,cycles:0};this.generation++;this.timer=this.schedule(()=>{void this.tick();},250);this.emit('recovery-enabled');
 }
 stop(){
  this.generation++;if(this.timer!==null)this.cancel(this.timer);this.timer=null;
  const old=this.state;this.state=null;
  // Cancel an in-flight reconnect as well as the next timer; no late handshake.
  if(old?.recovering&&this.controllers.devices.has(old.device.id))this.controllers.disconnect(old.device.id);
  if(old)this.onEvent({type:'recovery-stopped',deviceId:old.device.id,cycles:old.cycles});
 }
 async tick(){
  const s=this.state,c=this.controllers;
  if(!s||s.recovering||c.connecting||c.hidden||c.disposed||this.now()<s.nextAt)return;
  if(!c.devices.get(s.device.id)?.device.gatt?.connected){this.emit('recovery-failed',{error:'Controller disconnected. Reconnect it before enabling recovery.'});this.stop();return;}
  s.recovering=true;const generation=this.generation,active=()=>this.state===s&&generation===this.generation&&!c.disposed;
  this.emit('recovery-restarting',{cycle:s.cycles+1});
  try{
   try{await restartClickV2(c,s.device.id);}catch(error){if(!active())return;this.emit('recovery-write-interrupted',{error:error.message});}
   if(!active())return;await this.delay(1200);
   for(let attempt=1;attempt<=5&&active();attempt++){
    if(!c.connecting){await c.connect('click',s.device);if(!active())return;
     const r=c.devices.get(s.device.id);
     if(r?.device.gatt?.connected&&r.write){s.cycles++;s.nextAt=this.now()+this.period;this.emit('recovery-reconnected',{cycle:s.cycles,nextInSeconds:this.period/1000});return;}
    }
    if(attempt<5)await this.delay(1000);
   }
   if(active()){this.emit('recovery-failed',{error:'Automatic reconnect failed after five attempts. Reconnect manually.'});this.stop();}
  }catch(error){if(active()){this.emit('recovery-failed',{error:error.message});this.stop();}}
  finally{s.recovering=false;}
 }
}
