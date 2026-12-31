// Match overlapping, parallel bridge segments, without assuming that OSM
// uses the same node spacing or direction on the roadway and cycleway.
import {METRES_PER_WORLD_UNIT as M} from './units.js';
const cycle=row=>row.cycle||row.subclass==='cycleway'||row.roadClass==='path';
const plain=row=>row.bridge&&!row.tunnel&&!row.rail&&!row.survey&&row.shoulder?.length===2&&
  !['arch','truss','suspension','cable-stayed'].includes(row.attrs?.structure);
export function bridgeAssembly(rows){
  const roads=rows.filter(r=>plain(r)&&!cycle(r)),paths=rows.filter(r=>plain(r)&&cycle(r));
  const roadLinks=new Map(),pathLinks=new Map();
  for(const path of paths){
    const [p,q]=path.shoulder,px=q.x-p.x,pz=q.z-p.z,pl=Math.hypot(px,pz);
    if(pl<.01)continue;
    const candidates=[];
    for(const road of roads){
      if((Number(road.attrs?.layer)||1)!==(Number(path.attrs?.layer)||1))continue;
      const [a,b]=road.shoulder,dx=b.x-a.x,dz=b.z-a.z,rl=Math.hypot(dx,dz);
      if(rl<.01||Math.abs((px*dx+pz*dz)/(pl*rl))<.94)continue;
      const along=o=>((o.x-a.x)*dx+(o.z-a.z)*dz)/(rl*rl);
      const t0=along(p),t1=along(q),lo=Math.max(0,Math.min(t0,t1)),hi=Math.min(1,Math.max(t0,t1));
      if((hi-lo)*rl<.3)continue;
      const point=(t)=>{
        const u=(t-t0)/(t1-t0),x=p.x+px*u-a.x-dx*t,z=p.z+pz*u-a.z-dz*t;
        return {u,side:(-dz*x+dx*z)/rl,dh:p.h+(q.h-p.h)*u-a.h-(b.h-a.h)*t};
      };
      const l=point(lo),h=point(hi),sum=(road[4]+path[4])*M/2;
      const gap=(Math.abs(l.side)+Math.abs(h.side))/2-sum;
      if(l.side*h.side<=0||Math.max(Math.abs(l.dh),Math.abs(h.dh))>1.0||
         Math.min(Math.abs(l.side),Math.abs(h.side))<sum-.15||
         Math.max(Math.abs(l.side),Math.abs(h.side))>sum+2.5)continue;
      candidates.push({road,path,lo,hi,p0:l.u,p1:h.u,gap,offset:(l.side+h.side)/2});
    }
    // Prefer the closest candidate if road lanes overlap in the source.
    candidates.sort((a,b)=>Math.abs(a.gap)-Math.abs(b.gap));
    const accepted=[];
    for(const c of candidates){
      let low=Math.min(c.p0,c.p1),high=Math.max(c.p0,c.p1);
      for(const old of accepted){
        const a=Math.min(old.p0,old.p1),b=Math.max(old.p0,old.p1);
        if(a<=low&&b>low)low=b;else if(a<high&&b>=high)high=a;
        else if(a>low&&b<high){if(a-low>high-b)high=a;else low=b;}
      }
      if((high-low)*pl<.25)continue;
      const r=p=>c.lo+(c.hi-c.lo)*(p-c.p0)/(c.p1-c.p0);
      const p0=c.p0<c.p1?low:high,p1=c.p0<c.p1?high:low;
      const link={...c,lo:r(p0),hi:r(p1),p0,p1};accepted.push(link);
      const list=roadLinks.get(c.road)??[];list.push(link);roadLinks.set(c.road,list);
    }
    if(accepted.length)pathLinks.set(path,accepted);
  }
  return {roadLinks,pathLinks};
}

// A duplicate or overlapping same-grade deck must not put its railing in
// another deck's riding area. Different elevations remain independent.
export function bridgeRailSpans(row,rows,a,b){
  const candidates=rows.filter(other=>other!==row&&other.bridge&&!other.tunnel&&other.shoulder?.length===2);
  const at=t=>a.map((v,k)=>v+(b[k]-v)*t);
  const safe=p=>!candidates.some(other=>{
    const [u,v]=other.shoulder,dx=v.x-u.x,dz=v.z-u.z,l=dx*dx+dz*dz;
    if(l<1e-6)return false;
    const t=((p[0]-u.x)*dx+(p[1]-u.z)*dz)/l;
    if(t<0||t>1||Math.abs(p[2]-(u.h+(v.h-u.h)*t))>1.3)return false;
    return Math.hypot(p[0]-u.x-t*dx,p[1]-u.z-t*dz)<other[4]*M*.5-.12;
  });
  if(!candidates.length)return [[a,b]];
  const n=Math.max(1,Math.ceil(Math.hypot(a[0]-b[0],a[1]-b[1])/.7)),spans=[];
  let start=null;
  for(let i=0;i<n;i++){
    const l=at(i/n),r=at((i+1)/n),ok=safe(l)&&safe(at((i+.5)/n))&&safe(r);
    if(ok){if(start===null)start=l;if(i===n-1)spans.push([start,r]);}
    else if(start!==null){spans.push([start,l]);start=null;}
  }
  return spans;
}
