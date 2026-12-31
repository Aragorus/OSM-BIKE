export const FTMS_SERVICE=0x1826,INDOOR_BIKE_DATA=0x2ad2,FTMS_FEATURE=0x2acc,FTMS_CONTROL_POINT=0x2ad9;
export const SUPPORTED_POWER_RANGE=0x2ad8;
export function targetPowerCommand(watts,{min=0,max=2000,step=1}={}){
  if(![watts,min,max,step].every(Number.isFinite)||min<0||max<min||step<=0)throw Error('Invalid trainer power target');
  const p=new Uint8Array(3),v=new DataView(p.buffer);p[0]=0x05;
  const target=watts<=0?0:Math.max(min,Math.min(max,min+Math.round((watts-min)/step)*step));
  v.setInt16(1,Math.min(32767,Math.round(target)),true);return p;
}
export function parseIndoorBike(value){
  const v=ArrayBuffer.isView(value)?new DataView(value.buffer,value.byteOffset,value.byteLength):new DataView(value);if(v.byteLength<2)throw Error('Truncated indoor bike data');const flags=v.getUint16(0,true);let at=2,power=null,cadence=null;
  const take=n=>{if(at+n>v.byteLength)throw Error('Truncated indoor bike data');const start=at;at+=n;return start;};
  if(!(flags&1))take(2);if(flags&2)take(2);if(flags&4)cadence=v.getUint16(take(2),true)/2;if(flags&8)take(2);if(flags&16)take(3);if(flags&32)take(2);if(flags&64)power=Math.max(0,v.getInt16(take(2),true));if(flags&128)take(2);if(flags&256)take(5);if(flags&512)take(1);if(flags&1024)take(1);if(flags&2048)take(2);if(flags&4096)take(2);
  return{power,cadence:cadence!==null&&cadence<=400?cadence:null};
}
// FTMS 0x11: wind (0.001 m/s), gradient (0.01%), Crr (0.0001),
// aerodynamic coefficient (0.01 kg/m). Grade is a ratio, e.g. .15 = 15%.
export function simulationCommand(grade,{limit=18,crr=.00325,wind=0,windResistance=.19012}={}){
  if(![grade,limit,crr,wind,windResistance].every(Number.isFinite))throw Error('Invalid trainer simulation parameters');
  const p=new Uint8Array(7),v=new DataView(p.buffer);p[0]=0x11;v.setInt16(1,Math.max(-32768,Math.min(32767,Math.round(wind*1000))),true);v.setInt16(3,Math.round(Math.max(-limit/100,Math.min(limit/100,grade))*10000),true);p[5]=Math.max(0,Math.min(255,Math.round(crr*10000)));p[6]=Math.max(0,Math.min(255,Math.round(windResistance*100)));return p;
}
