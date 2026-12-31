// Standard longitudinal cycling force balance. Keep trainer power separate from
// movement/rendering so a future FTMS/ANT+ adapter can replace the 200 W source.
export const TEST_RIDE=Object.freeze({power:200,mass:75,crr:.00325,cda:.3104,airDensity:1.225,drivetrainEfficiency:.955,headwind:0,wheelInertiaMass:2});
export const SHALLOW_WATER_DEPTH_METRES=1,UNDERWATER_SPEED_KPH=5;
// Follow the loaded riverbed/seabed at any depth. A bridge deck above the
// liquid has a negative depth, so it retains normal cycling speed.
export function waterLimitedSpeed(speed,depthMetres){const limit=UNDERWATER_SPEED_KPH/3.6;return depthMetres>SHALLOW_WATER_DEPTH_METRES?Math.max(-limit,Math.min(limit,speed)):speed;}
export function powerForGrade(grade,boost=false){return boost?1000:grade>.2?400:TEST_RIDE.power;}
export function controlledSpeed(speed,dt,grade,{forward=false,reverse=false,braking=false,boost=false,power=null,settings=TEST_RIDE}={}){
  if(braking)return speed<0?Math.min(0,speed+4.5*dt):advanceSpeed(speed,dt,grade,{power:0,braking:true,settings});
  if(reverse)return speed>.03?advanceSpeed(speed,dt,grade,{power:0,braking:true,settings}):Math.max(-1.5,speed-2*dt);
  if(speed<0)return Math.min(0,speed+((power===null?forward:power>0)?3:1)*dt);
  return advanceSpeed(speed,dt,grade,{power:power===null?(forward?powerForGrade(grade,boost):0):Math.max(0,power),settings});
}
const G=9.80665;
export function cyclingForces(speed,grade,settings=TEST_RIDE){
  const angle=Math.atan(grade),windSpeed=speed+settings.headwind;
  return{gravity:settings.mass*G*Math.sin(angle),rolling:settings.mass*G*Math.cos(angle)*settings.crr,drag:.5*settings.airDensity*settings.cda*windSpeed*Math.abs(windSpeed)};
}
export function requiredPower(speed,grade,settings=TEST_RIDE){const f=cyclingForces(speed,grade,settings);return speed*(f.gravity+f.rolling+f.drag)/settings.drivetrainEfficiency;}
export function equilibriumSpeed(grade,settings=TEST_RIDE,power=settings.power){let low=0,high=100;for(let i=0;i<70;i++){const v=(low+high)/2;if(requiredPower(v,grade,settings)>power)high=v;else low=v;}return(low+high)/2;}
export function advanceSpeed(speed,dt,grade,{power=TEST_RIDE.power,braking=false,settings=TEST_RIDE}={}){
  let v=Math.max(0,speed);const steps=Math.max(1,Math.ceil(dt/.02)),step=dt/steps;
  for(let i=0;i<steps;i++){
    const forces=cyclingForces(v,grade,settings),drive=braking?0:Math.max(0,power)*settings.drivetrainEfficiency/Math.max(v,.8);
    const brake=braking?settings.mass*4.5:0;
    v=Math.max(0,v+step*(drive-forces.gravity-forces.rolling-forces.drag-brake)/(settings.mass+settings.wheelInertiaMass));
  }return v;
}
