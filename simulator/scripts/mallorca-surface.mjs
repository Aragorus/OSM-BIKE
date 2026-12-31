import fs from 'node:fs';
import {join} from 'node:path';
import {decodeGrid,gridHeight} from '../public/dolomites-grid.js';
import {gradeRoads} from '../public/dolomites-roads.js?v=alpine-realism1';
import {worldTile} from '../public/tile-window.js';
import {METRES_PER_WORLD_UNIT as M} from '../public/units.js';

// A cut into a cliff can give a 7.62 m DEM cell a nearly vertical crossfall.
// Constrain the actual triangles touching paved OSM ways across tile seams.
// Heights and contact share one baked grid, regardless of the itinerary.
export function finishSurface(folder,tiles,route,bridge){
 const grids=new Map(),vertices=new Map(),step=7.62;
 const key=(x,y)=>x*100000+y;
 const file=(x,y)=>join(folder,x+'-'+y);
 const samples=new Set(),available=new Set(tiles.map(t=>key(t.x,t.y)));
 for(const {x,y,roads} of tiles){
  const prefix=file(x,y),buf=fs.readFileSync(prefix+'.bin');
  const grid=decodeGrid(buf.buffer.slice(buf.byteOffset,buf.byteOffset+buf.byteLength),x,y);
  grids.set(key(x,y),grid);
  if(!roads)continue;
  const segments=JSON.parse(fs.readFileSync(prefix+'.json'));
  gradeRoads(grid,segments);
  for(const [a,b,u,v,w,unpaved,,,,id] of segments){
   if(unpaved||id===25073139)continue;
   const len=Math.hypot(u-a,v-b),n=Math.ceil(len*M/2);
   if(!n)continue;
   for(let j=0;j<=n;j++){
    const i=Math.floor((a+(u-a)*j/n)*M/step),l=Math.floor((b+(v-b)*j/n)*M/step);
    if(i<0||l<0||i>63||l>63)continue;
    const dx=grid.east*M-i*step-bridge[6][0],dz=grid.north*M-l*step-bridge[6][1];
    if(dx*dx+dz*dz<48**2)continue;
    const X=x*64+i,Y=y*64+l;
    // Include the shoulders and short corner cuts between sample stations.
    const fx=(a+(u-a)*j/n)*M/step-i,fz=(b+(v-b)*j/n)*M/step-l;
    const r=id?1.01:Math.min(.91,(w*M*.5+1.15)/step);
    for(let tx=fx<r?-1:0;tx<=(fx>1-r?1:0);tx++)
    for(let ty=fz<r?-1:0;ty<=(fz>1-r?1:0);ty++){
     if(available.has(key(Math.floor((X+tx)/64),Math.floor((Y+ty)/64)))||(i+tx>=0&&i+tx<64&&l+ty>=0&&l+ty<64))samples.add(key(X+tx,Y+ty));
    }
   }
  }
 }
 function vertex(x,y){
  const k=key(x,y);
  if(vertices.has(k))return vertices.get(k);
  const links=[];
  for(const tx of x%64?[Math.floor(x/64)]:[x/64,x/64-1])
  for(const ty of y%64?[Math.floor(y/64)]:[y/64,y/64-1]){
   const g=grids.get(key(tx,ty));if(g)links.push([g.values,x-64*tx+(y-64*ty)*65]);
  }
  if(!links.length)throw Error("Missing edge sample");
  const h=links.reduce((a,[v,i])=>a+v[i],0)/links.length;
  const obj={links,h};vertices.set(k,obj);return obj;
 }
 const quads=[];
 for(const k of samples){
  const i=Math.floor(k/100000),j=k%100000;
  quads.push([vertex(i,j),vertex(i+1,j),vertex(i,j+1),vertex(i+1,j+1)]);
 }
 // Bound height differences along the edges of every touched grid square.
 const limit=step*.155/M;
 function settle(a,b){
  const excess=Math.abs(a.h-b.h)-limit;
  if(excess>0){const delta=Math.sign(a.h-b.h)*excess*.5;a.h-=delta;b.h+=delta;}
 }
 for(let iteration=0;iteration<64;iteration++){
  for(const [a,b,c,d] of quads){settle(a,b);settle(c,d);settle(a,c);settle(b,d);}
 }
 for(const v of vertices.values())for(const [a,i] of v.links)a[i]=v.h;
 for(const {x,y} of tiles)fs.writeFileSync(file(x,y)+'.bin',Buffer.from(grids.get(key(x,y)).values.buffer));
 for(const p of route.points){
  const cell=worldTile(p[1],p[3]);
  if(Math.hypot(p[1]*M-bridge[6][0],p[3]*M-bridge[6][1])>48)p[2]=gridHeight(grids.get(key(cell.x,cell.y)),p[1],p[3]);
 }
 console.log('Graded',quads.length,'road cells');
}
