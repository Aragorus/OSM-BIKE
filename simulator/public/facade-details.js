import {SpatialIndex} from './osm-index.js';
import {METRES_PER_WORLD_UNIT as M} from './units.js';
import {buildingSeed} from './building-generator.js?v=shore-path1';
const mediterranean=new Set(['italian','mediterranean','mallorcan','iberian','aegean']);
const green=new Set(['italian','mediterranean','mallorcan','iberian','aegean','alpine','danish','nordic','british','lowlands','central','french','american','temperate','tropical']);
const residences=new Set(['house','farmhouse','block']);
export function detailRandom(seed,salt){
 let n=Math.imul(seed^salt,0x9e3779b1);n=Math.imul(n^(n>>>16),0x85ebca6b);n=Math.imul(n^(n>>>13),0xc2b2ae35);return ((n^(n>>>16))>>>0)/4294967296;
}
export function facadeDetailPlan(h,groups){
 const design=h.design,seed=buildingSeed(h),family=design?.family,med=mediterranean.has(family);
 const ok=groups&&residences.has(design?.archetype)&&!h.part&&!h.base&&!h.roadClipped&&!design.religious&&green.has(family);
 return {seed,groups:ok?groups:null,laundry:ok&&detailRandom(seed,411)<(med?.42:.11),ivy:ok&&detailRandom(seed,522)<(med?.28:.19),flowers:ok&&detailRandom(seed,622)<(med?.36:family==='alpine'?.45:.22),med};
}
export function facadeDetailEntry(plan,kind,byId,salt){
 const ids=plan.groups?.[kind]??[];
 if(!ids.length)return null;
 return byId.get(ids[Math.floor(detailRandom(plan.seed,salt)*ids.length)])??null;
}
export function intersectsFacade(d,y,w,h,rects,padding=.12){
 return rects.some(r=>Math.abs(d-r.d)<(w+r.w)/2+padding&&y<r.y+r.h+padding&&y+h>r.y-padding);
}
// Wall-mounted laundry fits the physical gap between upper-storey windows.
export function laundrySlot(windows,entry,len,clear){
 const ordered=[...windows].filter(w=>w.level>0).sort((a,b)=>a.level-b.level||a.d-b.d);
 for(let i=1;i<ordered.length;i++){
  const a=ordered[i-1],b=ordered[i];if(a.level!==b.level)continue;
  const l=a.d+a.w/2+.11,r=b.d-b.w/2-.11,w=Math.min(3.2,r-l);
  const h=w*entry.runtimeSize[1]/entry.runtimeSize[0],d=(l+r)/2,y=a.y+(a.h-h)*.58;
  if(w<.85||h<.24||h>1.3||d-w/2<.15||d+w/2>len-.15||!clear(d,y,w,h,.14))continue;
  return {d,y,w,h};
 }
 return null;
}
export function ivySlot(len,floor,eave,entry,clear,seed,groundAt=()=>floor){
 const aspect=entry.runtimeSize[0]/entry.runtimeSize[1];
 for(const fraction of detailRandom(seed,918)<.5?[.02,.98,.13,.87,.5,.28,.72]:[.98,.02,.87,.13,.5,.72,.28]){
  for(const height of [4.1,3.05,2.4,1.8]){
   const w=Math.min(1.25,height*aspect*.72),h=height;
   const d=Math.min(len-w/2-.12,Math.max(w/2+.12,fraction*len));
   const y=groundAt(d)+.01;
   if(w<.65||h>eave-y-.28||len<w+.24||!clear(d,y,w,h,.11))continue;
   return {d,y,w,h};
  }
 }
 return null;
}

