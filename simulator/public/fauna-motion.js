import {METRES_PER_WORLD_UNIT as M} from './units.js';
import {updateSpawnMotion} from './creature-spawns.js?v=0.1.0-alpha.3-outland';
const TAU=Math.PI*2;
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
export function faunaRandom(seed){let n=seed>>>0||1;return()=>{n=(Math.imul(n,1664525)+1013904223)>>>0;return n/4294967296;};}
export function faunaClips(clips=[]){
  const pick=(pattern)=>clips.find(c=>pattern.test(c.name))??null;
  return {
    idle:pick(/^(?:Stand|Idle)(?:$| \(ID 0 variation 0\))/i),
    walk:pick(/^Walk(?:$| \(ID 4 variation 0\))/i),
    death:pick(/^Death(?:$| \(ID 1 variation 0\))/i),
    fly:pick(/^Fly(?:$| \(ID 135 variation 0\))/i)??pick(/^FlyFly(?:$| \(ID 364 variation 0\))/i),
    swim:pick(/^Swim(?:$| \(ID 42 variation 0\))/i),
    swimIdle:pick(/^SwimIdle(?:$| \(ID 41 variation 0\))/i)
  };
}
export function animalMotion(row,canWalk){
  const random=faunaRandom(row.seed);
  return {x:row.x,y:row.y,z:row.z,homeX:row.x,homeZ:row.z,angle:-row.yaw,random,state:'idle',canWalk,until:1+4*random(),target:null};
}
function idle(m){m.state='idle';m.until=3+6*m.random();m.target=null;}
function walkTarget(m,direction,speed,siteAt,radius){
  // Validate small, forward motion segments before taking a single step.
  const length=speed*.30/M,x=m.x+Math.cos(direction)*length,z=m.z+Math.sin(direction)*length;
  if(Math.hypot(x-m.homeX,z-m.homeZ)>radius/M)return null;
  const site=siteAt(x,z);
  if(!site||Math.abs(site.y-m.y)>Math.max(.35,length*.8))return null;
  return {x,y:site.y,z,angle:direction};
}
export function advanceAnimalMotion(m,dt,siteAt,speed=.6,radius=8){
  dt=clamp(dt,0,.2);m.until-=dt;
  if(!m.canWalk||m.state==='dead')return m;
  if(m.state==='idle'){
    if(m.until>0)return m;
    for(let i=0;i<8;i++){
      const direction=m.random()*TAU;
      const target=walkTarget(m,direction,speed,siteAt,radius);
      if(target){m.angle=direction;m.target=target;m.state='walk';m.until=2+5*m.random();break;}
    }
    if(!m.target){idle(m);return m;}
  }
  if(m.state==='walk'){
    if(m.until<=0){idle(m);return m;}
    if(!m.target){
      m.target=walkTarget(m,m.angle,speed,siteAt,radius);
      if(!m.target){idle(m);return m;}
    }
    const p=m.target,distance=Math.hypot(p.x-m.x,p.z-m.z),t=distance>1e-6?Math.min(1,speed*dt/M/distance):1;
    m.x+=(p.x-m.x)*t;m.y+=(p.y-m.y)*t;m.z+=(p.z-m.z)*t;
    if(t>=1)m.target=null;
  }
  return m;
}
// Reuse the classic simulator's idle/wander behaviour for GLBs without
// animation clips. Sample terrain/habitat at 5 Hz, interpolate per frame.
// No unverified skeletal retargeting is involved.
export function advanceOriginalAnimalMotion(m,dt,siteAt,speed=.4,radius=8){
 if(!m.canWalk||m.state==='dead')return m;
 let remaining=clamp(dt,0,.2);
 const step=.2;
 const walk=m.original??={position:{x:m.x,y:m.y,z:m.z},home:{x:m.homeX,y:m.y,z:m.homeZ},heading:-m.angle-Math.PI/2,seed:Math.floor(m.random()*4294967296),state:'idle',last:0,until:m.until*1000};
 walk.speed=speed;walk.radius=radius/M;
 while(remaining>1e-8){
  if(!m.originalStep){
   const from={x:m.x,y:m.y,z:m.z};walk.position={...from};
   updateSpawnMotion(walk,walk.last+step*1000,{origin:{x:0,z:0},floor:(x,z)=>siteAt(x,z)?.y??NaN,water:()=>null});
   m.state=walk.state;
   if(m.state==='walk')m.angle=-walk.heading-Math.PI/2;
   m.originalStep={from,to:{...walk.position},elapsed:0};
  }
  const s=m.originalStep,used=Math.min(remaining,step-s.elapsed);s.elapsed+=used;remaining-=used;
  const t=clamp(s.elapsed/step,0,1);
  for(const key of ['x','y','z'])m[key]=s.from[key]+(s.to[key]-s.from[key])*t;
  if(s.elapsed>=step-1e-8)m.originalStep=null;
 }
 return m;
}
// A very small ground-anchored body sway makes rigid fallback movements
// less lifeless without inventing leg joints or claiming a skeletal gait.
export function fallbackAnimalPose(phase,age,size,moving){
 const t=phase+age*(moving?9:1.6);
 return {lift:moving?Math.min(.035,size*.025)*(1-Math.cos(t))*.5/M:0,
   pitch:moving?.025*Math.sin(t):0,breath:1+(moving?.002:.006)*Math.sin(t)};
}
export function angleToward(angle,target,dt,rate=4){
  const diff=((target-angle+Math.PI)%TAU+TAU)%TAU-Math.PI;
  return angle+clamp(diff,-rate*dt,rate*dt);
}
// Swept front-to-back ride path: crossing a small animal between render
// frames still counts. Ignore teleports, vertical separation and stationary contacts.
export function riderHitsAnimal(previous,current,animal,radius){
  if(!previous||!current||!animal||!Number.isFinite(radius)||radius<=0)return false;
  const dx=current.x-previous.x,dz=current.z-previous.z,len=dx*dx+dz*dz;
  if(len<.000001||len>(8/M)**2)return false;
  const t=clamp(((animal.x-previous.x)*dx+(animal.z-previous.z)*dz)/len,0,1);
  const x=previous.x+dx*t,z=previous.z+dz*t,y=previous.y+(current.y-previous.y)*t;
  return Math.hypot(x-animal.x,z-animal.z)*M<=radius&&Math.abs(y-animal.y)*M<.85;
}
