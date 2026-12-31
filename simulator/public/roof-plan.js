import {SkeletonBuilder} from './vendor/straight-skeleton.js';

// Worker-side roof plans use metres of wavefront travel, not absolute
// elevation. The same plan can be reused after a terrain/height correction.
const plans=new WeakMap();
const signed=ring=>ring.reduce((sum,p,i)=>{
  const q=ring[(i+1)%ring.length];return sum+p[0]*q[1]-p[1]*q[0];
},0)*.5;
function clean(ring,outer,ox,oz){
  const points=[];
  for(const [x,z] of ring){
    const a=points.at(-1);
    if(!a||Math.hypot(x-ox-a[0],z-oz-a[1])>.015)points.push([x-ox,z-oz]);
  }
  for(let i=points.length-1;i>=0&&points.length>=3;i--){
    const a=points[(i+points.length-1)%points.length],b=points[i],c=points[(i+1)%points.length];
    const d=Math.hypot(c[0]-a[0],c[1]-a[1]);
    if(d<.01)return [];
    if(Math.abs((b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]))<.002*d)points.splice(i,1);
  }
  if((signed(points)>0)!==outer)points.reverse();
  return points;
}
export function roofPlan(h){
  const shape=h.roofShape??h.design?.roofShape;
  if(!['hipped','mansard','pyramidal','gabled'].includes(shape))return;
  if(shape==='gabled'&&!h.holes?.length&&(h.p.length<=4||h.roofDirection!=null||h.roofOrientation==='across'))return;
  if(shape==='pyramidal'&&!h.holes?.length)return;
  if(plans.has(h.p))return plans.get(h.p);
  plans.set(h.p,null);
  const rings=[h.p,...(h.holes??[])];
  if(rings.reduce((n,r)=>n+r.length,0)>96||rings.length>9)return;
  try{
    const [ox,oz]=h.p[0];
    const polygon=rings.map((r,i)=>clean(r,i===0,ox,oz));
    if(polygon.some(r=>r.length<3))return;
    const target=polygon.reduce((sum,r)=>sum+signed(r),0);
    if(!(target>1))return;
    const skeleton=SkeletonBuilder.BuildFromGeoJSON([polygon]);
    const faces=[];
    let run=0,total=0;
    for(const edge of skeleton.Edges){
      const face=Array.from(edge.Polygon,p=>{
        const d=skeleton.Distances.get(p);
        run=Math.max(run,d);
        return [p.X+ox,p.Y+oz,d];
      });
      if(face.some(p=>!p.every(Number.isFinite)||p[2]<-1e-6))return;
      const area=Math.abs(signed(face));
      if(face.length<3||area<1e-7)continue;
      total+=area;faces.push(face);
    }
    // Invalid/self-intersecting source rings must never leave a hole in a roof.
    if(!(run>.02)||Math.abs(total-target)>Math.max(.02,target*.0001))return;
    const result={faces,run};
    plans.set(h.p,result);
    return result;
  }catch{return;}
}
export function prepareRoof(h){
  const plan=roofPlan(h);
  return plan?{...h,roofPlan:plan}:h;
}
