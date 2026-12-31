export const MINUTES_PER_DAY=1440;
export const REAL_SECONDS_PER_WORLD_MINUTE=5;
const DAY_SECONDS=MINUTES_PER_DAY*REAL_SECONDS_PER_WORLD_MINUTE;
export const SUNRISE_MINUTE=5*60;
export const SUNSET_MINUTE=19*60;
export const SUN_POSITION=Object.freeze([0,830,0]);

export function validWorldClock(clock){
  return Number.isInteger(clock?.minute)&&clock.minute>=0&&clock.minute<MINUTES_PER_DAY&&
    Number.isSafeInteger(clock.setAt)&&clock.setAt>=0;
}

export function sharedWorldTime(serverTime,clock){
  if(clock)return advanceWorldTime(clock.minute,(serverTime-clock.setAt)/1000);
  const seconds=serverTime/1000;
  return ((seconds%DAY_SECONDS+DAY_SECONDS)%DAY_SECONDS)*MINUTES_PER_DAY/DAY_SECONDS;
}

export function advanceWorldTime(minute,seconds){
  return (minute+Math.max(0,seconds)*MINUTES_PER_DAY/DAY_SECONDS)%MINUTES_PER_DAY;
}

export function solarCycleMinute(minute){
  const daylight=SUNSET_MINUTE-SUNRISE_MINUTE;
  const sinceDawn=((minute-SUNRISE_MINUTE)%MINUTES_PER_DAY+MINUTES_PER_DAY)%MINUTES_PER_DAY;
  const phase=sinceDawn<=daylight?360+720*sinceDawn/daylight:
    1080+720*(sinceDawn-daylight)/(MINUTES_PER_DAY-daylight);
  return phase%MINUTES_PER_DAY;
}

export function sunDirectionAt(minute){
  const angle=(solarCycleMinute(minute)-720)*2*Math.PI/MINUTES_PER_DAY;
  // East is -X and north is +Z on the native map.
  return [Math.sin(angle),Math.cos(angle),0];
}

// Approximate solar ephemeris from UTC and the simulated location, not the
// rider's physical location. Apparent solar time is intentionally independent
// of political time-zone boundaries and daylight-saving rules.
export function earthSolarState(lat,lon,date=new Date()){
  const rad=Math.PI/180,year=date.getUTCFullYear();
  const day=(date.getTime()-Date.UTC(year,0,1))/86400000;
  const days=(Date.UTC(year+1,0,1)-Date.UTC(year,0,1))/86400000;
  const gamma=2*Math.PI*(day-.5)/days;
  const equation=229.18*(.000075+.001868*Math.cos(gamma)-.032077*Math.sin(gamma)-.014615*Math.cos(2*gamma)-.040849*Math.sin(2*gamma));
  const decl=.006918-.399912*Math.cos(gamma)+.070257*Math.sin(gamma)-.006758*Math.cos(2*gamma)+.000907*Math.sin(2*gamma)-.002697*Math.cos(3*gamma)+.00148*Math.sin(3*gamma);
  const minute=((day*1440+4*lon+equation)%1440+1440)%1440;
  const h=(minute-720)*rad/4,phi=lat*rad;
  const direction=[Math.cos(decl)*Math.sin(h),Math.sin(phi)*Math.sin(decl)+Math.cos(phi)*Math.cos(decl)*Math.cos(h),Math.cos(phi)*Math.sin(decl)-Math.sin(phi)*Math.cos(decl)*Math.cos(h)];
  return {minute,direction,night:direction[1]<-.015};
}

export function worldTimeLabel(minute){
  const whole=Math.floor(minute);
  return String(Math.floor(whole/60)).padStart(2,'0')+':'+String(whole%60).padStart(2,'0');
}
