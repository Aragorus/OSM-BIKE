import {SpatialIndex,segmentBounds} from './osm-index.js';

const styles={
 cafe:'cafe',coffee:'cafe',ice_cream:'cafe',tea:'cafe',confectionery:'bakery',bakery:'bakery',pastry:'bakery',
 restaurant:'dining',fast_food:'dining',food_court:'dining',pub:'pub',bar:'pub',biergarten:'pub',
 pharmacy:'pharmacy',chemist:'pharmacy',bicycle:'bike',bicycle_rental:'bike',
 florist:'florist',garden_centre:'florist',supermarket:'market',convenience:'market',greengrocer:'market',
 deli:'market',butcher:'market',beverages:'market',wine:'pub',hairdresser:'salon',beauty:'salon',barber:'salon',
 books:'books',stationery:'books',clothes:'fashion',shoes:'fashion',boutique:'fashion',fashion:'fashion',
 hotel:'hotel',hostel:'hotel',guest_house:'hotel',bank:'bank',optician:'optics'
};
// Only tags compatible with a street-facing seating area. Unknown, separate,
 // garden, courtyard, roof, balcony etc. require their own mapped geometry.
const frontageSeating=new Set(['yes','sidewalk','pedestrian_zone','street','parklet']);
const outdoorAtFront=value=>frontageSeating.has(String(value??'').trim().toLowerCase());
export function business(t){
 const name=String(t.name||t['name:en']||t.brand||'').replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim();
 const levels=String(t.level??'').split(';').map(v=>v.trim());
 const streetBasement=levels.includes('-1')&&outdoorAtFront(t.outdoor_seating);
 if(!name||name==='yes'||t.disused==='yes'||t.location==='underground'||Number(t.layer)<0||
    (t.level!=null&&!levels.some(v=>/^(0|g|ground)$/i.test(v))&&!streetBasement)||Number(t.min_height)>0)return;
 const type=t.shop||t.amenity||t.tourism||t.subclass||t.class;
 if(!type||/^(no|vacant|closed|disused|construction|abandoned|mall|kiosk|fuel|parking)$/.test(type))return;
 const style=Object.hasOwn(styles,type)?styles[type]:t.shop||t.class==='shop'?'retail':null;
 if(style)return {name:Array.from(name).slice(0,100).join(''),style,type,number:t['addr:housenumber'],street:t['addr:street']??t['addr:place'],outdoor:t.outdoor_seating};
}
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
function project(p,a,b){
 const dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz)||.001;
 const d=Math.max(0,Math.min(len,((p[0]-a[0])*dx+(p[1]-a[1])*dz)/len));
 return {d,len,q:[a[0]+dx*d/len,a[1]+dz*d/len]};
}
function contains(p,ring){
 let hit=false;
 for(let i=0,j=ring.length-1;i<ring.length;j=i++){
  const [x,y]=ring[i],[u,v]=ring[j];
  if((y>p[1])!==(v>p[1])&&p[0]<(u-x)*(p[1]-y)/(v-y)+x)hit=!hit;
 }
 return hit;
}
const solid=(p,h)=>contains(p,h.p)&&!h.holes?.some(r=>contains(p,r));
const key=s=>s.name.normalize('NFKC').toLowerCase().replace(/[\s.'’\-]/g,'');
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const addr=(s,n)=>String(s??'').trim().toLowerCase()+'|'+String(n??'').trim().toLowerCase();
const sameAddress=(a,b)=>a.number&&b.number&&String(a.number).toLowerCase()===String(b.number).toLowerCase()&&(!a.street||!b.street||addr(a.street,a.number)===addr(b.street,b.number));
const residential=h=>['house','residential','apartments','terrace','detached','semidetached_house','dormitory','bungalow','farm'].includes(h.kind);
const eligible=h=>!(h.base>0)&&!['roof','shed','garage','garages','carport','barn','greenhouse','church','ruins','toilets','utility','service','substation'].includes(h.kind);
const tuple=h=>h.bounds.join('/');
const weight=p=>p.type==='supermarket'?3.6:p.type==='department_store'?3:p.type==='convenience'?1.5:['dining','pub','hotel','market'].includes(p.style)?1.35:1;
const maxWidth=p=>p.type==='supermarket'?32:p.type==='department_store'?24:weight(p)*8.5;
const roadWidth=w=>Math.min(36,Math.max(1,parseFloat(w.tags?.width??w.width)||({motorway:12,trunk:9,primary:7,secondary:6.5,tertiary:6,minor:5,service:3,path:2,living_street:4}[w.c]??4)));
function sections(len,reserved){
 let start=.16;const result=[];
 for(const [a,b] of reserved.map(o=>[Math.max(.16,o.x-o.width/2-.16),Math.min(len-.16,o.x+o.width/2+.16)]).sort((a,b)=>a[0]-b[0])){
  if(a>start)result.push([start,a]);start=Math.max(start,b);
 }
 if(start<len-.16)result.push([start,len-.16]);
 return result;
}
// Resolve addresses and businesses before partitioning the wall. The layout is
// independent of input order and uses the original metre-scale OSM coordinates.
export function planStorefronts(houses,pois,ways,entrances,neighbours=[],barriers=[]){
 if(!houses.length)return houses;
 const lots=new SpatialIndex(30),roads=new SpatialIndex(36),obstacles=new SpatialIndex(24),owned=new Set(houses),data=new Map();
 const shapes=new Set(houses.map(tuple));
 for(const h of houses.concat(neighbours.filter(h=>!shapes.has(tuple(h))))){
  if(h.base>0)continue;
  lots.add(h,h.bounds);
 }
 for(const w of ways)if(!w.bridge&&!w.tunnel&&w.c!=='rail'&&w.c!=='motorway')roads.add(w,segmentBounds(w.a,w.b));
 for(const [kind,x,z,u,v] of barriers)if(['wall','city_wall','retaining_wall','fence','hedge','chain','guard_rail','handrail'].includes(kind))obstacles.add([[x,z],[u,v]],segmentBounds([x,z],[u,v]));
 const clear=(p,h)=>!lots.around(p,0).some(o=>o!==h&&solid(p,o));
 const get=h=>{
  if(data.has(h))return data.get(h);
  const ring=h.p,sign=ring.reduce((sum,a,i)=>{const b=ring[(i+1)%ring.length];return sum+a[0]*b[1]-a[1]*b[0];},0)>0?1:-1;
  const edges=ring.map((a,i)=>{
   const b=ring[(i+1)%ring.length],len=dist(a,b)||.001,nx=sign*(b[1]-a[1])/len,nz=sign*(a[0]-b[0])/len;
   const point=(d,r=0)=>[a[0]+(b[0]-a[0])*d/len+nx*r,a[1]+(b[1]-a[1])*d/len+nz*r];
   const facing=d=>{
    const mid=point(d);let street=32;
    for(const road of roads.around(mid,32)){
     const {q:v}=project(mid,road.a,road.b);
     if((v[0]-mid[0])*nx+(v[1]-mid[1])*nz>.25)street=Math.min(street,dist(mid,v)+(road.c==='service'?5:0));
    }
    return street;
   };
   return {i,a,b,len,point,facing,entries:[],poi:[],shops:[],reserved:(h.garages??[]).filter(g=>g.edge===i)};
  });
  const result={h,edges};data.set(h,result);return result;
 };
 function candidates(p,tag,entry=false){
  const out=[];
  for(const h of lots.around(p,entry?5:3)){
   if(!eligible(h)||h.holes?.some(r=>contains(p,r)))continue;
   const inside=solid(p,h),tagged=tag.buildingId!=null&&[h.osmId,h.architectureId].includes(tag.buildingId);
   const idMatch=sameAddress(tag,h);
   for(const e of get(h).edges){
    if(e.len<(entry?1.6:2.5))continue;
    const {d,q}=project(p,e.a,e.b),distance=dist(p,q);
    if(!inside&&!tagged&&distance>(entry?4:1.75))continue;
    const x=clamp(d,entry?.66:1.15,e.len-(entry?.66:1.15));
    if(!clear(e.point(x,.38),h))continue;
    const street=e.facing(x);
    if(!entry&&street===32&&!tagged&&distance>2.5)continue;
    // Explicit entrance coordinates trump street orientation. Address points
    // inside a footprint use the closest accessible street-facing wall.
    const score=(tagged?-100:inside?-50:0)-(idMatch?7:0)+distance+(entry&&tag.entrance?.06:.7)*street;
    out.push({h,e,x,score,street,distance});
   }
  }
  return out.sort((a,b)=>a.score-b.score||(a.h.id??0)-(b.h.id??0)||a.e.i-b.e.i);
 }
 const entries=entrances.filter(f=>!['no','exit','service','emergency','garage'].includes(f.t.entrance)&&f.t.amenity!=='parking_entrance').map(f=>({
  p:f.p[0],number:f.t['addr:housenumber'],street:f.t['addr:street']??f.t['addr:place'],entrance:f.t.entrance,id:f.id,vector:String(f.id).startsWith('address/')
 }));
 for(const h of houses)if(h.number)entries.push({p:[(h.bounds[0]+h.bounds[2])/2,(h.bounds[1]+h.bounds[3])/2],number:h.number,street:h.street,buildingId:h.osmId,inferred:true});
 entries.sort((a,b)=>Number(!!b.entrance)-Number(!!a.entrance)||Number(!!a.inferred)-Number(!!b.inferred)||Number(!!a.vector)-Number(!!b.vector)||String(a.id).localeCompare(String(b.id)));
 for(const entry of entries){
  if(!entry.entrance&&!entry.number)continue;
  const c=candidates(entry.p,entry,true)[0];if(!c||!owned.has(c.h))continue;
  const existing=get(c.h).edges.flatMap(e=>e.entries);
  let match=existing.find(d=>sameAddress(d,entry)&&(!entry.entrance||!d.entrance||dist(d.source,entry.p)<2)||
   (!d.number||!entry.number)&&dist(d.source,entry.p)<1.6);
  if(!match&&entry.number&&!entry.entrance){
   const unnumbered=existing.filter(d=>!d.number&&d.entrance&&d.entrance!=='shop');
   // A surveyed main door is more reliable than an interior address pin.
   const main=unnumbered.filter(d=>d.entrance==='main'||d.entrance==='home');
   if(main.length===1&&(entry.inferred||dist(main[0].source,entry.p)<=12))match=main[0];
   else if(unnumbered.length===1&&dist(unnumbered[0].source,entry.p)<=5)match=unnumbered[0];
  }
  if(match){if(!match.number&&entry.number){match.number=entry.number;match.street=entry.street;}continue;}
  const occupied=c.e.reserved.concat(c.e.entries);
  const fit=x=>x>=.68&&x<=c.e.len-.68&&!occupied.some(o=>Math.abs(o.x-x)<o.width/2+.72);
  // Don't superimpose doors if two distinct address pins project to the same
  // point. Move by the minimum feasible amount, never to another facade.
  const positions=[c.x];
  for(let d=.25;d<=2.5;d+=.25)positions.push(c.x-d,c.x+d);
  const x=positions.find(fit);
  if(x===undefined)continue;
  c.e.entries.push({...entry,x,width:1.35,source:entry.p,edge:c.e.i});
 }
 const seen=new Map();
 for(const poi of [...pois].sort((a,b)=>Number(!!a.vector)-Number(!!b.vector)||String(a.id).localeCompare(String(b.id)))){
  const p=poi.p[0],id=key(poi);
  if(!id||seen.get(id)?.some(q=>dist(p,q)<7))continue;
  const opts=candidates(p,poi);
  // A mapped entrance on the same address is a stronger anchor than the POI
  // centroid; keep independent apartment entrances reserved later.
  for(const c of opts){
   const door=c.e.entries.find(d=>sameAddress(d,poi)&&Math.abs(d.x-c.x)<9);
   if(door){c.score-=8;c.x=clamp(door.x,1.15,c.e.len-1.15);}
  }
  opts.sort((a,b)=>a.score-b.score||(a.h.id??0)-(b.h.id??0)||a.e.i-b.e.i);
  const c=opts[0];if(!c||!owned.has(c.h))continue;
  c.e.poi.push({...poi,centre:c.x,source:p});
  if(!seen.has(id))seen.set(id,[]);seen.get(id).push(p);
 }
 const result=[];
 for(const h of houses){
  const d=data.get(h);
  if(!d){result.push({...h,addressPlanned:true});continue;}
  for(const e of d.edges){
   // A doorway belongs to a shop only when that association is unambiguous.
   // Shared street numbers remain separate residential/community entrances.
   for(const door of e.entries){
    if(residential(h)&&door.entrance!=='shop'&&(door.number||door.entrance==='main'||door.entrance==='staircase'||door.entrance==='home'))continue;
    const matches=e.poi.filter(p=>sameAddress(p,door));
    const near=e.poi.filter(p=>Math.abs(p.centre-door.x)<3);
    const match=matches.length===1?matches[0]:!door.number&&near.length===1?near[0]:null;
    if(match&&!match.entry){match.entry=door;match.centre=door.x;door.shop=true;}
   }
   const free=sections(e.len,e.reserved.concat(e.entries.filter(p=>!p.shop)));
   const groups=free.map(()=>[]);
   for(const p of e.poi){
    let best=-1,score=Infinity;
    free.forEach(([l,r],i)=>{
     const n=groups[i].length+1;
     const cost=Math.abs(clamp(p.centre,l,r)-p.centre)+(n*2.35>r-l?25+n*2:0)+groups[i].length*.85;
     if(r-l>=2.2&&cost<score){best=i;score=cost;}
    });
    if(best>=0)groups[best].push(p);else if(p.entry)p.entry.shop=false;
   }
   for(let j=0;j<groups.length;j++){
    const [l,r]=free[j],group=groups[j].sort((a,b)=>a.centre-b.centre||String(a.id).localeCompare(String(b.id)));
    if(!group.length)continue;
    const gap=.22,available=r-l-gap*(group.length-1);
    if(available<2.1*group.length){for(const p of group.slice(Math.floor((r-l)/2.32)))if(p.entry)p.entry.shop=false;group.length=Math.max(0,Math.floor((r-l)/2.32));}
    if(!group.length)continue;
    const capacity=r-l-gap*(group.length-1),base=Math.min(2.35,capacity/group.length);
    const sum=group.reduce((a,p)=>a+weight(p),0);
    const widths=group.map(p=>Math.min(maxWidth(p),base+(capacity-base*group.length)*weight(p)/sum));
    const used=widths.reduce((a,v)=>a+v,0)+gap*(group.length-1);
    let at=clamp(group.reduce((a,p)=>a+p.centre,0)/group.length-used/2,l,r-used);
    group.forEach((p,k)=>{
     const width=widths[k];
     const tail=widths.slice(k+1).reduce((a,v)=>a+v+gap,0);
     const x=clamp(p.centre,at+width/2,r-width/2-tail);
     const left=x-width/2,right=x+width/2;
     at=right+gap;
     if(![-.47,0,.47].every(v=>clear(e.point(x+v*width,.45),h))){if(p.entry)p.entry.shop=false;return;}
     const doorMargin=Math.min(width*.4,p.type==='supermarket'?1.15:.66);
     const door=p.entry?clamp(p.entry.x,left+doorMargin,right-doorMargin):clamp(p.centre,left+doorMargin,right-doorMargin);
     if(p.entry&&Math.abs(door-p.entry.x)>.7){
      p.entry.shop=false;
      if(Math.abs(x-p.entry.x)<width/2+.83)return;
     }
     e.shops.push({edge:e.i,x,width,door,name:p.name,style:p.style,type:p.type,number:p.entry?.shop?p.entry.number:undefined,
      street:p.street,outdoor:p.outdoor,source:p.source});
    });
   }
  }
  // Wrap a business around a real street corner, but do not add another
  // entrance or take frontage away from a separately mapped business.
  for(const e of d.edges)for(const shop of e.shops.slice()){
   if(shop.windowOnly)continue;
   for(const end of [0,1]){
    const corner=end?e.b:e.a,gap=end?e.len-shop.x-shop.width/2:shop.x-shop.width/2;
    if(gap>2.1||dist(shop.source,corner)>Math.min(9,shop.width*.65+2))continue;
    const other=d.edges[(e.i+(end?1:-1)+d.edges.length)%d.edges.length];
    const near=end?0:other.len;
    const ax=(e.b[0]-e.a[0])/e.len,az=(e.b[1]-e.a[1])/e.len,bx=(other.b[0]-other.a[0])/other.len,bz=(other.b[1]-other.a[1])/other.len;
    if(Math.abs(ax*bx+az*bz)>.87||other.len<2.6||other.facing(clamp(near,1.4,other.len-1.4))>22||!clear(other.point(clamp(near,1.4,other.len-1.4),.45),h))continue;
    const free=sections(other.len,other.reserved.concat(other.entries,other.shops));
    const interval=end?free[0]:free.at(-1);
    if(!interval||(end?interval[0]:other.len-interval[1])>.35)continue;
    const width=Math.min(interval[1]-interval[0],shop.width*.65,shop.type==='supermarket'?12:5.5);
    if(width<2.3)continue;
    const x=end?interval[0]+width/2:interval[1]-width/2;
    if(![-.45,0,.45].every(v=>clear(other.point(x+width*v,.45),h)))continue;
    other.shops.push({...shop,edge:other.i,x,width,door:null,number:undefined,windowOnly:true});
   }
  }
  for(const e of d.edges)for(const shop of e.shops){
   if(!['cafe','dining','pub'].includes(shop.style)||!outdoorAtFront(shop.outdoor))continue;
   const street=e.facing(shop.x);
   if(street>=32)continue;
   const seats=[];
   for(let x=shop.x-shop.width/2+1.05;x<shop.x+shop.width/2-1.05&&seats.length<3;x+=2.05){
    if(shop.door!=null&&Math.abs(x-shop.door)<1.75||e.entries.some(p=>Math.abs(x-p.x)<1.65))continue;
    // Keep a continuous clear pedestrian strip outside the seating and
    // never put furniture onto a mapped carriageway, cycleway or barrier.
    const room=[[-.95,.35],[.95,.35],[-.95,1],[0,1],[.95,1],[-.95,1.65],[.95,1.65],[0,2.75]].every(([dx,r])=>{
     const p=e.point(x+dx,r);
     return clear(p,h)&&!roads.around(p,20).some(w=>dist(p,project(p,w.a,w.b).q)<roadWidth(w)/2+.35)&&
      !obstacles.around(p,1).some(([a,b])=>dist(p,project(p,a,b).q)<.55);
    });
    if(room)seats.push(x);
   }
   if(seats.length)shop.seats=seats;
  }
  // Keep the entrance intact if an unusually crowded frontage cannot
  // accommodate a mapped shop's own door.
  for(const e of d.edges)e.shops=e.shops.filter(s=>!e.entries.some(p=>!p.shop&&Math.abs(s.x-p.x)<(s.width+p.width)/2+.05));
  const shops=d.edges.flatMap(e=>e.shops),addressDoors=d.edges.flatMap(e=>e.entries.filter(p=>!p.shop).map(({edge,x,width,number})=>({edge,x,width,number})));
  result.push({...h,addressPlanned:true,shops,addressDoors});
 }
 return result;
}
