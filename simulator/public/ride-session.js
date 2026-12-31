import {METRES_PER_WORLD_UNIT as M} from './units.js?v=0.1.0-alpha.3-outland';
export function durationText(seconds){const s=Math.max(0,Math.floor(seconds)),h=Math.floor(s/3600),m=Math.floor(s%3600/60);return`${h}:${String(m).padStart(2,'0')}:${String(s%60).padStart(2,'0')}`;}
export class RideSession{
  constructor(){this.started=null;this.distance=0;this.gain=0;this.anchor=null;}
  start(now,height){this.started=now;this.distance=0;this.gain=0;this.anchor=height*M;}
  rebase(height){this.anchor=height*M;}
  move(from,to,multiplier=1){if(this.started===null)return;this.distance+=Math.hypot(to.x-from.x,to.y-from.y,to.z-from.z)*M;const y=to.y*M;if(this.anchor===null)this.anchor=y;const rise=y-this.anchor;if(Math.abs(rise)>=.05){if(rise>0)this.gain+=rise*multiplier;this.anchor=y;}}
  moveAir(from,to){if(this.started===null)return;this.distance+=Math.hypot(to.x-from.x,to.z-from.z)*M;this.rebase(to.y);}
  elapsed(now){return this.started===null?0:Math.max(0,(now-this.started)/1000);}
}
export const MAX_ROUTE_SAMPLES=21601;
export class RouteRecording{
  constructor({sampleHz=1}={}){this.sampleHz=[1,5].includes(sampleHz)?sampleHz:1;}
  start(location,author,now,state){this.draft={id:crypto.randomUUID().replaceAll('-',''),location,author,points:[]};this.started=now;this.recording=true;this.mapId=state?.mapId??null;this.needsNewLeg=false;this.sample(now,state);}
  markTransport(){if(!this.draft)return;this.draft.usedTransport=true;this.draft.parts??=[{mapId:this.mapId,points:this.draft.points}];this.needsNewLeg=true;}
  traceParts(mapId){if(!this.draft)return [];return this.draft.parts?this.draft.parts.filter(p=>p.mapId===mapId).map(p=>p.points):this.mapId===mapId?[this.draft.points]:[];}
  sample(now,state){if(!this.recording||!state)return false;if(this.needsNewLeg){this.draft.points=[];this.mapId=state.mapId??null;this.draft.parts.push({mapId:this.mapId,points:this.draft.points});this.needsNewLeg=false;}const t=Math.floor((now-this.started)*this.sampleHz/1000)/this.sampleHz,points=this.draft.points;if(t>21600||points.length>=21600*this.sampleHz+1){this.recording=false;return false;}if(points.length&&points.at(-1)[0]>=t)return false;points.push([t,...[state.x,state.y,state.z].map(n=>Math.round(n*1000)/1000),Math.round(state.heading*10000)/10000]);return true;}
  stop(now,state){this.sample(now,state);this.recording=false;}
}
export function sharedRouteSamples(points){
  const output=[];
  for(const p of points){const t=Math.floor(p[0]);if(!output.length||t>output.at(-1)[0])output.push([t,...p.slice(1)]);}
  return output;
}
export function routeProgress(points,x,z,previous=null){
  if(points.length<2)return null;let best=null,travel=0;const begin=previous===null?0:Math.max(0,previous-8),end=previous===null?points.length-1:Math.min(points.length-1,previous+100);
  for(let i=0;i<points.length-1;i++){const a=points[i],b=points[i+1],dx=b[1]-a[1],dz=b[3]-a[3],length=Math.hypot(dx,b[2]-a[2],dz)*M;if(i>=begin&&i<end){const u=Math.max(0,Math.min(1,((x-a[1])*dx+(z-a[3])*dz)/(dx*dx+dz*dz||1))),distance=Math.hypot(x-a[1]-u*dx,z-a[3]-u*dz)*M;if(!best||distance<best.distance)best={index:i,distance,travelled:travel+u*length,target:points[Math.min(points.length-1,i+3)]};}travel+=length;}return best&&{...best,remaining:Math.max(0,travel-best.travelled)};
}
