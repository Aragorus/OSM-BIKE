import {gattOperation,writeCharacteristic} from './ble.js';
import {FTMS_SERVICE,FTMS_FEATURE,FTMS_CONTROL_POINT,SUPPORTED_POWER_RANGE,simulationCommand,targetPowerCommand} from './ftms.js?v=0.1.0-alpha.3-outland';
export class TrainerControl{
  constructor(source,{onChange=()=>{},now=()=>performance.now(),timeout=3000}={}){this.source=source;this.onChange=onChange;this.now=now;this.timeout=timeout;this.enabled=false;this.connection='idle';this.limit=18;this.mode='simulation';this.ergWatts=200;this.generation=0;this.lastSent=-Infinity;this.target=0;this.sent=null;}
  notify(){this.onChange();}
  adjustPower(steps){if(!Number.isFinite(steps))return;const range=this.powerRange||{min:0,max:2000};this.ergWatts=Math.max(Math.max(10,range.min),Math.min(range.max,this.ergWatts+Math.trunc(steps)*10));this.notify();}
  async enable(mode='simulation'){
    if(['connecting','closing'].includes(this.connection))return;if(!['simulation','power','erg'].includes(mode))throw Error('Unknown trainer mode');if(this.source.connection!=='connected'||!this.source.server){this.error='Connect your trainer as the power source first.';this.notify();return;}
    const generation=++this.generation;this.cleanup();this.mode=mode;this.powerRange={min:0,max:2000,step:1};this.enabled=true;this.device=this.source.device;this.connection='connecting';this.error='';this.notify();
    try{
      const service=await gattOperation(this.device,()=>this.source.server.getPrimaryService(FTMS_SERVICE));
      // Feature reads are optional: the control-point response remains authoritative.
      try{const feature=await gattOperation(this.device,()=>service.getCharacteristic(FTMS_FEATURE)),data=await gattOperation(this.device,()=>feature.readValue());if(data.byteLength>=8&&!(data.getUint32(4,true)&(1<<(mode!=='simulation'?3:13))))throw Error('MODE_UNSUPPORTED');}catch(e){if(e.message==='MODE_UNSUPPORTED')throw Error(mode==='erg'?'ERG requires FTMS target-power control.':mode==='power'?'Virtual gearing requires FTMS target-power control. Disable virtual gears to use slope simulation.':'This trainer does not advertise FTMS slope simulation.');}
      if(mode!=='simulation')try{const range=await gattOperation(this.device,()=>service.getCharacteristic(SUPPORTED_POWER_RANGE)),data=await gattOperation(this.device,()=>range.readValue());if(data.byteLength>=6){const min=data.getInt16(0,true),max=data.getInt16(2,true),step=data.getUint16(4,true);if(min>=0&&max>=min&&step>0)this.powerRange={min,max:Math.min(2000,max),step};}}catch{}
      if(generation!==this.generation)return;
      const characteristic=await gattOperation(this.device,()=>service.getCharacteristic(FTMS_CONTROL_POINT));if(generation!==this.generation)return;this.characteristic=characteristic;
      this.listener=e=>{const v=e.target.value;if(v.byteLength<3||v.getUint8(0)!==0x80)return;const pending=this.pending;if(!pending||v.getUint8(1)!==pending.opcode)return;clearTimeout(pending.timer);this.pending=null;const result=v.getUint8(2);result===1?pending.resolve():pending.reject(Error('Trainer rejected command '+pending.opcode.toString(16)+' (result '+result+').'));};
      this.characteristic.addEventListener('characteristicvaluechanged',this.listener);await gattOperation(this.device,()=>this.characteristic.startNotifications());if(generation!==this.generation)return;
      await this.command(new Uint8Array([0]));if(generation!==this.generation)return;this.connection='connected';this.lastSent=-Infinity;this.sent=null;this.outputAt=this.now();this.notify();this.tick(0,false);
    }catch(error){if(generation!==this.generation)return;this.cleanup();this.connection='unavailable';this.enabled=false;this.error=error.message+' Power and cadence can still be used. Older Tacx firmware may require its proprietary control protocol.';this.notify();}
  }
  async command(bytes){
    if(this.pending)throw Error('A trainer command is already pending.');const characteristic=this.characteristic,device=this.device;
    return new Promise((resolve,reject)=>{const pending={opcode:bytes[0],resolve,reject,timer:setTimeout(()=>{if(this.pending!==pending)return;this.pending=null;reject(Error('Trainer response timed out. Another app may hold trainer control.'));},this.timeout)};this.pending=pending;gattOperation(device,()=>{if(this.pending!==pending||this.characteristic!==characteristic)throw Error('Trainer command cancelled.');return writeCharacteristic(characteristic,bytes);}).catch(error=>{if(this.pending===pending){clearTimeout(pending.timer);this.pending=null;reject(error);}});});
  }
  tick(grade,active=true,crr=.00325,watts=0){
    this.targetCrr=active&&Number.isFinite(crr)?Math.max(0,Math.min(.03,crr)):.00325;
    this.target=active&&Number.isFinite(grade)?Math.max(-this.limit/100,Math.min(this.limit/100,grade)):0;
    this.targetWatts=active&&Number.isFinite(watts)?Math.max(0,this.mode==='erg'?this.ergWatts:watts):0;
    if(!this.enabled||this.connection!=='connected')return;
    if(this.source.device!==this.device||this.source.connection!=='connected'){this.cleanup();this.enabled=false;this.connection='disconnected';this.error='Trainer disconnected. Reconnect and enable slope control.';this.notify();return;}
    const now=this.now(),seconds=Math.max(0,Math.min(1,(now-(this.outputAt??now))/1000)),approach=(from,to,step)=>from+Math.max(-step,Math.min(step,to-from));
    const target=active?approach(this.sent??0,this.target,.01*seconds):0,targetCrr=active?approach(this.sentCrr??.00325,this.targetCrr,.002*seconds):.00325;
    const commandWatts=active&&this.mode==='power'&&this.targetWatts>0?approach(this.sentWatts??0,this.targetWatts,60*seconds):this.targetWatts;
    const command=this.mode!=='simulation'?targetPowerCommand(commandWatts,this.powerRange):simulationCommand(target,{limit:this.limit,crr:targetCrr});
    if(!active)this.urgentNeutral=this.busy;
    const signature=Array.from(command).join(',');if(this.busy||active&&now-this.lastSent<1000||signature===this.sentSignature)return;
    this.busy=true;this.lastSent=now;const generation=this.generation;if(!active)this.urgentNeutral=false;this.command(command).then(()=>{if(generation===this.generation){this.sent=target;this.sentCrr=targetCrr;this.sentSignature=signature;this.outputAt=this.now();this.sentWatts=this.mode!=='simulation'?new DataView(command.buffer).getInt16(1,true):null;this.error='';}}).catch(error=>{if(generation===this.generation){this.error=error.message;this.connection='error';this.enabled=false;}}).finally(()=>{if(generation!==this.generation)return;this.busy=false;if(this.urgentNeutral&&this.enabled){this.lastSent=-Infinity;this.tick(0,false);}this.notify();});
  }
  async disable(){
    this.enabled=false;const generation=++this.generation;this.connection='closing';this.notify();
    // Coalesce a neutral command after any outstanding indication, then release.
    try{if(this.pending)await new Promise(resolve=>setTimeout(resolve,this.timeout+50));if(generation!==this.generation)return;if(this.characteristic&&this.device?.gatt?.connected)await this.command(this.mode!=='simulation'?targetPowerCommand(0):simulationCommand(0,{limit:this.limit}));}catch{}
    if(generation!==this.generation)return;
    this.cleanup();this.connection='idle';this.error='';this.notify();
  }
  cleanup(){if(this.pending){clearTimeout(this.pending.timer);this.pending.reject(Error('Trainer control closed.'));this.pending=null;}if(this.characteristic&&this.listener)this.characteristic.removeEventListener('characteristicvaluechanged',this.listener);this.characteristic=null;this.listener=null;this.busy=false;this.sent=null;this.sentSignature=null;this.sentWatts=null;this.sentCrr=null;this.urgentNeutral=false;}
  suspend(){this.urgentNeutral=true;this.lastSent=-Infinity;this.tick(0,false);}
  dispose(){this.disable();}
}
