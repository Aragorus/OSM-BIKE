import clip from './vendor/polygon-clipping.js';
import {METRES_PER_WORLD_UNIT as M} from './units.js';
const cell=16,clamp=t=>Math.max(0,Math.min(1,t));
const key=(x,z)=>Math.round(x*100)+'/'+Math.round(z*100);
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const move=(a,d,t)=>[a[0]+d[0]*t,a[1]+d[1]*t];
const normal=d=>[-d[1],d[0]];
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1];
function index(){
 const bins=new Map(),id=(x,z)=>Math.floor(x/cell)*100000+Math.floor(z/cell);
 return {put(a,b,r,obj){
  for(let i=Math.floor((Math.min(a[0],b[0])-r)/cell);i<=Math.floor((Math.max(a[0],b[0])+r)/cell);i++)
   for(let j=Math.floor((Math.min(a[1],b[1])-r)/cell);j<=Math.floor((Math.max(a[1],b[1])+r)/cell);j++){
    const k=i*100000+j;if(!bins.has(k))bins.set(k,[]);bins.get(k).push(obj);
   }
 },at:p=>bins.get(id(...p))??[]};
}
function project(s,p){
 const t=clamp(((p[0]-s.a[0])*s.d[0]+(p[1]-s.a[1])*s.d[1])/s.len);
 return move(s.a,s.d,s.len*t);
}
const gap=(s,p)=>dist(project(s,p),p)-s.r;
function inside(p,poly){
 let hit=false;
 for(let i=0,j=poly.length-1;i<poly.length;j=i++){
  const [x,y]=poly[i],[u,v]=poly[j];
  if((y>p[1])!==(v>p[1])&&p[0]<(u-x)*(p[1]-y)/(v-y)+x)hit=!hit;
 }
 return hit;
}
// Tile-local metres, x east and z south. Retain the graph through every
// drawing step. Grade-separated roads have their own deck and furniture.
export function streetPlan(rows,east,north,blocks=[],props=[]){
 const bins=index(),lots=index(),nodes=new Map(),streets=[],junctions=[],intersections=[],corners=[],walks=[],kerbs=[],walls=[],controls=[];
 const local=(x,z)=>[east-x,north-z],world=p=>local(...p);
 for(const [l,b,r,t] of blocks){
  const a=local(r,t),c=local(l,b);lots.put(a,c,15,{a,c});
 }
 const building=(p,r)=>lots.at(p).some(({a,c})=>p[0]>=a[0]-r&&p[0]<=c[0]+r&&p[1]>=a[1]-r&&p[1]<=c[1]+r);
 for(const row of rows){
  if(row.bridge||row.tunnel)continue;
  const a=[row[0]*M,row[1]*M],b=[row[2]*M,row[3]*M],len=dist(a,b),r=row[4]*M/2;
  if(!(len>.01&&r>0&&Number.isFinite(row[7]+row[8])))continue;
  const d=[(b[0]-a[0])/len,(b[1]-a[1])/len],s={a,b,d,len,r,row};
  s.layer=row.attrs?.layer??0;
  s.motor=!row.rail&&row.subclass!=='cycleway'&&row.roadClass!=='path'&&row.roadClass!=='track'&&!row[5]&&r>=1.35;
  streets.push(s);bins.put(a,b,r+12,s);
  if(row.rail||row[5])continue;
  for(const [p,sign] of [[a,1],[b,-1]]){
   if(row.sourceEnds!=null&&!(row.sourceEnds&(sign===1?1:2)))continue;
   const id=(row.attrs?.layer??0)+'/'+key(...p);
   if(!nodes.has(id))nodes.set(id,{p,arms:[]});
   const arms=nodes.get(id).arms,v=d.map(n=>n*sign);
   if(!arms.some(h=>dot(h.v,v)>.999))arms.push({s,v,sign,angle:Math.atan2(v[1],v[0])});
  }
 }
 const zones=index(),fills=index();
 const mouths=[];
 for(const node of nodes.values()){
  const p=node.p,arms=node.arms.filter(h=>h.s.motor);
  if(arms.length&&arms.length<node.arms.length){
    for(const h of node.arms)if(!h.s.motor){
      const road=arms.reduce((a,b)=>a.s.r>b.s.r?a:b);
      mouths.push({p,d:h.v,r:h.s.r+.45,reach:road.s.r+3});
    }
  }
  if(arms.length<3)continue;
  const layer=arms[0].s.layer,start=corners.length;
  arms.sort((a,b)=>a.angle-b.angle);
  const radius=Math.min(19,Math.max(...arms.map(h=>h.s.r))+1.35);
  junctions.push({p,radius,layer});zones.put(p,p,radius+4,{p,radius,layer});
  // Adjacent arms meet at the intersection of their offset edges.
  for(let i=0;i<arms.length;i++){
   const h=arms[i],k=arms[(i+1)%arms.length],a=h.v,b=k.v;
   const cross=a[0]*b[1]-a[1]*b[0],cos=dot(a,b);
   if(cross<.4||cos>.78||h.s.row.attrs?.junction==='roundabout'&&k.s.row.attrs?.junction==='roundabout')continue;
   const len=(k.s.r+h.s.r*cos)/cross,back=(h.s.r+k.s.r*cos)/cross;
   if(Math.min(len,back)<0||Math.max(len,back)>12)continue;
   const q=move(move(p,normal(a),h.s.r),a,len);
   const reach=Math.min(4.5,Math.min(h.s.r,k.s.r)*1.25);
   const curve=[];
   for(let j=0;j<=8;j++){
    const t=j/8;curve.push(move(move(q,a,reach*(1-t)**2),b,reach*t*t));
   }
   if(curve.some(v=>building(v,.15)))continue;
   const poly=[q,...curve];poly.walk=[h,k].some(arm=>['both','yes'].includes(arm.s.row.attrs?.sidewalk));corners.push(poly);fills.put(q,q,reach+1,poly);
  }
  // Unite short approach footprints and rounded corners once per junction.
  // Never union a whole tile or surfaces at different elevations.
  const shapes=arms.map(({s,v})=>{
    const n=normal(v),tip=move(p,v,Math.min(radius,s.len));
    return [[move(p,n,-s.r),move(tip,n,-s.r),move(tip,n,s.r),move(p,n,s.r)]];
  });
  for(const poly of corners.slice(start))shapes.push([poly]);
  try{
    for(const polygon of clip.union(...shapes))intersections.push(...polygon);
  }catch{
    // Pathological near-collinear input can still use the original strokes.
    intersections.push(...corners.slice(start));
  }
 }
 // Treat short links joining adjacent junctions as internal approaches.
 // Extend their exclusion mask so the connector cannot regrow stripes.
 const connectors=[];
 for(const a of junctions){
  for(const b of zones.at(a.p)){
   if(a.layer!==b.layer||b.p===a.p||key(...a.p)>=key(...b.p))continue;
   const length=dist(a.p,b.p);
   if(length>a.radius+b.radius+3||length<.1)continue;
   const p=[(a.p[0]+b.p[0])/2,(a.p[1]+b.p[1])/2];
   const aligned=bins.at(p).some(s=>s.motor&&s.layer===a.layer&&gap(s,p)<-s.r*.65&&
    Math.abs((b.p[0]-a.p[0])*s.d[0]+(b.p[1]-a.p[1])*s.d[1])>.92*length);
   if(aligned)connectors.push({p,layer:a.layer,radius:Math.min(a.radius,b.radius)});
  }
 }
 for(const link of connectors){junctions.push(link);zones.put(link.p,link.p,link.radius+4,link);}
 const inCorner=p=>fills.at(p).some(poly=>inside(p,poly));
 const inJunction=(p,pad=0,layer)=>zones.at(p).some(j=>(layer==null||layer===j.layer)&&dist(p,j.p)<j.radius+pad);
 const busy=(p,pad=0)=>inCorner(p)||bins.at(p).some(s=>gap(s,p)<pad);
 // Avoid placing a narrow path stripe inside a wider carriageway.
 for(const s of streets){
  if(s.motor)continue;
  const mid=move(s.a,s.d,s.len/2);
  if(s.row.roadClass==='path'&&['footway','pedestrian','sidewalk'].includes(s.row.subclass)){
   s.row.paint='none';
   if(!s.row[5]&&s.row.surface==='road')s.row.surface='concrete';
  }
  if(bins.at(mid).some(t=>t.motor&&t.layer===s.layer&&gap(t,mid)<s.r+.5))s.row.paint='none';
 }
 const occupied=index();
 const placed=[];
 // Nodes describing a traffic control are frequently in a travel lane.
 for(const prop of props){
  const [kind,x,z]=prop,p=local(x,z);
  if(!['traffic_sign','traffic_signals','stop','give_way','city_limit','milestone','viewpoint','street_lamp','pole','maxspeed','bus_stop','speed_camera','crossing','bench','waste_basket'].includes(kind)){placed.push(prop);continue;}
  let best,score=Infinity;
  for(const s of bins.at(p)){
   if(!s.motor)continue;
   const cost=dist(project(s,p),p)-s.r*.14;
   if(cost<score){score=cost;best=s;}
  }
  if(kind==='crossing'){
   if(!best||score>best.r+2){placed.push(prop);continue;}
   const q=project(best,p);
   if(!inJunction(q,-1))placed.push([kind,...world(q),Math.atan2(-best.d[1],-best.d[0]),best.r,prop[5]]);
   else {
    // Preserve a mapped crossing at a junction by shifting it to the mouth.
    const options=[];
    for(const s of bins.at(q)){
     if(!s.motor)continue;
     for(const end of [s.a,s.b])if(!inJunction(end,1.5)&&dist(end,q)<=14)options.push([dist(end,q),end,s]);
    }
    const choice=options.sort((a,b)=>a[0]-b[0])[0];
    if(choice){const [,end,s]=choice;placed.push([kind,...world(end),Math.atan2(-s.d[1],-s.d[0]),s.r,prop[5]]);}
   }
   continue;
  }
  const control=['traffic_signals','stop','give_way'].includes(kind);
  const free=q=>!busy(q,.35)&&!building(q,.35)&&!occupied.at(q).some(o=>dist(o,q)<1.1);
  let q=free(p)&&!inJunction(p)?p:null,dir=prop[3];
  if(!q&&best){
   const base=project(best,p),n=normal(best.d);
   const first=dot([p[0]-base[0],p[1]-base[1]],n)<0?-1:1;
   search:for(const step of [0,1.5,-1.5,3,-3,5,-5,7,-7,9,-9,12,-12,15,-15]){
    for(const side of [first,-first]){
     const at=move(base,best.d,step),v=move(at,n,side*(best.r+.85));
     if(inJunction(at,.5)||!free(v)||!bins.at(at).some(s=>s.motor&&gap(s,at)<0))continue;
     q=v;dir=Math.atan2(-best.d[1]*side,-best.d[0]*side);break search;
    }
   }
  }
  if(!q)continue;
  occupied.put(q,q,1.1,q);placed.push([kind,...world(q),dir,prop[4],prop[5]]);
  if(control&&best&&score<best.r+1){
   const n=normal(best.d),side=dot([q[0]-best.a[0],q[1]-best.a[1]],n)<0?-1:1;
   const at=move(q,n,-side*(best.r+.85));
   if(!inJunction(at)&&!controls.some(c=>dist(c.p,at)<3))controls.push({p:at,d:best.d.map(t=>t*side),r:best.r});
  }
 }
 // Leave dropped kerbs at pedestrian crossings.
 const cuts=index();
 for(const [kind,x,z,ang,r] of placed)if(kind==='crossing'){
  const p=local(x,z);
  cuts.put(p,p,r+3,{p,d:[-Math.sin(ang),Math.cos(ang)],r:2,reach:r+2});
 }
 for(const m of mouths)cuts.put(m.p,m.p,m.reach+m.r,m);
 const opening=p=>cuts.at(p).some(c=>{
  const delta=[p[0]-c.p[0],p[1]-c.p[1]];
  return Math.abs(dot(delta,c.d))<=c.reach&&Math.abs(dot(delta,normal(c.d)))<c.r;
 });
 function strip(a,b,n,width,kerb=true,cycle=false){
  const p=[(a[0]+b[0])/2,(a[1]+b[1])/2];
  if(busy(p,-.08)||building(p,.05))return;
  while(width>.45&&(building(move(p,n,width),0)||busy(move(p,n,width),-.08)))width-=.35;
  if(width<.45)return;
  walks.push({poly:[a,b,move(b,n,width),move(a,n,width)],cycle});
  if(kerb&&!opening(p)&&!busy(a,-.2)&&!busy(b,-.2))kerbs.push([world(a),world(b)]);
 }
 for(const s of streets){
  const {a,b,d,r,row,len}=s,mid=move(a,d,len/2);
  // Detect two nearby parallel benches. A retaining face belongs only to
  // the upper road and stays in the space between the two carriageways.
  const h=(row[7]+row[8])/2;
  for(const side of [-1,1]){
   let hit=null,best=12;
   const v=normal(d).map(t=>t*side);
   for(const other of bins.at(mid)){
    if(other===s||Math.abs(dot(d,other.d))<.87)continue;
    const q=project(other,mid),across=dot([q[0]-mid[0],q[1]-mid[1]],v);
    if(across<=0||dist(mid,q)>across+.8)continue;
    const space=across-r-other.r;
    const low=(other.row[7]+other.row[8])/2;
    if(space<1.6||space>best||h-low<Math.max(3,space*.72)||h-low>32)continue;
    best=space;hit=low;
   }
   if(hit!==null){
    const offset=r+best*.5,l=move(a,v,offset),u=move(b,v,offset);
    if(!busy(l,.3)&&!busy(u,.3)&&!building(move(mid,v,offset),.4)&&!inJunction(mid,3))
     walls.push([world(l),world(u),row[7],row[8],hit]);
   }
  }
  if(!s.motor)continue;
  const attrs=row.attrs??{},urban=building(mid,12)&&!['trunk','motorway','service'].includes(row.roadClass);
  if(inJunction(mid,2,s.layer))row.junction=true;
  const n=normal(d);
  for(const side of [-1,1]){
   const v=n.map(t=>t*side),tag=side>0?attrs.sidewalkRight:attrs.sidewalkLeft;
   // A separately mapped parallel route owns its side. Check direction,
   // perpendicular distance, height and type to keep unrelated paths.
   let mappedWalk=false,mappedCycle=false;
   for(const t of bins.at(mid)){
    if(t.motor||t.row.rail||t.layer!==s.layer||Math.abs(dot(t.d,d))<.86)continue;
    if(Math.abs((t.row[7]+t.row[8])/2-h)>1.5)continue;
    const q=project(t,mid),delta=[q[0]-mid[0],q[1]-mid[1]],offset=dot(delta,v);
    if(offset<r*.55||offset>r+5.5||Math.abs(dot(delta,d))>1.5)continue;
    if(t.row.cycle||t.row.subclass==='cycleway')mappedCycle=true;
    if(!t.row.cycle||['footway','sidewalk','pedestrian'].includes(t.row.subclass))mappedWalk=true;
   }
   const walk=!mappedWalk&&(tag==null?urban:['both','yes',side>0?'right':'left'].includes(tag));
   const cycle=!mappedCycle&&(side>0?attrs.cycleRight:attrs.cycleLeft)==='track';
   if(!walk&&!cycle)continue;
   const count=Math.ceil(len/1.5);
   for(let j=0;j<count;j++){
    const l=move(a,d,len*j/count),u=move(a,d,len*(j+1)/count);
    if(inJunction(move(l,d,len/count/2),.2,s.layer))continue;
    const w=cycle?Math.max(1,Math.min(3,attrs.cycleWidth||1.7)):0;
    if(cycle)strip(move(l,v,r),move(u,v,r),v,w,false,true);
    if(walk)strip(move(l,v,r+w),move(u,v,r+w),v,1.8);
   }
  }
 }
 for(const poly of corners)for(let i=1;i<poly.length-1;i++){
  const a=poly[i],b=poly[i+1],len=dist(a,b),v=[(b[1]-a[1])/len,(a[0]-b[0])/len];
  if(poly.walk||building(a,14))strip(a,b,v,1.8);
 }
 return {junctions,intersections,corners,walks,kerbs,walls,props:placed,controls};
}

