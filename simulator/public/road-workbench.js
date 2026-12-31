import {METRES_PER_WORLD_UNIT as M} from './units.js?v=0.1.0-alpha.3-outland';
import {smoothRoadPath} from './route-path.js?v=0.1.0-alpha.3-outland';

const length=(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2])*M;
const mix=(a,b,t)=>a.map((value,i)=>value+(b[i]-value)*t);
export function projectRoad(points,x,z){
  let best=null,along=0;
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i],dx=b[0]-a[0],dz=b[2]-a[2];
    const t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[2])*dz)/(dx*dx+dz*dz||1)));
    const point=mix(a,b,t),gap=Math.hypot(x-point[0],z-point[2]);
    if(!best||gap<best.gap)best={index:i,t,point,gap,along:along+length(a,b)*t};
    along+=length(a,b);
  }
  return best;
}

export function resampleRoad(points,spacing=2){
  const clean=[];
  for(const p of points)if(!clean.length||p.some((value,i)=>Math.abs(value-clean.at(-1)[i])>1e-8))clean.push(p);
  const out=[clean[0]];
  for(let i=1;i<clean.length;i++){
    const a=clean[i-1],b=clean[i],steps=Math.max(1,Math.ceil(length(a,b)/spacing));
    for(let j=1;j<=steps;j++)out.push(j===steps?b:mix(a,b,j/steps));
  }
  return out;
}

export function editRoadSpan(points,marks,kind){
  const [a,b]=[...marks].sort((a,b)=>a.along-b.along);
  if(b.along-a.along<.2)throw Error('Place the two markers farther apart.');
  if(kind==='trim')return resampleRoad([a.point,...points.slice(a.index,b.index),b.point]);
  return resampleRoad([...points.slice(0,a.index),a.point,b.point,...points.slice(b.index)]);
}

export function simplifyRoad(points,tolerance){
  const keep=new Set([0,points.length-1]),pending=[[0,points.length-1]];
  while(pending.length){
    const [start,end]=pending.pop(),a=points[start],b=points[end];
    const delta=b.map((value,i)=>value-a[i]),span=delta.reduce((n,value)=>n+value*value,0);
    let best=-1,max=tolerance;
    for(let i=start+1;i<end;i++){
      const p=points[i];
      const t=Math.max(0,Math.min(1,p.reduce((n,value,k)=>n+(value-a[k])*delta[k],0)/(span||1)));
      const distance=Math.hypot(...p.map((value,k)=>value-a[k]-delta[k]*t))*M;
      if(distance>max){best=i;max=distance;}
    }
    if(best>=0){keep.add(best);pending.push([start,best],[best,end]);}
  }
  return resampleRoad(points.filter((_,i)=>keep.has(i)),2.8);
}

export function smoothManagedRoad(points,tolerance){
  return resampleRoad(smoothRoadPath(resampleRoad(points),{maxOffset:tolerance}));
}

// Convert each pair of control points to a cubic Bézier span. Tangents are
// limited by the shorter neighbouring span so tight bends do not overshoot far.
export function drawManagedRoad(controls){
  if(controls.length<2)return [];
  const tangent=(a,b,c,span)=>{
    const vector=[c[0]-a[0],0,c[2]-a[2]],size=Math.hypot(vector[0],vector[2]);
    const handle=Math.min(length(a,b)||span,length(b,c)||span,span)/M/3;
    return size?vector.map(value=>value/size*handle):[0,0,0];
  };
  const points=[controls[0]];
  for(let i=1;i<controls.length;i++){
    const a=controls[i-1],b=controls[i],span=length(a,b);
    if(span<.05){points.push(b);continue;}
    const start=tangent(controls[i-2]??a,a,b,span),end=tangent(a,b,controls[i+1]??b,span);
    const rise=(b[1]-a[1])/3,steps=Math.max(2,Math.ceil(span/1.5));
    const p=[a[0]+start[0],a[1]+rise,a[2]+start[2]],q=[b[0]-end[0],b[1]-rise,b[2]-end[2]];
    for(let j=1;j<=steps;j++){
      const t=j/steps,u=1-t;
      points.push(j===steps?b:a.map((v,k)=>u*u*u*v+3*u*u*t*p[k]+3*u*t*t*q[k]+t*t*t*b[k]));
    }
  }
  return resampleRoad(points);
}

export function splitManagedRoad(points,mark){
  const parts=[resampleRoad([...points.slice(0,mark.index),mark.point]),resampleRoad([mark.point,...points.slice(mark.index)])];
  if(parts.some(part=>inspectRoad(part).distance<.2))throw Error('Choose a cut inside the road, clear of the endpoints.');
  return parts;
}
export function mergeManagedRoads(first,second){
  let best=null;
  for(const a of [first,[...first].reverse()])for(const b of [second,[...second].reverse()]){
    const gap=length(a.at(-1),b[0]),rise=Math.abs(a.at(-1)[1]-b[0][1])*M;
    if(gap<=12&&rise<=Math.max(1,gap*.25)&&(!best||gap<best.gap))best={a,b,gap};
  }
  if(!best)throw Error('Choose two roads with endpoints within 12 m and at a similar elevation.');
  return resampleRoad([...best.a,...best.b]);
}

export function inspectRoad(points,{maxSpacing=3}={}){
  let distance=0,gain=0,maxGrade=0;
  const issues=[];
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i],run=length(a,b),rise=(b[1]-a[1])*M;
    distance+=run;gain+=Math.max(0,rise);
    if(run<.01&&Math.abs(rise)<.01)continue;
    const grade=Math.abs(rise)/(run||.001);
    maxGrade=Math.max(maxGrade,grade);
    if(run>maxSpacing||grade>.25)issues.push({index:i,kind:run>maxSpacing?'Sample gap':'Steep grade'});
  }
  return {distance,gain,maxGrade,issues};
}
