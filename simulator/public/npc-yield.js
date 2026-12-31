import {worldUnits,METRES_PER_WORLD_UNIT as M} from './units.js?v=0.1.0-alpha.3-outland';
// A temporary offset leaves home positions and database patrols untouched.
export function yieldToBike(state,base,dt,{rider,origin,floor,water=()=>null,blocked=()=>false,seed=1}){
 dt=Math.max(0,Math.min(.2,dt));state.x??=0;state.z??=0;state.hold??=0;
 const speed=rider.speed??0,sign=Math.sign(speed)||1,fx=-Math.sin(rider.heading??0)*sign,fz=-Math.cos(rider.heading??0)*sign,rx=-fz,rz=fx;
 const dx=base.x+state.x-origin.x-rider.x,dz=base.z+state.z-origin.z-rider.z;
 const ahead=(dx*fx+dz*fz)*M,lateral=(dx*rx+dz*rz)*M,range=Math.min(24,Math.max(6,Math.abs(speed)*2.2+4));
 const threat=Math.abs(speed)>.4&&ahead>-1.5&&ahead<range&&Math.abs(lateral)<2.1&&Math.abs(base.y-(rider.groundY??base.y))<worldUnits(3);
 const safe=(x,z,reference)=>{
  const lx=x-origin.x,lz=z-origin.z,y=floor(lx,lz,reference);
  if(!Number.isFinite(y)||Math.abs(y-reference)>worldUnits(.3)||blocked(lx,y,lz)||(water(lx,lz)?.height??-Infinity)>y+worldUnits(.1))return null;
  return y;
 };
 const safePath=target=>{
  const dx=target.x-state.x,dz=target.z-state.z,steps=Math.max(1,Math.ceil(Math.hypot(dx,dz)/worldUnits(.3)));let height=state.y??base.y;
  for(let i=1;i<=steps;i++){height=safe(base.x+state.x+dx*i/steps,base.z+state.z+dz*i/steps,height);if(height===null)return false;}
  return true;
 };
 if(threat){
  state.hold=1.5;
  if(!state.target||Math.hypot(state.target.x-state.x,state.target.z-state.z)<worldUnits(.2)){
   const baseSide=((base.x-origin.x-rider.x)*rx+(base.z-origin.z-rider.z)*rz)*M;
   const preferred=Math.abs(baseSide)>.15?Math.sign(baseSide):((seed%2)?1:-1);
   for(const side of [preferred,-preferred]){
    const offset=Math.max(-worldUnits(4),Math.min(worldUnits(4),worldUnits(side*2.8-baseSide)));
    const target={x:rx*offset,z:rz*offset};
    if(safePath(target)){state.target=target;break;}
   }
  }
 }else if(ahead < -3||ahead>range||Math.abs(speed)<=.4&&Math.hypot(dx,dz)*M>5||Math.abs(base.y-(rider.groundY??base.y))>worldUnits(3))state.hold=Math.max(0,state.hold-dt);
 if(!state.hold)state.target={x:0,z:0};
 const target=state.target??{x:state.x,z:state.z},ox=state.x,oz=state.z,tx=target.x-ox,tz=target.z-oz,distance=Math.hypot(tx,tz),step=Math.min(distance,worldUnits(1.6)*dt);
 if(step>0){
  const nx=ox+tx/distance*step,nz=oz+tz/distance*step;
  const y=safe(base.x+nx,base.z+nz,state.y??base.y);
  if(y!==null){state.x=nx;state.z=nz;state.y=y;}else state.target=null;
 }
 if(Math.hypot(state.x,state.z)<.001&&!state.hold){state.x=state.z=0;state.y=undefined;}
 const moving=Math.hypot(state.x-ox,state.z-oz)>.0001;
 return {...base,x:base.x+state.x,z:base.z+state.z,y:state.x||state.z?(safe(base.x+state.x,base.z+state.z,base.y)??base.y):base.y,
  yielding:moving,heading:moving?Math.atan2(ox-state.x,oz-state.z):base.heading};
}
