import fs from 'node:fs';
import proj4 from 'proj4';
import {mallorcaDir as dir,readSource} from './mallorca-route.mjs';
import {Cover as C,coverCode,preferredCover} from '../public/earth-cover.js?v=alpine-realism1';
import {decodeGrid,gridHeight} from '../public/dolomites-grid.js';
import {METRES_PER_WORLD_UNIT as M} from '../public/units.js';
import {TILE_SIZE} from '../public/adt.js';
import {worldTile} from '../public/tile-window.js';
const get=name=>JSON.parse(fs.readFileSync(new URL(name+'.json',dir)));
const {tiles,source,revision}=get('index'),horizon=get('horizon'),project=proj4('EPSG:4326',source.projection);
if(horizon.revision!==revision)throw Error('Rebuild horizon first');
const folder=new URL(revision+'/scenery/',dir);fs.mkdirSync(folder,{recursive:true});
const side=TILE_SIZE*M,round=v=>Math.round(v*100)/100;
function xy(p){
 const [x,z]=project.forward([p.lon,p.lat]);
 return [round(source.easting-x),round(z-source.northing)];
}
const key=t=>t.x+'-'+t.y;
const cells=new Map(tiles.map(t=>[key(t),{...t,houses:[],sites:[],props:[],lines:[],blocks:[],land:new Uint8Array(64*64)}]));
const cell=(x,z)=>cells.get(key(worldTile(x/M,z/M)));
const hash=(x,z)=>((Math.imul(Math.round(100*x),73856093)^Math.imul(Math.round(100*z),19349663))>>>0);
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const mix=(p,q,t)=>[round(p[0]+t*(q[0]-p[0])),round(p[1]+t*(q[1]-p[1]))];
const stats={revision,tiles:[],buildings:0,plants:0,types:{},objects:{},ways:{},dates:[]};
function count(t,k){t[k]=(t[k]??0)+1;}
function read(name){const d=readSource(name);stats.dates.push(d.osm3s.timestamp_osm_base);return d.elements;}
function rings(e,role){
 if(e.type==='way')return role==='outer'&&e.nodes[0]===e.nodes.at(-1)?[e.geometry.map(xy)]:[];
 const parts=e.members.filter(m=>(m.role||'outer')===role&&m.geometry?.length).map(m=>m.geometry.map(xy)),rings=[];
 while(parts.length){
  const ring=parts.pop();
  while(dist(ring[0],ring.at(-1))>.02){
   const i=parts.findIndex(p=>dist(p[0],ring.at(-1))<.02||dist(p.at(-1),ring.at(-1))<.02);
   if(i<0)break;
   const [q]=parts.splice(i,1);
   if(dist(q[0],ring.at(-1))>.02)q.reverse();
   for(const p of q.slice(1))ring.push(p);
  }
  if(dist(ring[0],ring.at(-1))<.02&&ring.length>3)rings.push(ring);
 }
 return rings;
}
const buildings=read('buildings'),members=new Set(buildings.flatMap(e=>e.members?.filter(m=>m.role==='outer').map(m=>m.ref)??[]));
for(const e of buildings){
 const t=e.tags??{};
 if(!t.building||['no','collapsed','ruins'].includes(t.building)||e.type==='way'&&members.has(e.id))continue;
 for(const p of rings(e,'outer')){
  p.pop();if(p.length<3)continue;
  const xs=p.map(q=>q[0]),zs=p.map(q=>q[1]),l=Math.min(...xs),r=Math.max(...xs),b=Math.min(...zs),a=Math.max(...zs);
  if(r-l<1||a-b<1)continue;
  const c=cell((l+r)/2,(b+a)/2);
  const kind=t.building==='yes'?(t.tourism??t.amenity??t['building:use']??'house'):t.building;
  const h=Math.min(75,Math.max(0,parseFloat(t.height)||Number(t['building:levels'])*3||0));
  if(c)c.houses.push({id:e.id,p,kind,h,flat:t['roof:shape']==='flat'});
  const start=worldTile((r+2)/M,(a+2)/M),end=worldTile((l-2)/M,(b-2)/M);
  for(let x=start.x;x<=end.x;x++)for(let y=start.y;y<=end.y;y++)cells.get(x+'-'+y)?.blocks.push([l-2,b-2,r+2,a+2]);
 }
}
const woods=read('woods');
const taggedMembers=new Set(woods.flatMap(e=>e.members?.map(m=>m.ref)??[]));
function species(t){
 if(t.trees==='olive_trees'||t.genus==='Olea')return 3;
 if(t.genus==='Cupressus'||t.species?.startsWith('Cupressus '))return 7;
 if(t.leaf_type==='palm')return 4;
 if(t.leaf_type==='broadleaved'||t.species==='Quercus ilex'||t.landuse==='orchard'||t.genus==='Platanus')return 1;
 return 0;
}
function plant(p,k){cell(...p)?.sites.push([...p,k]);}
function rows(rings,pitch,fn){
 const zs=rings.flat().map(q=>q[1]);if(!zs.length)return;
 let low=Infinity,high=-Infinity;for(const z of zs){low=Math.min(low,z);high=Math.max(high,z);}
 for(let j=Math.ceil(low/pitch);j<=high/pitch;j++){
  const z=j*pitch,ends=[];
  for(const p of rings)for(let i=1;i<p.length;i++){
   const [x,u]=p[i-1],[y,v]=p[i];
   if((u>z)!==(v>z))ends.push(x+(y-x)*(z-u)/(v-u));
  }
  ends.sort((a,b)=>a-b);
  for(let k=1;k<ends.length;k+=2)for(let i=Math.ceil(ends[k-1]/pitch);i*pitch<ends[k];i++)fn(i*pitch,z);
 }
}
for(const e of woods){
 const t=e.tags??{};
 if(e.type==='node'){if(t.natural==='tree')plant(xy(e),species(t));continue;}
 if(t.natural==='tree_row'){
  let offset=0;
  const p=e.geometry?.map(xy)??[];
  for(let i=1;i<p.length;i++){
   const len=dist(p[i-1],p[i]);
   for(;offset<len;offset+=9)plant(mix(p[i-1],p[i],offset/len),species(t));
   offset-=len;
  }
  continue;
 }
 if(e.type==='way'&&taggedMembers.has(e.id))continue;
 const kind=t.natural??t.landuse??t.leisure,shape=[...rings(e,'outer'),...rings(e,'inner')];
 const woods=['forest','wood','park'].includes(kind),crop=kind==='orchard',scrub=['scrub','heath'].includes(kind);
 const land=coverCode('landcover',t);
 if(!land)continue;
 rows(shape,7.62,(x,z)=>{
  const c=cell(x,z);if(!c)return;
  const i=Math.round(((32-c.x)*side-x)/7.62),j=Math.round(((32-c.y)*side-z)/7.62);
  const k=Math.min(63,Math.max(0,i))+64*Math.min(63,Math.max(0,j));
  c.land[k]=preferredCover(c.land[k],land);
 });
 if(!woods&&!crop&&!scrub&&kind!=='vineyard')continue;
 rows(shape,crop?10:scrub?12:kind==='vineyard'?6:11,(x,z)=>{
  const seed=hash(x,z),jitter=crop?.65:kind==='vineyard'?0:7.8;
  const p=[round(x+((seed%1000)/1000-.5)*jitter),round(z+(((seed>>>12)%1000)/1000-.5)*jitter)];
  const k=scrub?2:kind==='vineyard'?5:woods&&!species(t)&&(!t.leaf_type||t.leaf_type==='mixed')?(seed%10<3?1:0):species(t);
  plant(p,k);
 });
}
for(const e of read('roadside')){
 const t=e.tags??{};
 if(e.type==='node'){
  const p=xy(e),c=cell(...p);if(!c)continue;
  const kind=t.highway??t.barrier??t.power??t.amenity??t.tourism??({'ES:R1':'give_way','ES:R2':'stop','ES:R301':'maxspeed','ES:S500':'city_limit'})[t.traffic_sign]??t.traffic_sign;
  if(!kind)continue;
  const value=t.maxspeed??t['maxspeed:forward']??t['maxspeed:backward']??t.distance??t.name??'';
  c.props.push([kind,...p,t.direction==='backward'||t.side==='left'?-1:1,value]);
  continue;
 }
 const kind=t.barrier??t.power??t.man_made;
 if(!kind||!e.geometry)continue;
 let included=false;
 const p=e.geometry.map(xy);
 for(let i=1;i<p.length;i++){
  const a=p[i-1],b=p[i],n=Math.ceil(dist(a,b)/(t.power?120:kind==='fence'?4:kind==='hedge'?3:7));
  for(let j=0;j<n;j++){
   const start=mix(a,b,j/n),end=mix(a,b,(j+1)/n),c=cell(...mix(start,end,.5));
   if(!c)continue;
   c.lines.push([kind,...start,...end,parseFloat(t.height)||0]);
   included=true;
  }
 }
 if(included)count(stats.ways,kind);
}
const cols=2*(horizon.cols-1),mask=new Uint8Array(cols*2*(horizon.rows-1));
for(const [id,c] of cells){
 const prefix=revision+'/'+id;
 const bytes=fs.readFileSync(new URL(prefix+'.bin',dir));
 const grid=decodeGrid(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),c.x,c.y);
 const segments=c.roads?get(prefix):[];
 const east=grid.east*M,north=grid.north*M;
 const roads=segments.map(([a,b,u,v,w])=>{
  const dx=(a-u)*M,dz=(b-v)*M;
  return {x:east-a*M,z:north-b*M,dx,dz,L:dx*dx+dz*dz||1,r:w*M/2};
 });
 function closest(x,z){
  let near,dist=Infinity;
  for(const a of roads){
   const t=Math.max(0,Math.min(1,((x-a.x)*a.dx+(z-a.z)*a.dz)/a.L));
   const u=a.x+t*a.dx,v=a.z+t*a.dz;
   const d=(x-u)**2+(z-v)**2;
   if(d<dist){near={...a,u,v,d};dist=d;}
  }
  return near;
 }
 const trees=[],seen=new Set(),props=[],lines=[];
 const at=(x,z)=>Math.min(63,Math.max(0,Math.floor((east-x)/7.62)))+64*Math.min(63,Math.max(0,Math.floor((north-z)/7.62)));
 for(const [x,z,k] of c.sites){
  const j=at(x,z),g=j+Math.floor(j/64),v=grid.values;
  const alt=v[g]*M,slope=Math.hypot(v[g]-v[g+1],v[g]-v[g+65])*M/7.62;
  if(alt<.6||slope>1.3||[C.rock,C.sand,C.dune,C.water,C.mud,C.wetland,C.reedbed,C.saltmarsh,C.gravel,C.salt,C.asphalt,C.paving].includes(c.land[j]))continue;
  const tile=Math.round(x/4)*100000+Math.round(z/4);
  if(seen.has(tile)||c.blocks.some(([l,b,r,a])=>x>=l&&z>=b&&x<=r&&z<=a))continue;
  const near=closest(x,z);
  if(near&&near.d<(near.r+(k===2?1.6:3.2))**2)continue;
  const f=(hash(x,z)%1000)/1000;
  const h=round([8+f*10,8+f*6,1+f*1.6,8+f*1.8,9+f*5,1.55+f*.24,null,9+f*7][k]);
  trees.push([x,z,h,k]);seen.add(tile);
  count(stats.types,['pine','oak','scrub','olive','palm','vine',null,'cypress'][k]);
  const slot=Math.floor((z-horizon.z)/30.48)*cols+Math.floor((x-horizon.x)/30.48);
  mask[slot]=Math.min(255,mask[slot]+[32,32,5,16,16,3,0,14][k]);
 }
 for(const [kind,x,z,side,value] of c.props){
  const a=closest(x,z);
  const ang=a?Math.atan2(a.dz,a.dx):0;
  let u=x,v=z;
  if(a&&kind==='crossing'){
   if(a.d>36)continue;
   u=a.u;v=a.v;
  }else if(a&&a.d<(a.r+.65)**2&&!['gate','lift_gate','bollard','mini_roundabout'].includes(kind)){
   u=a.u-Math.sin(ang)*side*(a.r+.78);v=a.v+Math.cos(ang)*side*(a.r+.78);
  }
  props.push([kind,round(u),round(v),round(ang+(side<0?Math.PI:0)),round(a?.r??2.5),value]);
  count(stats.objects,kind);
 }
 for(const line of c.lines){
  const [kind,x,z,u,v]=line;
  if(!['minor_line','line','pier'].includes(kind)){
   const a=closest((x+u)/2,(z+v)/2);
   if(a&&a.d<(a.r+.15)**2)continue;
  }
  lines.push(line);
 }
 if(c.land.some(v=>v))fs.writeFileSync(new URL(id+'.land',folder),c.land);
 if(!trees.length&&!c.houses.length&&!props.length&&!lines.length&&!c.land.some(v=>v))continue;
 stats.tiles.push(id);stats.buildings+=c.houses.length;stats.plants+=trees.length;
 fs.writeFileSync(new URL(id+'.json',folder),JSON.stringify({houses:c.houses,trees,props,lines}));
}
stats.land=[...cells].filter(([,c])=>c.land.some(v=>v)).map(([id])=>id);
fs.writeFileSync(new URL('canopy.bin',folder),mask);
fs.writeFileSync(new URL('index.json',folder),JSON.stringify(stats));
console.log({...stats,tiles:stats.tiles.length,land:stats.land.length});
