import {PowerMeter} from './power-meter.js?v=0.1.0-alpha.3-outland';
export const HEART_RATE_SERVICE=0x180d,HEART_RATE_MEASUREMENT=0x2a37,HEART_RATE_TIMEOUT=5000;
export function parseHeartRate(value){const v=ArrayBuffer.isView(value)?new DataView(value.buffer,value.byteOffset,value.byteLength):new DataView(value);if(v.byteLength<2)throw Error('Truncated heart-rate measurement');const flags=v.getUint8(0);if(flags&1&&v.byteLength<3)throw Error('Truncated heart-rate measurement');const bpm=flags&1?v.getUint16(1,true):v.getUint8(1),contact=flags&4?Boolean(flags&2):null;return{bpm:contact===false||!bpm?null:bpm,contact};}
export class HeartRateReadings{
  constructor(){this.reset();}
  reset(){this.bpm=null;this.contact=null;this.at=null;}
  accept(value,now){const sample=parseHeartRate(value);this.bpm=sample.bpm;this.contact=sample.contact;this.at=now;}
  sample(now){const fresh=this.at!==null&&now-this.at<=HEART_RATE_TIMEOUT;return{bpm:fresh?this.bpm:null,contact:fresh?this.contact:null,fresh};}
}
// Independent device/permission/connection from the power meter. Never included
// in multiplayer state, route recordings, storage or server requests.
export class HeartRateSensor extends PowerMeter{
  constructor(options){super(options);this.label='heart-rate sensor';this.serviceId=HEART_RATE_SERVICE;this.characteristicId=HEART_RATE_MEASUREMENT;this.optionalServices=[];this.readings=new HeartRateReadings();this.acceptReading=(value,now)=>this.readings.accept(value,now);}
  async connectFallback(){}
  sample(){const value=this.readings.sample(this.now()),active=this.connection==='connected'&&!this.hidden;return{...value,bpm:active?value.bpm:null,fresh:active&&value.fresh};}
  disconnect(){this.useKeyboard();}
}
