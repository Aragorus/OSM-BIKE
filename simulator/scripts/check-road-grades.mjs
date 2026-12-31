import fs from 'node:fs';
import {regionDataUrl} from './world-data-path.mjs';
import {METRES_PER_WORLD_UNIT as M} from '../public/units.js';
import {decodeGrid,gridHeight,applyRoadbed} from '../public/dolomites-grid.js';
import {worldTile} from '../public/tile-window.js';
import {crossing} from '../public/mallorca.js';
import {gradeRoads} from '../public/dolomites-roads.js?v=alpine-realism1';

export function sampleCourse(region,apply,track=1){
 const dir=regionDataUrl(region);
 const {bridge,revision,route,tiles}=JSON.parse(fs.readFileSync(new URL('index.json',dir)));
 if(!bridge){
  const {guidance}=JSON.parse(fs.readFileSync(new URL('tour-'+track+'.json',dir)));
  let s=0;
  route.points=guidance.map(([x,z],i)=>{
   if(i)s+=Math.hypot(x-guidance[i-1][0],z-guidance[i-1][1]);
   return [s,x/M,0,z/M];
  });
  route.metres=s;
 }
 const arch=bridge&&crossing(bridge),grids=new Map(),catalog=new Map(tiles.map(t=>[t.x+'-'+t.y,t]));
 function height(x,z,h){
  const t=worldTile(x/M,z/M),id=t.x+'-'+t.y;
  if(!grids.has(id)){
   const raw=fs.readFileSync(new URL(revision+'/'+id+'.bin',dir));
   const g=decodeGrid(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength),t.x,t.y);
   if(!bridge&&catalog.get(id).roads)gradeRoads(g,JSON.parse(fs.readFileSync(new URL(revision+'/'+id+'.json',dir))));
   arch?.sculpt(g);apply?.(g,new URL(revision+'/'+id,dir),catalog.get(id));
   grids.set(id,g);
  }
  const g=gridHeight(grids.get(id),x/M,z/M);
  const hit=arch?.at(x/M,z/M,h/M,g);
  return hit?hit.height:g*M;
 }
 const samples=[];
 for(let s=0,i=1;s<route.metres;s++){
  while(route.points[i][0]<s)i++;
  const a=route.points[i-1],b=route.points[i],d=b[0]-a[0],t=(s-a[0])/d;
  const pos=k=>(a[k]+(b[k]-a[k])*t)*M,x=pos(1),y=pos(2),z=pos(3);
  const dx=(b[3]-a[3])*M/d,dz=(a[1]-b[1])*M/d;
  const h=height(x,z,y);
  const tilt=(height(x+dx*1.5,z+dz*1.5,y)-height(x-dx*1.5,z-dz*1.5,y))/3;
  samples.push({s,h,tilt});
 }
 for(let i=1;i<samples.length-1;i++){
  const p=samples[i],a=samples[i-1],b=samples[i+1];
  p.grade=(b.h-a.h)/2;
  p.change=b.h-2*p.h+a.h;
 }
 return samples.slice(1,-1);
}

export function describe(samples){
 const row={};
 for(const k of ['grade','change','tilt']){
  const values=samples.map(p=>Math.abs(p[k])).sort((a,b)=>a-b);
  const max=values.at(-1),at=samples.find(p=>Math.abs(p[k])===max).s;
  const pct=v=>+(v*100).toFixed(3);
  row[k]={rms:pct(Math.sqrt(values.reduce((a,v)=>a+v*v,0)/values.length)),p95:pct(values[Math.floor(values.length*.95)]),p99:pct(values[Math.floor(values.length*.99)]),max:pct(max),at};
 }
 return row;
}

export function installRoadbed(grid,url,tile){
 if(tile.roadbed){
  const b=fs.readFileSync(new URL(url.href+'.grade.bin'));
  applyRoadbed(grid,new Float32Array(b.buffer,b.byteOffset,b.byteLength/4));
 }
}
