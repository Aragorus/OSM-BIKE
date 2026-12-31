import {METRES_PER_WORLD_UNIT as M} from './units.js?v=0.1.0-alpha.3-outland';
import {steeringAngle,BIKE_WHEELBASE,BIKE_REAR_OFFSET} from './riding.js?v=ride-balance1';
import {laneTarget} from './auto-pilot-road.js?v=steer2';

const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
// The down/reverse input acts as a brake while guidance is engaged.
export const pilotControls=(enabled,braking,reversing)=>({braking:braking||enabled&&reversing,reverse:!enabled&&reversing});

export class AutoPilot{
  constructor(){this.stop();}

  start(route){
    const restart=route===this.route&&this.status!=='Route complete'?this.progress:null;
    this.route=route;
    this.path=[];
    this.lengths=[];
    const sampleStations=[];
    for(const sample of route.steeringPoints??route.points){
      const point={x:sample[1]*M,z:sample[3]*M},previous=this.path.at(-1);
      const step=previous?distance(previous,point):0;
      // Stationary recording samples need no steering work.
      if(previous&&step<.01){sampleStations.push(this.lengths.at(-1));continue;}
      this.path.push(point);
      this.lengths.push((this.lengths.at(-1)??0)+step);sampleStations.push(this.lengths.at(-1));
    }
    this.progress=route.startIndex!=null?(restart??sampleStations[route.startIndex]):null;
    this.turns=[];
    if(route.location==='mallorca')for(let i=1;i<this.path.length-1;i++){
      const a=this.path[i-1],b=this.path[i],c=this.path[i+1];
      const dot=(b.x-a.x)*(c.x-b.x)+(b.z-a.z)*(c.z-b.z);
      if(dot<.5*distance(a,b)*distance(b,c))this.turns.push(this.lengths[i]);
    }
    this.blockedFor=0;
    this.lastNear=null;
    this.enabled=(this.lengths.at(-1)??0)>.1;
    this.steering=0;
    this.status=this.enabled?'Steering along the route':'Choose a route to use Auto pilot';
    return this.enabled;
  }

  stop(status='Auto pilot off'){
    this.enabled=false;
    this.steering=0;
    this.status=status;
  }

  // Ride tour is a separate, hands-free cruise mode; this is never called
  // by ordinary pedal-controlled autopilot. Its existing speed is unchanged.
  tourSpeed(){
    if(!this.turns?.length)return 6;
    const s=this.progress??0;
    for(const t of this.turns)if(t>=s-10)return Math.min(6,Math.sqrt(6.25+3*Math.max(0,t-s-9)));
    return 6;
  }

  segmentAt(s){
    let low=1,high=this.lengths.length-1;
    while(low<high){
      const middle=(low+high)>>>1;
      if(this.lengths[middle]<s)low=middle+1;
      else high=middle;
    }
    return low;
  }

  nearest(position){
    const low=this.progress===null?0:Math.max(0,this.progress-6);
    const high=this.progress===null?this.lengths.at(-1):this.progress+45;
    let best=null;
    for(let i=this.segmentAt(low);i<this.path.length&&this.lengths[i-1]<=high;i++){
      const a=this.path[i-1],b=this.path[i],start=this.lengths[i-1];
      const dx=b.x-a.x,dz=b.z-a.z,length=this.lengths[i]-start;
      const t=clamp(((position.x-a.x)*dx+(position.z-a.z)*dz)/(length*length),
        Math.max(0,(low-start)/length),Math.min(1,(high-start)/length));
      const gap=Math.hypot(position.x-a.x-dx*t,position.z-a.z-dz*t);
      if(!best||gap<best.gap-1e-7)best={gap,s:start+length*t};
    }
    return best;
  }

  rawPoint(s){
    const end=this.lengths.at(-1);s=clamp(s,0,end);
    const i=this.segmentAt(s),a=this.path[i-1],b=this.path[i];
    const t=(s-this.lengths[i-1])/(this.lengths[i]-this.lengths[i-1]);
    return {x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t};
  }

