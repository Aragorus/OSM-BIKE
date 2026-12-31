import {METRES_PER_WORLD_UNIT as M} from './units.js?v=0.1.0-alpha.3-outland';
const compiled=new WeakMap();
export function compilePatrol(route){
 if(compiled.has(route))return compiled.get(route);
 const segments=[];let duration=0;
 if(!Array.isArray(route.points)||route.points.length<2||!(route.speed>0))return null;
 for(let i=0;i<route.points.length;i++){
  const a=route.points[i],b=route.points[(i+1)%route.points.length];
  const distance=Math.hypot(b[0]-a[0],b[1]-a[1],b[2]-a[2]),walk=distance/route.speed,wait=Math.max(0,b[3]||0);
  segments.push({a,b,start:duration,walk,wait});duration+=walk+wait;
 }
 if(!(duration>0))return null;
 const value={segments,duration};compiled.set(route,value);return value;
}
export function patrolPosition(route,seconds,seed=0){
 const path=compilePatrol(route);if(!path)return null;
 const time=((seconds+(seed>>>0)*.61803398875)%path.duration+path.duration)%path.duration;
 const segment=path.segments.find(s=>time<s.start+s.walk+s.wait)??path.segments.at(-1);
 const {a,b,start,walk}=segment,t=walk?Math.min(1,(time-start)/walk):1,moving=time-start<walk;
 const [x,y,z]=a.slice(0,3).map((v,i)=>v+(b[i]-v)*t);
 const heading=moving?Math.atan2(a[0]-b[0],a[2]-b[2]):Math.PI+(b[4]||0);
 return {x,y,z,heading,state:moving?(route.run?'run':'walk'):'idle',speed:route.speed*M};
}
export function npcTemplateKey(candidate){
 return String(candidate.display)+(candidate.equipmentId===undefined?'':':'+candidate.equipmentId);
}
