import {SpatialIndex} from './osm-index.js';
import {inside,metres,roadTagFor} from './osm-detail.js?v=building-gen1';

const node=p=>Math.round(p[0]*100)+'/'+Math.round(p[1]*100);
const key=w=>w.id+':'+node(w.a)+'>'+node(w.b);
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const contains=(p,h)=>inside(p,h.p)&&!h.holes?.some(r=>inside(p,r));
const garage=t=>t.amenity==='parking_entrance'||t.entrance==='garage'||t.parking==='underground';
function mouth(h,from,to,width){
 const dx=to[0]-from[0],dz=to[1]-from[1],len=Math.hypot(dx,dz);
 if(len<.05)return;
 let best;
 for(let i=0;i<h.p.length;i++){
  const a=h.p[i],b=h.p[(i+1)%h.p.length],x=b[0]-a[0],z=b[1]-a[1],span=Math.hypot(x,z);
  const det=dx*z-dz*x;
  if(span<3.1||Math.abs(det)<.47*len*span)continue;
  const u=a[0]-from[0],v=a[1]-from[1],t=(u*z-v*x)/det,s=(u*dz-v*dx)/det;
  if(t<0||t>1+1.15/len||s<0||s>1||best&&best.t<t)continue;
  const q=[from[0]+t*dx,from[1]+t*dz];
  if(!contains([q[0]+dx*.36/len,q[1]+dz*.36/len],h))continue;
  const size=Math.min(span-.34,Math.max(2.85,Math.min(6.6,width+.45)));
  const at=Math.max(size/2+.16,Math.min(span-size/2-.16,s*span));
  if(Math.abs(at-s*span)>.8)continue;
  best={edge:i,x:at,width:size,q,t};
 }
 return best;
}

// Follow a service dead end back to the first exterior wall. Never treat a
// through way, a building passage, a bridge or a courtyard as a garage.
export function planParking(houses,neighbours,ways,detail,features){
 const links=new Map(),lots=new SpatialIndex(36),markers=new SpatialIndex(20);
 const edits=new Map(),openings=new Map();
 for(const h of [...houses,...neighbours]){
  if(h.base>0||h.h<2.55||['roof','shed','greenhouse','carport'].includes(h.kind))continue;
  lots.add(h,h.bounds);
 }
 for(const f of features)if(f.node&&garage(f.t)){
  const [x,z]=f.p[0];markers.add(f.p[0],[x,z,x,z]);
 }
 for(const w of ways){
  if(w.rail||w.c==='path'||w.bridge)continue;
  for(const p of [w.a,w.b]){
   const k=node(p);
   if(!links.has(k))links.set(k,[]);
   links.get(k).push(w);
  }
 }
 for(const [endpoint,group] of links){
  if(group.length!==1)continue;
  const first=group[0];
  if(!['service','minor','living_street'].includes(first.c))continue;
  for(const end of [first.a,first.b]){
   if(node(end)!==endpoint||edits.has(key(first)))continue;
   const near=lots.around(end,1.15);
   if(!near.length)continue;
   const tags={...first.tags,...roadTagFor(detail,first)};
   const marked=markers.around(end,3).some(q=>dist(q,end)<3)||garage(tags);
   const driveway=marked||['driveway','parking_aisle','garage'].includes(tags.service);
   if(first.c!=='service'&&!driveway||tags.tunnel==='building_passage'||tags.bridge&&tags.bridge!=='no'||tags.service==='alley')continue;
   for(const h of near){
    if(h.holes?.some(r=>inside(end,r)))continue;
    let w=first,p=end,travel=0;
    const tail=[];
    while(w&&travel<55&&tail.length<16){
     const reverse=node(w.a)===node(p),from=reverse?w.b:w.a;
     if(!contains(from,h)){
      const hit=mouth(h,from,p,metres(tags.width)??3.2);
      if(!hit||travel+dist(hit.q,p)>45&&!marked)break;
      if(hit.t>1&&dist(hit.q,p)>.25&&!driveway)break;
      if(hit.t<1&&!contains(p,h)&&dist(hit.q,p)>.25)break;
      if(dist(from,hit.q)<.05)break;
      const list=openings.get(h)??[];
      if(!list.some(o=>o.edge===hit.edge&&Math.abs(o.x-hit.x)<(o.width+hit.width)/2+.24)){
       list.push({edge:hit.edge,x:hit.x,width:hit.width});
       openings.set(h,list);
      }
      for(const old of tail)edits.set(key(old),null);
      edits.set(key(w),{end:reverse?'a':'b',q:hit.q,width:hit.width-.3});
      break;
     }
     tail.push(w);travel+=dist(from,p);p=from;
     const link=links.get(node(p));
     if(link?.length!==2)break;
     const other=link.find(v=>v!==w);
     if(!other||other.id!==first.id||tail.includes(other))break;
     w=other;
    }
    if(edits.has(key(first)))break;
   }
  }
 }
 return {edits,houses:houses.map(h=>openings.has(h)?{...h,garages:openings.get(h)}:h)};
}
export function parkingRoads(ways,edits){
 if(!edits?.size)return ways;
 const out=[];
 for(const w of ways){
  if(w.c!=='service'&&w.c!=='minor'&&w.c!=='living_street'){out.push(w);continue;}
  const entry=edits.get(key(w));
  if(entry===undefined)out.push(w);
  else if(entry)out.push({...w,[entry.end]:entry.q,tunnel:false,layer:0,garageWidth:entry.width});
 }
 return out;
}
