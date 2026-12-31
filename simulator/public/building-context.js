import {midpoint} from './osm-detail.js?v=building-gen1';

const utility=new Set(['garage','garages','shed','carport','roof','greenhouse','barn','hut','cabin','kiosk','farm_auxiliary','toilets','toilet','utility','service','transformer_tower','substation','shelter','guardhouse','pumphouse']);
const area=p=>Math.abs(p.reduce((a,q,i)=>a+q[0]*p[(i+1)%p.length][1]-q[1]*p[(i+1)%p.length][0],0))/2;
export function smallBuilding(h){
 if(h.utility||utility.has(h.kind))return true;
 const [l,b,r,t]=h.bounds;
 const size=h.p?.length>=3?area(h.p)-(h.holes??[]).reduce((a,p)=>a+area(p),0):(r-l)*(t-b);
 return size<=28||(size<=45&&Math.min(r-l,t-b)<3.8);
}
const cell=75;
// Use measured buildings from both sides of a streaming seam. Samples are
// frozen before filling gaps, so estimates cannot propagate down a street.
export function localHeights(houses,raw,vector=[]){
 const bins=new Map(),ids=new Set(),seen=new Set(),key=(i,j)=>i+':'+j;
 function add(x,z,h,rank,kind){
  if(!(h>0)||utility.has(kind))return;
  const k=Math.round(x*2)+':'+Math.round(z*2);
  if(seen.has(k))return;
  seen.add(k);
  const bin=key(Math.floor(x/cell),Math.floor(z/cell));
  if(!bins.has(bin))bins.set(bin,[]);
  bins.get(bin).push({x,z,h,rank});
 }
 for(const h of raw){
  if(h.part||h.base||smallBuilding(h))continue;
  if(h.osmId!=null)ids.add(h.osmId);
  add(...midpoint(h.bounds),h.h,1,h.kind);
 }
 for(const [x,z,height,id,known,kind,small] of vector){
  if(small||ids.has(id)||ids.has(Math.floor(id/10)))continue;
  // Some providers use a uniform small placeholder for untagged footprints.
  if(known||height!==5&&height!==6)add(x,z,height,known?1:0,kind);
 }
 return houses.map(h=>{
  if(h.h>0||h.levels>0)return h;
  const fallback=h.renderHeight;
  const rendered=()=>fallback?{...h,h:fallback,renderOnly:true}:h;
  if(h.base)return rendered();
  if(smallBuilding(h))return {...h,h:Math.min(fallback||3.1,3.8),estimatedHeight:true,flat:h.roofShape?h.flat:true};
  if(h.osmId==null&&fallback&&fallback!==5&&fallback!==6)return rendered();
  const [x,z]=midpoint(h.bounds),i=Math.floor(x/cell),j=Math.floor(z/cell);
  const sum=[0,0,0,0],count=[0,0,0,0];
  for(let u=i-4;u<=i+4;u++)for(let v=j-4;v<=j+4;v++){
   const group=bins.get(key(u,v));
   if(!group)continue;
   for(const p of group){
    const d=(p.x-x)**2+(p.z-z)**2;
    if(d>300**2||d<.01)continue;
    const k=(p.rank?0:2)+(d>150**2?1:0);
    sum[k]+=p.h;count[k]++;
   }
  }
  const k=count.findIndex(n=>n>0);
  if(k<0)return rendered();
  const mean=sum[k]/count[k];
  return {...h,h:mean,estimatedHeight:true,flat:h.roofShape?h.flat:mean>16};
 });
}