  // Round each polyline vertex with a quadratic curve. The tangent at each
  // end agrees with its adjacent straight segment. A short trim limits the
  // deviation and never jumps across a hairpin or through a nearby street.
  pointAt(s){
    const n=this.path.length,end=this.lengths.at(-1);s=clamp(s,0,end);
    const i=this.segmentAt(s);
    for(const j of [i-1,i]){
      if(j<=0||j>=n-1)continue;
      const at=this.lengths[j],trim=Math.min(2.4,.42*(at-this.lengths[j-1]),.42*(this.lengths[j+1]-at));
      if(trim<.01||Math.abs(s-at)>trim)continue;
      const a=this.rawPoint(at-trim),b=this.path[j],c=this.rawPoint(at+trim),t=(s-at+trim)/(2*trim),u=1-t;
      return {x:u*u*a.x+2*u*t*b.x+t*t*c.x,z:u*u*a.z+2*u*t*b.z+t*t*c.z};
    }
    return this.rawPoint(s);
  }

  tangentAt(s){
    const a=this.pointAt(s-1.6),b=this.pointAt(s+1.6),l=Math.hypot(b.x-a.x,b.z-a.z)||1;
    return {x:(b.x-a.x)/l,z:(b.z-a.z)/l};
  }
  bendAt(s){
    const a=this.pointAt(s-3),b=this.pointAt(s),c=this.pointAt(s+3),ax=b.x-a.x,az=b.z-a.z,bx=c.x-b.x,bz=c.z-b.z;
    const l=Math.hypot(ax,az)*Math.hypot(bx,bz);if(l<.001)return 0;
    // Positive determinant means a right turn in the world X/Z plane.
    return Math.atan2(ax*bz-az*bx,ax*bx+az*bz)/Math.max(1,(Math.hypot(ax,az)+Math.hypot(bx,bz))*.5);
  }
  targetAt(s,lookup){
    const p=this.pointAt(s);if(!lookup)return p;
    const road=lookup(p,this.tangentAt(s));if(!road)return p;
    return laneTarget(p,road,this.bendAt(s),this.bendAt(s-5),this.bendAt(s+5));
  }

  tick(position,heading,speed,lookup=null){
    if(!this.enabled)return;
    const near=this.nearest(position);if(!near)return;
    this.progress=Math.max(this.progress??0,near.s);this.lastNear=near;
    const end=this.lengths.at(-1);
    if(end-this.progress<1.3&&distance(position,this.targetAt(end,lookup))<1.8){
      this.stop('Route complete');return;
    }
    // Preview the turn and reduce the steering lookahead through bends; speed
    // is always the rider's decision in ordinary autopilot.
    const bend=Math.max(Math.abs(this.bendAt(this.progress)),Math.abs(this.bendAt(this.progress+4)));
    // Give fast riders earlier warning of the same lane target, rather than
    // waiting until the remaining distance is shorter than the turning arc.
    // Walking-speed and ordinary tour-speed preview are unchanged.
    const v=Math.abs(speed),fastPreview=Math.max(0,v-6)*.45;
    const straight=clamp(2.6+v*.43+fastPreview,3.2,14),turn=clamp(2.1+v*.30+fastPreview,2.4,12);
    const w=clamp(bend*9,0,1),ahead=straight+(turn-straight)*w;
    const s=Math.min(end,this.progress+ahead),target=this.targetAt(s,lookup);
    // Average very nearby targets to soften lane-normal changes at segment
    // joins. Bound the adjustment so the lane line remains the dominant target.
    if(lookup&&s>1.2&&s<end-1.2){
      const a=this.targetAt(s-1.2,lookup),b=this.targetAt(s+1.2,lookup),dx=(a.x+b.x-2*target.x)*.22,dz=(a.z+b.z-2*target.z)*.22;
      const f=Math.min(1,.32/(Math.hypot(dx,dz)||1));target.x+=dx*f;target.z+=dz*f;
    }
    const rx=position.x+Math.sin(heading)*BIKE_REAR_OFFSET,rz=position.z+Math.cos(heading)*BIKE_REAR_OFFSET;
    const dx=target.x-rx,dz=target.z-rz,error=Math.atan2(-dx,-dz)-heading,sin=Math.sin(error);
    const curvature=2*sin/Math.max(.5,Math.hypot(dx,dz)),max=steeringAngle(1,speed);
    this.steering=Math.cos(error)<0?Math.sign(sin):clamp(Math.atan(BIKE_WHEELBASE*curvature)/max,-1,1);
  }

  noteMovement(blocked,dt){
    if(!this.enabled)return;
    this.blockedFor=blocked?this.blockedFor+dt:0;
    if(this.blockedFor>=3)this.stop('Path blocked · steer manually');
  }
}