// Sparse street-spanning lines on narrow local streets. Intersect the actual
// visible building walls on either side of the solved carriageway. All
// buildings, not just residences, occlude the ray.
export function streetLaundryLines(prepared,grid,height,limit=5){
 if(!grid.laundryRoads?.length||!limit)return [];
 const walls=new SpatialIndex(24),eligible=h=>residences.has(h.design?.archetype)&&!h.part&&!h.base&&!h.roadClipped&&green.has(h.design.family);
 for(const row of prepared){
   const {h}=row;
   for(let i=0;i<h.p.length;i++){
     const a=h.p[i],b=h.p[(i+1)%h.p.length],len=Math.hypot(b[0]-a[0],b[1]-a[1]);if(len<.1)continue;
     walls.add({row,a,b,len,eligible:eligible(h)},[Math.min(a[0],b[0]),Math.min(a[1],b[1]),Math.max(a[0],b[0]),Math.max(a[1],b[1])]);
   }
 }
 const result=[],used=new Set();
 const cast=(p,d,near)=>{
   let best=null,dist=9;
   for(const w of near){
     const x=w.a[0]-p[0],z=w.a[1]-p[1],u=w.b[0]-w.a[0],v=w.b[1]-w.a[1],den=d[0]*v-d[1]*u;
     if(Math.abs(den)<1e-6)continue;
     const t=(x*v-z*u)/den,q=(x*d[1]-z*d[0])/den;
     if(t<=0||t>=dist||q<0||q>1)continue;
     dist=t;best={...w,dist,p:[p[0]+d[0]*t,p[1]+d[1]*t],q};
   }
   return best;
 };
 for(const road of grid.laundryRoads){
   if(result.length>=limit)break;
   const width=road[4]*M;
   if(road.bridge||road.tunnel||road.rail||width>6.1||!['minor','residential','living_street','service','unclassified','path','footway','pedestrian'].includes(road.roadClass))continue;
   const a=[(grid.east-road[0])*M,(grid.north-road[1])*M],b=[(grid.east-road[2])*M,(grid.north-road[3])*M],dx=b[0]-a[0],dz=b[1]-a[1],length=Math.hypot(dx,dz);
   if(length<2)continue;
   const n=[-dz/length,dx/length],count=Math.max(1,Math.ceil(length/12));
   for(let j=0;j<count&&result.length<limit;j++){
     const f=(j+.5)/count,p=[a[0]+f*dx,a[1]+f*dz],near=walls.around(p,9),l=cast(p,n,near),r=cast(p,[-n[0],-n[1]],near);
     if(!l?.eligible||!r?.eligible||l.row===r.row||l.q*l.len<.5||(1-l.q)*l.len<.5||r.q*r.len<.5||(1-r.q)*r.len<.5)continue;
     const span=l.dist+r.dist;if(span<3.2||span>11||l.dist<width*.5-.18||r.dist<width*.5-.18)continue;
     if(Math.abs(((l.b[0]-l.a[0])*dx+(l.b[1]-l.a[1])*dz)/(l.len*length))<.75||Math.abs(((r.b[0]-r.a[0])*dx+(r.b[1]-r.a[1])*dz)/(r.len*length))<.75)continue;
     const seeds=[buildingSeed(l.row.h),buildingSeed(r.row.h)].sort((a,b)=>a-b),key=seeds.join('/');
     if(used.has(key))continue;
     const seed=(seeds[0]^seeds[1])>>>0;
     const med=mediterranean.has(l.row.h.design.family)&&mediterranean.has(r.row.h.design.family);
     if(detailRandom(seed,921)>(med?.34:.08))continue;
     const top=Math.min(l.row.eave,r.row.eave)-.23,sag=.17+span*.024;
     let ground=-Infinity;
     for(let q=0;q<=8;q++)ground=Math.max(ground,height(l.p[0]+(r.p[0]-l.p[0])*q/8,l.p[1]+(r.p[1]-l.p[1])*q/8));
     const clearance=['path','footway','pedestrian'].includes(road.roadClass)?3.3:4.7;
     const drop=Math.min(.85,top-sag-ground-clearance);
     if(drop<.32||top<Math.max(l.row.floor,r.row.floor)+2.6)continue;
     used.add(key);result.push({a:l.p,b:r.p,span,top,sag,drop,seed,clearance});
   }
 }
 return result;
}

// A real closed planter, four side walls and a bottom, soil inset below a
// four-sided lip. All faces are ordinary low-poly building geometry.
export function planterBox(batch,point,l,r,y){
 const back=.06,front=.33,thickness=.027,top=y+.20,soilY=top-.035,colour='#91604a',rim='#a7765d';
 const face=(a,b,c,d,col=colour)=>batch.quad(point(...a),point(...b),point(...c),point(...d),col);
 face([l,y,back],[r,y,back],[r,y,front],[l,y,front]);
 face([l,y,front],[r,y,front],[r,top,front],[l,top,front]);
 face([r,y,front],[r,y,back],[r,top,back],[r,top,front]);
 face([l,y,back],[l,y,front],[l,top,front],[l,top,back]);
 face([r,y,back],[l,y,back],[l,top,back],[r,top,back]);
 const horizontal=(a,b,c,d,h,col)=>face([a,h,c],[b,h,c],[b,h,d],[a,h,d],col);
 horizontal(l,r,back,back+thickness,top,rim);
 horizontal(l,r,front-thickness,front,top,rim);
 horizontal(l,l+thickness,back+thickness,front-thickness,top,rim);
 horizontal(r-thickness,r,back+thickness,front-thickness,top,rim);
 horizontal(l+thickness,r-thickness,back+thickness,front-thickness,soilY,'#4e4031');
 return {soilY,centreDepth:(back+front)*.5};
}
