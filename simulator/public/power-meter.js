import {gattOperation,bleDelay,transientGatt} from './ble.js';
import {FTMS_SERVICE,INDOOR_BIKE_DATA,parseIndoorBike} from './ftms.js?v=0.1.0-alpha.3-outland';
// Bluetooth SIG Cycling Power Measurement (0x2A63), with optional CSC cadence.
// Sensor data stays on this device; only cadence is shared with other riders.
export const POWER_SERVICE=0x1818,POWER_MEASUREMENT=0x2a63,CSC_SERVICE=0x1816,CSC_MEASUREMENT=0x2a5b;
export const POWER_TIMEOUT=4000;
const view=value=>ArrayBuffer.isView(value)?new DataView(value.buffer,value.byteOffset,value.byteLength):new DataView(value);
export function parseCyclingPower(value){
  const v=view(value);if(v.byteLength<4)throw Error('Truncated cycling power measurement');const flags=v.getUint16(0,true),power=v.getInt16(2,true);let offset=4,crank=null;
  const skip=n=>{if(offset+n>v.byteLength)throw Error('Truncated cycling power measurement');offset+=n;};
  if(flags&1)skip(1);if(flags&4)skip(2);if(flags&16)skip(6);
  if(flags&32){skip(4);crank={revolutions:v.getUint16(offset-4,true),time:v.getUint16(offset-2,true)};}
  for(const[flag,length]of[[64,4],[128,4],[256,3],[512,2],[1024,2],[2048,2]])if(flags&flag)skip(length);
  return{power:Math.max(0,power),crank};
}
export function parseCSCCrank(value){const v=view(value);if(v.byteLength<1)throw Error('Truncated cadence measurement');const flags=v.getUint8(0),offset=1+(flags&1?6:0);if(v.byteLength<offset+(flags&2?4:0))throw Error('Truncated cadence measurement');return flags&2?{revolutions:v.getUint16(offset,true),time:v.getUint16(offset+2,true)}:null;}
export class PowerReadings{
  constructor(){this.reset();}
  reset(){this.power=0;this.powerAt=null;this.crank=null;this.cadence=null;this.motionAt=null;this.powerCrank=false;this.packetInterval=null;this.lastCadence=null;this.restartCadence=null;this.directCadence=null;this.directCadenceAt=null;}
  cadenceTimeout(){const rpm=this.cadence||this.lastCadence,period=rpm?60000/rpm:1000;return Math.min(5000,Math.max(700,period+(this.packetInterval||250)+150));}
  acceptPower(value,now){const sample=parseCyclingPower(value);if(this.powerAt!==null&&now>this.powerAt){const interval=now-this.powerAt;this.packetInterval=this.packetInterval===null?interval:this.packetInterval*.75+interval*.25;}this.power=sample.power;this.powerAt=now;if(sample.crank){if(!this.powerCrank){this.crank=null;this.cadence=null;this.powerCrank=true;}this.acceptCrank(sample.crank,now);}}
  acceptFTMS(value,now){const sample=parseIndoorBike(value);if(sample.power!==null){if(this.powerAt!==null&&now>this.powerAt){const interval=now-this.powerAt;this.packetInterval=this.packetInterval===null?interval:this.packetInterval*.75+interval*.25;}this.power=sample.power;this.powerAt=now;}if(sample.cadence!==null){this.directCadence=sample.cadence;this.directCadenceAt=now;}}
  acceptCSC(value,now){const crank=parseCSCCrank(value);if(!this.powerCrank&&crank)this.acceptCrank(crank,now);}
  acceptCrank(crank,now){
    const previous=this.crank;if(!previous){this.crank={...crank,at:now};this.motionAt=now;return;}
    const revolutions=(crank.revolutions-previous.revolutions+65536)%65536,ticks=(crank.time-previous.time+65536)%65536;
    if(!revolutions&&!ticks)return;
    const rpm=ticks?revolutions*60*1024/ticks:Infinity;
    if(revolutions>0&&rpm>0&&rpm<=400&&now-previous.at<60000){
      // The first interval after a stop includes the idle time. Rebase it,
      // starting only the animation at the last measured cadence until the
      // next crank event supplies a valid current rate. Watts stay untouched.
      if(this.lastCadence!==null&&now-previous.at>this.cadenceTimeout()){this.cadence=null;this.restartCadence=this.lastCadence;}
      else{this.cadence=rpm;this.lastCadence=rpm;this.restartCadence=null;}this.motionAt=now;
    }else{this.cadence=null;this.restartCadence=null;this.motionAt=now;}
    this.crank={...crank,at:now};
  }
  sample(now){const packetAge=this.powerAt===null?null:Math.max(0,now-this.powerAt),fresh=packetAge!==null&&packetAge<=POWER_TIMEOUT,stopped=!fresh||this.motionAt!==null&&now-this.motionAt>this.cadenceTimeout();return{power:fresh?this.power:0,cadence:!fresh?0:this.directCadenceAt!==null&&now-this.directCadenceAt<=POWER_TIMEOUT?this.directCadence:stopped?0:this.cadence,animationCadence:!fresh?0:this.directCadenceAt!==null&&now-this.directCadenceAt<=POWER_TIMEOUT?this.directCadence:stopped?0:this.cadence??this.restartCadence,fresh,packetAge,packetInterval:this.packetInterval};}
}
export class PowerMeter{
  constructor({getBluetooth=()=>globalThis.navigator?.bluetooth,now=()=>performance.now(),onChange=()=>{},wait=bleDelay}={}){this.getBluetooth=getBluetooth;this.wait=wait;this.trace=[];this.stage='';this.profile='';this.now=now;this.onChange=onChange;this.readings=new PowerReadings();this.selected=false;this.connection='idle';this.generation=0;this.listeners=[];this.error='';this.label='power meter';this.serviceId=POWER_SERVICE;this.characteristicId=POWER_MEASUREMENT;this.optionalServices=[CSC_SERVICE];this.acceptReading=(value,now)=>this.readings.acceptPower(value,now);}
  get supported(){return Boolean(this.getBluetooth()?.requestDevice);}
  get connecting(){return this.connection==='choosing'||this.connection==='connecting';}
  sample(){const value=this.readings.sample(this.now()),active=this.connection==='connected'&&!this.hidden;return{...value,power:active?value.power:0,cadence:active?value.cadence:0,animationCadence:active?value.animationCadence:0,fresh:active&&value.fresh};}
  notify(){this.onChange();}
  clearListeners(){for(const[target,event,listener]of this.listeners)target.removeEventListener(event,listener);this.listeners=[];}
  listen(target,event,listener){target.addEventListener(event,listener);this.listeners.push([target,event,listener]);}
  async connectFallback(server,generation){try{await this.subscribe(server,CSC_SERVICE,CSC_MEASUREMENT,(value,now)=>this.readings.acceptCSC(value,now),generation);}catch{}}
  recordStage(stage){this.stage=stage;this.trace.push(stage);if(this.trace.length>16)this.trace.shift();this.notify();}
  async operation(device,label,fn,generation){if(generation!==this.generation)throw Error('Connection cancelled');this.recordStage(label);let result;try{result=await gattOperation(device,fn);}catch(error){error.bleStage=label;throw error;}if(generation!==this.generation)throw Error('Connection cancelled');return result;}
  async subscribe(server,serviceId,characteristicId,accept,generation){
    const service=await this.operation(this.device,'Discover service '+serviceId.toString(16),()=>server.getPrimaryService(serviceId),generation),characteristic=await this.operation(this.device,'Discover measurement '+characteristicId.toString(16),()=>service.getCharacteristic(characteristicId),generation);
    const handler=event=>{if(generation!==this.generation||this.hidden)return;try{accept(event.target.value,this.now());this.error='';this.notify();}catch{this.error='Invalid sensor packet; waiting for a valid reading.';this.notify();}};
    this.listen(characteristic,'characteristicvaluechanged',handler);try{await this.operation(this.device,'Enable notifications '+characteristicId.toString(16),()=>characteristic.startNotifications(),generation);}catch(error){characteristic.removeEventListener('characteristicvaluechanged',handler);throw error;}return characteristic;
  }
  async connect({choose=false,networkDevice=null}={}){
    if(this.connecting||this.disposed)return;if(!networkDevice&&!this.supported){this.error='Use Chrome or Edge on a Bluetooth-enabled computer, or Chrome on Android. This browser does not expose Web Bluetooth.';this.notify();return;}
    const generation=++this.generation;this.clearListeners();this.readings.reset();this.error='';this.trace=[];let device;
    try{
      this.connection=!networkDevice&&(choose||!this.device)?'choosing':'connecting';this.notify();
      const powerSource=this.serviceId===POWER_SERVICE,options=powerSource?{filters:[{services:[POWER_SERVICE]},{services:[FTMS_SERVICE]},{namePrefix:'Tacx'},{namePrefix:'TACX'},{namePrefix:'NEO'},{namePrefix:'KICKR'},{namePrefix:'Wahoo'}],optionalServices:[POWER_SERVICE,FTMS_SERVICE,CSC_SERVICE]}:{filters:[{services:[this.serviceId]}],optionalServices:this.optionalServices};
      device=networkDevice??(choose||!this.device?await this.getBluetooth().requestDevice(options):this.device);if(generation!==this.generation)return;
      if(this.device&&this.device!==device)this.device.gatt?.disconnect();this.device=device;this.selected=true;this.connection='connecting';this.profile='';this.notify();
      for(let attempt=0;attempt<3;attempt++){
        try{
          this.clearListeners();const server=await this.operation(device,'Connect GATT'+(attempt?' · retry '+attempt:''),()=>device.gatt.connect(),generation);this.server=server;
          if(powerSource){
            const trainer=networkDevice||/tacx|neo|flux|kickr|wahoo|trainer/i.test(device.name||''),profiles=trainer?[FTMS_SERVICE,POWER_SERVICE]:[POWER_SERVICE,FTMS_SERVICE];let connected=false,last,failures=[];
            for(const service of profiles){try{await this.subscribe(server,service,service===FTMS_SERVICE?INDOOR_BIKE_DATA:POWER_MEASUREMENT,(v,t)=>service===FTMS_SERVICE?this.readings.acceptFTMS(v,t):this.acceptReading(v,t),generation);this.profile=service===FTMS_SERVICE?'FTMS':'Cycling Power';connected=true;break;}catch(error){if(generation!==this.generation)throw error;last=error;failures.push(error);}}
            if(!connected)throw failures.find(transientGatt)||last;
          }else await this.subscribe(server,this.serviceId,this.characteristicId,this.acceptReading,generation);
          if(generation!==this.generation)return;this.connection='connected';this.recordStage('Connected'+(this.profile?' · '+this.profile:''));
          this.listen(device,'gattserverdisconnected',()=>{if(generation!==this.generation)return;this.generation++;this.clearListeners();this.readings.reset();this.server=null;this.connection='disconnected';this.error='Connection lost. Reconnect the '+this.label+'.';this.notify();});
          await this.connectFallback(server,generation);if(generation===this.generation)this.recordStage('Connected'+(this.profile?' · '+this.profile:''));return;
        }catch(error){if(generation!==this.generation)return;if(networkDevice||attempt===2||!transientGatt(error))throw error;this.clearListeners();device.gatt?.disconnect();this.readings.reset();this.recordStage('Retrying Bluetooth connection…');await this.wait(300*(attempt+1));}
      }
    }catch(error){if(generation!==this.generation)return;this.clearListeners();device?.gatt?.disconnect();this.server=null;this.readings.reset();this.connection=this.selected?'disconnected':'idle';this.error=networkDevice?error.message:error.name==='NotFoundError'&&!this.selected?'No '+this.label+' selected. Wake the sensor, then try again.':(error.bleStage||this.stage)+': '+(error.message||'Could not connect')+'. Close other trainer apps and browser tabs, wake the device, then reconnect.';this.notify();}
  }
  useKeyboard(){this.generation++;this.clearListeners();this.device?.gatt?.disconnect();this.device=null;this.server=null;this.profile='';this.selected=false;this.connection='idle';this.error='';this.readings.reset();this.notify();}
  suspend(){this.hidden=true;this.readings.reset();this.notify();}
  resume(){this.hidden=false;this.readings.reset();this.notify();}
  dispose(){this.disposed=true;this.useKeyboard();}
}
