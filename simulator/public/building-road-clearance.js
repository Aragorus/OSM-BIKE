import clip from './vendor/polygon-clipping.js';
import {SpatialIndex} from './osm-index.js';
import {boundsOf,roadAttributes,roadTagFor} from './osm-detail.js?v=building-gen1';

// The same map of default widths is used in the road generator and the
// footprint clearance pass. Only the rendered carriageway is protected.
export const earthRoadWidths=Object.freeze({motorway:12,trunk:9,primary:7,secondary:6.5,tertiary:6,minor:5,service:3,track:2.8,path:2,living_street:4});
const roadKey=w=>w.id+':'+w.a.map(x=>Math.round(x*100)).join('/')+'>'+w.b.map(x=>Math.round(x*100)).join('/');
const area=r=>Math.abs(r.reduce((n,p,i)=>n+p[0]*r[(i+1)%r.length][1]-p[1]*r[(i+1)%r.length][0],0))/2;
const net=([outer,...holes])=>area(outer)-holes.reduce((n,r)=>n+area(r),0);
const open=r=>r.slice(0,-1);
const ordinary=new Set(['motorway','trunk','primary','secondary','tertiary','minor','residential','unclassified','living_street','service','track','path']);
function footprint(a,b,r){
 const dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);
 if(len<.02)return;
 const x=dx/len,z=dz/len,nx=-z*r,nz=x*r;
 // Bevelled endpoints cover bends with no expensive circular buffers.
 return [[a[0]+nx,a[1]+nz],[a[0]-x*r,a[1]-z*r],[a[0]-nx,a[1]-nz],[b[0]-nx,b[1]-nz],[b[0]+x*r,b[1]+z*r],[b[0]+nx,b[1]+nz]];
}
function garageOnRing(garage,p){
 if(!garage.q)return;
 for(let edge=0;edge<p.length;edge++){
  const a=p[edge],b=p[(edge+1)%p.length],dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);
  if(len<garage.width+.2)continue;
  const x=((garage.q[0]-a[0])*dx+(garage.q[1]-a[1])*dz)/len;
  const lateral=Math.abs((garage.q[0]-a[0])*dz-(garage.q[1]-a[1])*dx)/len;
  if(lateral<.05&&x>=garage.width/2+.1&&x<=len-garage.width/2-.1)return {...garage,edge,x};
 }
}
export function clearBuildingRoads(houses,ways,detail,parkingEdits,widths=earthRoadWidths){
 const index=new SpatialIndex(48);
 for(const w of ways){
  if(w.rail||!ordinary.has(w.c)||parkingEdits?.has(roadKey(w)))continue;
  const tags={...w.tags,...roadTagFor(detail,w)},attrs=roadAttributes(tags,w);
  if(attrs.tunnel||attrs.bridge||attrs.layer||tags.tunnel==='building_passage'||tags.covered==='yes'||tags.location==='underground'||tags.location==='indoor'||tags.indoor==='yes')continue;
  // Footpaths may intentionally lead inside or through covered buildings.
  // Protect explicitly mapped cycling paths, not every pedestrian line.
  if(w.c==='path'&&!['cycleway','pedestrian'].includes(w.subclass)&&tags.highway!=='cycleway')continue;
  const width=attrs.width??widths[w.c];
  if(!(width>0))continue;
  const p=footprint(w.a,w.b,width*.5+.16);if(!p)continue;
  index.add([p],boundsOf(p));
 }
 return houses.flatMap(h=>{
  if((h.base??0)>=3.2)return [h]; // surveyed upper parts can span a road
  const road=index.query(...(h.bounds??boundsOf(h.p)));if(!road.length)return [h];
  const original=[h.p,...(h.holes??[])],size=net(original);
  try{
   const parts=clip.difference(original,...road),remaining=parts.reduce((n,p)=>n+net(p),0);
   if(size-remaining<.025)return [h];
   return parts.filter(poly=>{
    const [l,b,r,t]=boundsOf(poly[0]);return net(poly)>=2&&Math.min(r-l,t-b)>=.65;
   }).map(poly=>{
    const p=open(poly[0]),holes=poly.slice(1).map(open),garages=h.garages?.map(g=>garageOnRing(g,p)).filter(Boolean);
    return {...h,p,holes,bounds:boundsOf(p),garages,roadClipped:true,roofPlan:undefined};
   });
  }catch{return [h];} // preserve valid source rather than lose the town
 });
}
