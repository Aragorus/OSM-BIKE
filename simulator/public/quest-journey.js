import {METRES_PER_WORLD_UNIT as M} from './units.js?v=0.1.0-alpha.3-outland';

export class QuestRoadPath{
  constructor(points){
    this.points=points;this.lengths=[0];
    for(let i=1;i<points.length;i++)this.lengths.push(this.lengths.at(-1)+Math.hypot(points[i][1]-points[i-1][1],points[i][2]-points[i-1][2],points[i][3]-points[i-1][3])*M);
    this.length=this.lengths.at(-1)||0;
  }
  sample(distance){
    distance=Math.max(0,Math.min(this.length,distance));let i=1;
    while(i<this.points.length-1&&this.lengths[i]<distance)i++;
    const a=this.points[i-1],b=this.points[i]??a,length=this.lengths[i]-this.lengths[i-1],t=length>0?(distance-this.lengths[i-1])/length:0;
    return {point:[1,2,3].map(k=>a[k]+(b[k]-a[k])*t),heading:Math.atan2(-(b[1]-a[1]),-(b[3]-a[3])),index:i};
  }
  project(point){
    let best={distance:Infinity,along:0};
    for(let i=1;i<this.points.length;i++){
      const a=this.points[i-1],b=this.points[i],dx=b[1]-a[1],dz=b[3]-a[3],t=Math.max(0,Math.min(1,((point[0]-a[1])*dx+(point[2]-a[3])*dz)/(dx*dx+dz*dz||1)));
      const distance=Math.hypot(point[0]-a[1]-dx*t,point[2]-a[3]-dz*t)*M;
      if(distance<best.distance)best={distance,along:this.lengths[i-1]+(this.lengths[i]-this.lengths[i-1])*t};
    }
    return best;
  }
  remaining(distance){const sample=this.sample(distance);return [[0,...sample.point,sample.heading],...this.points.slice(sample.index)];}
}

export class QuestJourney{
  constructor(kind,route,{pace=5,startMetres=kind==='catch'?24:10}={}){
    this.kind=kind;this.path=new QuestRoadPath(route.points);this.distance=Math.min(startMetres,this.path.length/3);
    this.pace=Math.max(2.5,Math.min(6,pace));this.phase=0;this.direction=1;this.capture=0;this.caught=false;this.arrived=false;this.speed=0;this.waiting='';this.position=this.path.sample(this.distance);
  }
  update(dt,player,{resolve=sample=>sample,canMove=()=>true}={}){
    dt=Math.max(0,Math.min(.2,dt));this.speed=0;
    const here=resolve(this.path.sample(this.distance));if(!here){this.waiting='terrain';return;}
    this.position=here;this.gap=Math.hypot(...player.map((v,i)=>v-here.point[i]))*M;
    if(this.caught||this.arrived||!dt)return;
    const projected=this.path.project(player);
    if(this.kind==='catch'){
      this.capture=this.gap<=3&&canMove(here,{...here,point:player})?this.capture+dt:0;
      if(this.capture>=.75){this.caught=true;return;}
      if(this.gap>65){this.waiting='distant';return;}
      if(Math.abs(projected.along-this.distance)>4)this.direction=projected.along>this.distance?-1:1;
      if(this.distance<1)this.direction=1;
      if(this.distance>this.path.length-1)this.direction=-1;
      const cycle=this.phase%8,multiplier=cycle<2?1.45:cycle<5?1:.42;
      this.speed=this.pace*multiplier;
    }else{
      if(this.gap>30||projected.along>this.distance+14||projected.distance>15){this.waiting='rider';return;}
      this.speed=this.pace;
    }
    const next=Math.max(0,Math.min(this.path.length,this.distance+this.direction*this.speed*dt)),sample=resolve(this.path.sample(next));
    if(!sample||!canMove(here,sample)){this.speed=0;this.waiting='terrain';return;}
    this.waiting='';this.phase+=dt;this.distance=next;this.position=sample;
    if(this.direction<0)this.position={...sample,heading:sample.heading+Math.PI};
    if(this.kind==='escort'&&this.distance>=this.path.length-.05){this.arrived=true;this.speed=0;}
  }
}
