import {METRES_PER_WORLD_UNIT as M} from './units.js?v=0.1.0-alpha.3-outland';
import {continents} from './continents.js?v=0.1.0-alpha.3-outland';
export const MAX_SEGMENT_SAMPLES=21603,MAX_SEGMENT_SECONDS=21600;
const horizontal=(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2])*M;
export function prepareSegment(segment){
  const cumulative=[0];for(let i=1;i<segment.points.length;i++)cumulative.push(cumulative.at(-1)+horizontal(segment.points[i-1],segment.points[i]));
  const p=segment.points,first=p.findIndex((v,i)=>cumulative[i]>=8),last=cumulative.findLastIndex(d=>cumulative.at(-1)-d>=8);
  const tangent=(a,b)=>{const dx=b[0]-a[0],dz=b[2]-a[2],n=Math.hypot(dx,dz);return[dx/n,dz/n];};
  return{...segment,cumulative,startDirection:tangent(p[0],p[Math.max(1,first)]),finishDirection:tangent(p[Math.min(p.length-2,Math.max(0,last))],p.at(-1))};
}
export function gateCrossing(a,b,point,direction,width=24){
  const along=r=>(r[1]-point[0])*direction[0]+(r[3]-point[2])*direction[1],da=along(a),db=along(b);
  if(da>1e-6||db<=da||db<0)return null;const t=-da/(db-da),x=a[1]+(b[1]-a[1])*t-point[0],z=a[3]+(b[3]-a[3])*t-point[2],y=a[2]+(b[2]-a[2])*t;
  return Math.abs(x*direction[1]-z*direction[0])*M<=width/2&&Math.abs(y-point[1])*M<=8?t:null;
}
function projection(segment,row,progress){
  let best=null;const {points,cumulative}=segment;
  for(let i=1;i<points.length;i++){
    if(cumulative[i]<progress-60||cumulative[i-1]>progress+220)continue;
    const a=points[i-1],b=points[i],dx=b[0]-a[0],dz=b[2]-a[2],t=Math.max(0,Math.min(1,((row[1]-a[0])*dx+(row[3]-a[2])*dz)/(dx*dx+dz*dz||1))),distance=Math.hypot(row[1]-a[0]-dx*t,row[3]-a[2]-dz*t)*M;
    if(!best||distance<best.distance)best={distance,progress:cumulative[i-1]+t*(cumulative[i]-cumulative[i-1])};
  }return best;
}
export function validSegmentSample(p){return Array.isArray(p)&&p.length===7&&p.slice(0,4).every(Number.isFinite)&&p[0]>=0&&p[0]<=MAX_SEGMENT_SECONDS+10&&Math.abs(p[1])<=18000&&p[2]>=-5000&&p[2]<=10000&&Math.abs(p[3])<=18000&&(p[4]===null||Number.isFinite(p[4])&&p[4]>=0&&p[4]<=3000)&&(p[5]===null||Number.isFinite(p[5])&&p[5]>=20&&p[5]<=250)&&continents.has(p[6]);}
export class SegmentReplay{
  constructor(segment){this.segment=segment.cumulative?segment:prepareSegment(segment);this.previous=null;this.samples=[];this.progress=0;this.work=0;this.powerSeconds=0;this.heartWork=0;this.heartSeconds=0;}
  push(row){
    if(this.result||this.invalid)return;const a=this.previous;this.previous=row;
    if(!validSegmentSample(row)){this.invalid=true;return;}if(!a)return;
    const dt=row[0]-a[0],travel=Math.hypot(row[1]-a[1],row[2]-a[2],row[3]-a[3])*M;
    if(dt<=0||dt>5||travel/dt>45){this.invalid=true;return;}
    const s=this.segment;let from=0;
    if(this.started===undefined){const cross=gateCrossing(a,row,s.points[0],s.startDirection,s.gateWidth);if(cross===null)return;this.started=a[0]+dt*cross;from=cross;this.samples=[a];}
    const nearest=projection(s,row,this.progress);
    if(!nearest||nearest.distance>s.corridor||nearest.progress-this.progress>Math.max(55,travel*3+15)||this.samples.length>=MAX_SEGMENT_SAMPLES){this.invalid=true;return;}
    this.progress=Math.max(this.progress,nearest.progress);this.samples.push(row);
    const lap=s.trial?.lap;
    const finish=lap
      ?this.samples.length>2&&this.progress>=s.distance-Math.min(12,s.distance*.06)
        ?gateCrossing(a,row,s.points[0],s.startDirection,Math.min(s.gateWidth,6)):null
      :gateCrossing(a,row,s.points.at(-1),s.finishDirection,s.gateWidth);
    const to=finish===null?1:finish,seconds=Math.max(0,dt*(to-from));
    if(a[4]!==null){this.work+=a[4]*seconds;this.powerSeconds+=seconds;}if(a[5]!==null){this.heartWork+=a[5]*seconds;this.heartSeconds+=seconds;}
    if(row[0]-this.started>MAX_SEGMENT_SECONDS){this.invalid=true;return;}
    if(finish!==null&&this.progress>=s.distance-35){const ended=a[0]+dt*finish,duration=ended-this.started;if(duration<=0){this.invalid=true;return;}this.result={segmentId:s.id,name:s.name,duration,distance:s.distance,speed:s.distance/duration*3.6,averageGradient:s.averageGradient,averagePower:this.powerSeconds?this.work/this.powerSeconds:null,averageHeartRate:this.heartSeconds?this.heartWork/this.heartSeconds:null,practice:false};}
  }
}
export function analyzeSegment(segment,samples){
  if(!Array.isArray(samples)||samples.length<2||samples.length>MAX_SEGMENT_SAMPLES)throw Error('Invalid segment recording');const replay=new SegmentReplay(segment);
  for(const p of samples){replay.push(p);if(replay.invalid)throw Error('Segment recording leaves the course or contains a gap');}
  if(!replay.result)throw Error('Cross both segment signs in order and follow the road');return replay.result;
}
