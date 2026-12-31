import fs from 'node:fs';
import {METRES_PER_WORLD_UNIT as M} from '../public/units.js';
import {decodeGrid,gridHeight} from '../public/dolomites-grid.js';
import {TILE_SIZE} from '../public/adt.js';
import {gradeRoads} from '../public/dolomites-roads.js?v=alpine-realism1';
import {crossing} from '../public/mallorca.js';
export const size=TILE_SIZE*M;

// The saved OSM segments include overlap on both sides of tile boundaries.
// Weld their endpoints before levelling the network, including across way IDs.
export function network(folder,tiles,bridge,tunnels,motorways){
 const nodes=[],junctions=new Map(),edges=[],seen=new Set(),grids=new Map();
 const arch=bridge&&crossing(bridge);
 const span=bridge&&bridge[6];
 function node(x,y,h,priority){
  const n={x,y,h,priority,index:nodes.length,links:[],bias:-7};nodes.push(n);return n;
 }
 function endpoint(x,y,h,priority){
  const X=Math.round(x*20),Y=Math.round(y*20);
  for(let i=X-1;i<=X+1;i++)for(let j=Y-1;j<=Y+1;j++){
   const n=junctions.get(i*1e7+j);
   if(n&&Math.hypot(n.x-x,n.y-y)<.045){
    if(n.priority<priority){n.h=h;n.priority=priority;}
    return n;
   }
  }
  const n=node(x,y,h,priority);junctions.set(X*1e7+Y,n);return n;
 }
 for(const tile of tiles){
  const {x,y}=tile,file=new URL(x+'-'+y,folder);
  const bytes=fs.readFileSync(new URL(file.href+'.bin'));
  const grid=decodeGrid(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),x,y);
  const roads=tile.roads?JSON.parse(fs.readFileSync(new URL(file.href+'.json'))):[];
  arch?.sculpt(grid);
  grids.set(x+'/'+y,grid);
  tile.lines=[];
  tile.roadsData=roads;
 }
 function sample(x,y){
  const grid=grids.get((32+Math.floor(x/size))+'/'+(32+Math.floor(y/size)));
  if(!grid)return null;
  return gridHeight(grid,-x/M,-y/M)*M;
 }
 for(const tile of tiles){
  const ox=(tile.x-32)*size,oy=(tile.y-32)*size;
  for(const [a,b,u,v,w,unpaved,,h,g,id] of tile.roadsData){
   if(unpaved||bridge&&id===25073139)continue;
   const x=ox+a*M,y=oy+b*M,X=ox+u*M,Y=oy+v*M;
   const d=Math.hypot(X-x,Y-y);
   if(d<.05)continue;
   const major=h!=null;
   const A=h??sample(x,y),B=g??sample(X,Y);
   if(A==null||B==null)continue;
   const priority=major?5:1;
   const p=endpoint(x,y,A,priority),q=endpoint(X,Y,B,priority);
   if(p===q)continue;
   const key=Math.min(p.index,q.index)*1e7+Math.max(p.index,q.index);
   if(seen.has(key))continue;
   seen.add(key);
   const count=Math.max(1,Math.round(d/4)),length=d/count;
   let prev=p;
   for(let i=1;i<=count;i++){
    const t=i/count,xx=x+(X-x)*t,yy=y+(Y-y)*t;
    const next=i===count?q:node(xx,yy,(!major?sample(xx,yy):null)??A+(B-A)*t,priority);
    const weight=priority/length;
    prev.links.push([next,weight]);next.links.push([prev,weight]);
    const edge={a:prev,b:next,length,width:w*M,major};
    const bias=motorways.has(id)?-7:tunnels.has(id)?9:w*M>=5?2:0;
    prev.bias=Math.max(prev.bias,bias);next.bias=Math.max(next.bias,bias);
    edges.push(edge);
    if(bridge&&(id===453466724||id===1306219884)){
     // The elevated section is a separate riding surface. Hold both ends to
     // its approach grade and let the terrain follow the lower road below it.
     const dist=Math.hypot((prev.x+next.x)*.5+span[0],(prev.y+next.y)*.5+span[1]);
     if((id===1306219884||prev.h>span[2]-4)&&dist<52)prev.fixed=next.fixed=true;
     if((id===1306219884||prev.h>span[2]-4)&&dist<19)edge.upper=true;
    }
    prev=next;
   }
  }
  // Grade only after all road samples have been read from the raw DEM.
  // Otherwise a nearby tunnel can distort the source of a surface road.
 }
 for(const tile of tiles){
  if(!bridge)gradeRoads(grids.get(tile.x+'/'+tile.y),tile.roadsData);
  delete tile.roadsData;
 }
 // A single terrain surface cannot carry stacked roads. Keep tunnel
 // cuts continuous below elevated crossings, tapering priority along
 // connecting ways to avoid a flat patch at either tunnel portal.
 for(let i=0;i<16;i++)for(const {a,b,length} of edges){
  a.bias=Math.max(a.bias,b.bias-.24*length);
  b.bias=Math.max(b.bias,a.bias-.24*length);
 }
 // A height field has one elevation per horizontal point. Where narrow
 // road corridors overlap, constrain the two approach profiles together.
 // Leave the separate Corbata deck and deep mountain tunnels independent.
 const bins=new Map(),cell=5,overlaps=[];
 for(const p of nodes){
  if(p.fixed||!p.links.length||span&&Math.hypot(p.x+span[0],p.y+span[1])<65)continue;
  const X=Math.floor(p.x/cell),Y=Math.floor(p.y/cell);
  for(let i=X-1;i<=X+1;i++)for(let j=Y-1;j<=Y+1;j++){
   const list=bins.get(i*1e6+j);
   if(!list)continue;
   for(const q of list){
    const d=Math.hypot(p.x-q.x,p.y-q.y);
    if(d>4.1||Math.abs(p.h-q.h)>36||p.links.some(([r])=>r===q))continue;
    overlaps.push([p.index,q.index,d]);
    const weight=Math.min(p.priority,q.priority)/3;
    p.links.push([q,weight]);q.links.push([p,weight]);
   }
  }
  const key=X*1e6+Y;
  if(!bins.has(key))bins.set(key,[]);
  bins.get(key).push(p);
 }
 // Relax weighted discrete curvature. Inverse lengths keep a constant grade
 // fixed even on irregularly spaced nodes. No itinerary enters this solve.
 const n=nodes.length,H=Float64Array.from(nodes,p=>p.h),next=new Float64Array(n);
 const start=new Uint32Array(n+1),to=new Uint32Array(nodes.reduce((n,p)=>n+p.links.length,0)),weights=new Float64Array(to.length);
 let k=0;
 for(const p of nodes){
  start[p.index]=k;
  const sum=p.links.reduce((s,[,w])=>s+w,0);
  for(const [q,w] of p.links){to[k]=q.index;weights[k++]=w/sum;}
 }
 start[n]=k;
 const locked=Uint8Array.from(nodes,p=>p.fixed||!p.links.length?1:0);
 const l=new Uint32Array(edges.length),r=new Uint32Array(edges.length),limit=new Float64Array(edges.length),share=new Float64Array(edges.length);
 edges.forEach(({a,b,length},i)=>{
  l[i]=a.index;r[i]=b.index;limit[i]=.148*length;
  share[i]=a.fixed?0:b.fixed?1:b.priority/(a.priority+b.priority);
 });
 for(let pass=0;pass<110;pass++){
  for(let i=0;i<n;i++){
   let mean=0;
   for(let j=start[i];j<start[i+1];j++)mean+=H[to[j]]*weights[j];
   next[i]=locked[i]?H[i]:H[i]+.65*(mean-H[i]);
  }
  H.set(next);
  if(pass>=98)continue;
  for(let j=0;j<l.length;j++){
   const a=l[j],b=r[j],diff=H[b]-H[a];
   if(Math.abs(diff)<=limit[j])continue;
   const excess=diff-Math.sign(diff)*limit[j];
   if(!locked[a])H[a]+=excess*share[j];
   if(!locked[b])H[b]-=excess*(1-share[j]);
  }
 }
 // A single poorly sampled cliff or bore can still produce a spike
 // larger than the local iterations can remove. Propagate a grade ceiling
 // from both sides until even long, steep approaches satisfy the limit.
 if(!bridge){
  const ceiling=H.slice();
  for(let pass=0;pass<140;pass++){
   let changed=false;
   for(let j=0;j<l.length;j++){
    const a=l[j],b=r[j],rise=limit[j];
    if(ceiling[b]>ceiling[a]+rise){ceiling[b]=ceiling[a]+rise;changed=true;}
    if(ceiling[a]>ceiling[b]+rise){ceiling[a]=ceiling[b]+rise;changed=true;}
   }
   for(const [a,b,d] of overlaps){
    const rise=.10*d;
    if(ceiling[b]>ceiling[a]+rise){ceiling[b]=ceiling[a]+rise;changed=true;}
    if(ceiling[a]>ceiling[b]+rise){ceiling[a]=ceiling[b]+rise;changed=true;}
   }
   if(!changed)break;
  }
  H.set(ceiling);
 }
 for(const p of nodes)p.h=H[p.index];
 const byId=new Map(tiles.map(t=>[t.x+'/'+t.y,t]));
 for(const e of edges){
  const {a,b}=e;if(e.upper)continue;
  const cell=v=>32+Math.floor(v/size);
  for(let x=cell(Math.min(a.x,b.x)-44);x<=cell(Math.max(a.x,b.x)+44);x++)
  for(let y=cell(Math.min(a.y,b.y)-44);y<=cell(Math.max(a.y,b.y)+44);y++)
   byId.get(x+'/'+y)?.lines.push(e);
 }
 console.log('Smoothed',edges.length,'paved OSM segments across',tiles.length,'tiles');
 return grids;
}
