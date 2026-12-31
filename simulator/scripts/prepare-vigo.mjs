import fs from 'node:fs';
import proj4 from 'proj4';
import {METRES_PER_WORLD_UNIT as M} from '../public/units.js';
import {decodeGrid,gridHeight} from '../public/dolomites-grid.js';
import {earthwork,roadIndex} from '../public/vigo-road.js';
import {worldTile} from '../public/tile-window.js';
import {SCRUB,MIN_TREE_METRES} from '../public/dolomites-vegetation.js';

const cache=new URL('../.local/dolomites-source/',import.meta.url),dir=new URL('../public/data/dolomites/',import.meta.url);
const read=file=>JSON.parse(fs.readFileSync(file));
const {source,revision}=read(new URL('index.json',dir));
const query='[out:json][timeout:35][bbox:46.410,11.656,46.430,11.693];(way[waterway];way[natural~"^(water|grassland|bare_rock|scree|wood|heath|cliff)$"];way[landuse~"^(meadow|grass|farmland|forest|residential|pasture)$"];way[aerialway];node[aerialway];relation[landuse~"^(meadow|forest)$"];relation[natural~"^(wood|water)$"];);out geom;';
const extra=new URL('vigo.json',cache);
if(!fs.existsSync(extra)){
  const url=new URL('https://overpass.openstreetmap.fr/api/interpreter');
  url.searchParams.set('data',query);
  const r=await fetch(url,{headers:{'User-Agent':'Soulland-Remote-Data-Lab/3.0'},signal:AbortSignal.timeout(60000)});
  if(!r.ok)throw Error('Overpass '+r.status);
  const result=await r.json();
  if(result.remark||!result.elements?.length)throw Error(result.remark||'No land cover');
  fs.writeFileSync(extra,JSON.stringify(result));
}
const more=read(extra),project=proj4('EPSG:4326',source.projection);
function xy(q){
  const [x,y]=project.forward([q.lon,q.lat]);
  return [source.easting-x,y-source.northing];
}
const all=new Map();
for(const name of fs.readdirSync(cache).filter(x=>/^(buildings|details|woods|osm)-.*\.json$/.test(x)).sort()){
  for(const item of read(new URL(name,cache)).elements)all.set(item.type+item.id,item);
}
for(const item of more.elements)all.set(item.type+item.id,item);
const edges='319032392 319032399 140543154 119968771 119968766 119968765 119968774 304714748 304714749 141761569 119968773 28826047 142702499 28826049 28826046 1145572916 1465527677 1455002921 1465525204 1145572919 1455002922 1145572918 27831110 1079844692 33553046 27829677 1079844693'.split(' ');
const grids=new Map();
let nearest;
function ground([x,z]){
  const t=worldTile(x/M,z/M),id=t.x+'-'+t.y;
  if(!grids.has(id)){
    const b=fs.readFileSync(new URL(revision+'/'+id+'.bin',dir));
    const g=decodeGrid(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),t.x,t.y);
    if(nearest)g.values.forEach((v,i)=>g.values[i]=earthwork(nearest(g.east*M-(i%65)*7.62,g.north*M-Math.floor(i/65)*7.62),v*M)/M);
    grids.set(id,g);
  }
  return gridHeight(grids.get(id),x/M,z/M)*M;
}
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const mix=(a,b,f)=>[a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f];
const route=[],spans=[];
let last=453286311,length=0;
for(const id of edges){
  const {geometry,nodes,tags}=all.get('way'+id);
  if(last===nodes.at(-1)){
    if(tags.oneway==='yes'||tags.junction==='roundabout')throw Error('Reverse travel on '+id);
    nodes.reverse();geometry.reverse();
  }
  if(last!==nodes[0])throw Error('Disconnected way '+id);
  last=nodes.at(-1);
  const type=tags.tunnel==='yes'?'tunnel':tags.bridge==='yes'?'bridge':'road';
  const start=length;
  for(const p of geometry.map(xy)){
    if(!route.length){route.push([...p,ground(p),0,type]);continue;}
    const a=route.at(-1),d=dist(a,p),n=Math.ceil(d/2);
    if(d<.02)continue;
    for(let i=1;i<=n;i++){
      const q=mix(a,p,i/n);
      route.push([...q,ground(q),length+d*i/n,type]);
    }
    length+=d;
  }
  if(type!=='road')spans.push({id,type,start,end:length});
}
// Grade from approach elevations, suppressing DEM dips over streams and peaks above the bore.
const path=route.filter(p=>p[3]>520).map(([x,z,h,s,type])=>{
  let w=0,total=0;
  for(const p of route){
    const d=Math.abs(p[3]-s);
    if(d>85||p[4]!=='road')continue;
    const k=Math.exp(-.5*(d/22)**2);
    total+=p[2]*k;w+=k;
  }
  return [x,z,total/w,s,type];
});
const offset=path[0][3];
for(const p of path)p[3]-=offset;
for(const b of spans){b.start-=offset;b.end-=offset;
  const a=path.find(p=>p[3]>=b.start-.01),c=path.find(p=>p[3]>=b.end-.01);
  for(const p of path)if(p[3]>b.start&&p[3]<b.end)p[2]=a[2]+(c[2]-a[2])*(p[3]-b.start)/(b.end-b.start);
}
for(let pass=0;pass<6;pass++){
  const prev=path.map(p=>p[2]);
  for(let i=1;i<path.length-1;i++){
    const [a,b]=[path[i-1][3],path[i+1][3]],f=(path[i][3]-a)/(b-a);
    path[i][2]=.5*(prev[i]+prev[i-1]*(1-f)+prev[i+1]*f);
  }
}
nearest=roadIndex(path);grids.clear();
const xs=path.map(p=>p[0]),zs=path.map(p=>p[1]);
const box=[Math.min(...xs)-550,Math.min(...zs)-550,Math.max(...xs)+550,Math.max(...zs)+550];
function inside([x,z],p){
  let hit=false;
  for(let i=0,j=p.length-1;i<p.length;j=i++){
    const [a,b]=p[i],[c,d]=p[j];
    if((b>z)!==(d>z)&&x<(c-a)*(z-b)/(d-b)+a)hit=!hit;
  }
  return hit;
}
function bounds(ps){
  const xs=ps.map(p=>p[0]),zs=ps.map(p=>p[1]);
  return [Math.min(...xs),Math.min(...zs),Math.max(...xs),Math.max(...zs)];
}
const intersects=([a,b,c,d])=>a<box[2]&&b<box[3]&&c>box[0]&&d>box[1];
const inBox=([x,z],[a,b,c,d]=box)=>x>a&&x<c&&z>b&&z<d;
const elevated=p=>[...p,ground(p)];
function rings(members){
  const parts=members.filter(m=>m.geometry).map(m=>m.geometry.map(xy)),out=[];
  while(parts.length){
    const p=parts.pop();
    while(dist(p[0],p.at(-1))>.05){
      const i=parts.findIndex(q=>dist(p.at(-1),q[0])<.05||dist(p.at(-1),q.at(-1))<.05);
      if(i<0)break;
      const [q]=parts.splice(i,1);
      if(dist(p.at(-1),q[0])>.05)q.reverse();
      p.push(...q.slice(1));
    }
    if(dist(p[0],p.at(-1))<.05&&intersects(bounds(p)))out.push(p);
  }
  return out;
}
const cover=[],houses=[],trees=[],props=[],lines=[],roads=[],forest=[],buildBoxes=[];
let lift;
for(const x of all.values()){
  const t=x.tags;
  if(x.type==='relation'){
    const outer=rings(x.members.filter(m=>m.role==='outer')),inner=rings(x.members.filter(m=>m.role==='inner'));
    for(const p of outer)cover.push(['forest',p,...inner.filter(q=>inside(q[0],p))]);
    continue;
  }
  if(x.type==='node'){
    const p=xy(x);
    if(!inBox(p))continue;
    const near=nearest(...p);
    if(t.natural==='tree'&&(!near||near.distance>5))trees.push([...elevated(p),MIN_TREE_METRES,1]);
    const kind=t.highway||t.traffic_sign||t.barrier;
    if(near&&kind&&near.type!=='tunnel'&&near.distance<12)props.push([kind,near.i,near.side]);
    continue;
  }
  if(x.bounds&&(x.bounds.maxlon<11.65||x.bounds.minlon>11.70||x.bounds.maxlat<46.408||x.bounds.minlat>46.435))continue;
  const p=x.geometry.map(xy),bb=bounds(p);
  if(!intersects(bb))continue;
  if(t.building){
    if(!p.every(q=>inBox(q))||p.length<4||['collapsed','ruins'].includes(t.building))continue;
    if(p.some(q=>(nearest(...q)?.distance??100)<4.4))continue;
    const h=parseFloat(t.height)||Number(t['building:levels'])*3||0;
    houses.push({id:x.id,p:p.slice(1).map(elevated),kind:t.building,h,name:t.name});
    buildBoxes.push(bb);
  }else if(t.aerialway==='cable_car')lift=p.map(elevated);
  else if(t.highway&&!t.tunnel)roads.push(p);
  else if(t.waterway||t.barrier||t.natural==='tree_row'){
    const kind=t.waterway?'stream':t.barrier||'tree_row';
    const pts=[];
    for(let j=1;j<p.length;j++){
      const n=Math.ceil(dist(p[j-1],p[j])/3);
      for(let k=0;k<n;k++)pts.push(mix(p[j-1],p[j],k/n));
    }
    pts.push(p.at(-1));
    let segment=[];
    for(const q of pts){
      if(inBox(q)&&(kind==='stream'||(nearest(...q)?.distance??99)>4)){
        if(!segment.length)lines.push([kind,segment]);
        segment.push(elevated(q));
      }else segment=[];
    }
  }else if(dist(p[0],p.at(-1))<.05){
    const kind=t.landuse||t.natural||t.leisure;
    if(kind)cover.push([kind,p]);
  }
}
let seed=241;
function rand(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2**32;}
const clear=new Set(),key=(x,z)=>Math.floor(x/5)*100000+Math.floor(z/5);
for(const line of roads)for(let i=1;i<line.length;i++){
  const a=line[i-1],b=line[i],n=Math.ceil(dist(a,b)/2);
  for(let j=0;j<=n;j++){
    const [x,z]=mix(a,b,j/n);
    for(let dx=-5;dx<=5;dx+=5)for(let dz=-5;dz<=5;dz+=5)clear.add(key(x+dx,z+dz));
  }
}
for(const [kind,p,...holes] of cover){
  if(!['forest','wood','scrub','park','orchard'].includes(kind))continue;
  const [a,b,c,d]=bounds(p);
  for(let x=Math.max(a,box[0]);x<Math.min(c,box[2]);x+=9)
  for(let z=Math.max(b,box[1]);z<Math.min(d,box[3]);z+=9){
    const q=[x+rand()*8,z+rand()*8],k=key(...q);
    if(clear.has(k)||nearest(...q)?.distance<9||!inside(q,p)||holes.some(h=>inside(q,h))||buildBoxes.some(bb=>inBox(q,bb)))continue;
    clear.add(k);
    const type=kind==='scrub'?SCRUB:kind==='park'||kind==='orchard'?1:0;
    const height=type===SCRUB?1.5+rand()*2:MIN_TREE_METRES+rand()*(20-MIN_TREE_METRES);
    trees.push([...elevated(q),height,type]);
  }
}
// Estimated garden trees in residential polygons, leaving roads and footprints open.
for(const [kind,p] of cover){
  if(kind!=='residential')continue;
  const [a,b,c,d]=bounds(p);
  for(let x=Math.max(a,box[0]);x<Math.min(c,box[2]);x+=18)
  for(let z=Math.max(b,box[1]);z<Math.min(d,box[3]);z+=18){
    const q=[x+rand()*16,z+rand()*16],k=key(...q);
    if(clear.has(k)||nearest(...q)?.distance<10||!inside(q,p)||buildBoxes.some(([l,b,r,t])=>q[0]>l-2&&q[0]<r+2&&q[1]>b-2&&q[1]<t+2))continue;
    trees.push([...elevated(q),MIN_TREE_METRES+rand()*(12-MIN_TREE_METRES),rand()<.48?1:0]);
    clear.add(k);
  }
}
const data={revision,osmDate:more.osm3s.timestamp_osm_base,box,path,spans,cover,houses,trees,props,lines,lift};
const encoded=JSON.stringify(data,(k,v)=>{
  if(typeof v!=='number')return v;
  if(!Number.isFinite(v))throw Error('Missing elevation '+k);
  return Math.round(v*1000)/1000;
});
console.log({box,length:path.at(-1)[3],spans,trees:trees.length,houses:houses.length,cover:cover.length,lines:lines.length,props,lift,bytes:encoded.length});
fs.writeFileSync(new URL('vigo.json',dir),encoded);
