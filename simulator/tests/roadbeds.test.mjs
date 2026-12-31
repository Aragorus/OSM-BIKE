import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {regionDataUrl} from '../scripts/world-data-path.mjs';
import {applyRoadbed,gridHeight,gridGeometry,CELLS,SUBDIVISIONS} from '../public/dolomites-grid.js';
import {TILE_SIZE} from '../public/adt.js';
import {describe,sampleCourse,installRoadbed} from '../scripts/check-road-grades.mjs';

test('rendered triangles and wheel height agree across both resolutions',()=>{
 const values=Float32Array.from({length:65**2},(_,i)=>Math.sin(i*.14)*2);
 const grid={east:0,north:0,values};
 const width=CELLS*SUBDIVISIONS+1;
 applyRoadbed(grid,[24*width+32,1,25*width+33,2,26*width+34,3]);
 const {positions:p,indices}=gridGeometry(grid);
 assert.ok(indices.length>CELLS**2*6);
 let area=0;
 for(let i=0;i<indices.length;i+=3){
  const a=indices[i]*3,b=indices[i+1]*3,c=indices[i+2]*3;
  const twice=(p[b+2]-p[a+2])*(p[c]-p[a])-(p[b]-p[a])*(p[c+2]-p[a+2]);
  assert.ok(twice>0);area+=twice/2;
  const center=k=>(p[a+k]+p[b+k]+p[c+k])/3;
  assert.ok(Math.abs(center(1)-gridHeight(grid,center(0),center(2)))<.0001);
 }
 assert.ok(Math.abs(area-TILE_SIZE**2)<.1);
 assert.throws(()=>applyRoadbed(grid,[5,NaN]));
});

test('Sa Calobra terrain has smoother grades and lower crossfall along the climb',()=>{
 const before=describe(sampleCourse('mallorca').slice(0,10060));
 const after=describe(sampleCourse('mallorca',installRoadbed).slice(0,10060));
 assert.ok(after.change.p95<.6&&after.change.p95<before.change.p95/5);
 assert.ok(after.tilt.p95<2&&after.tilt.p95<before.tilt.p95/5);
 assert.ok(after.grade.max<16);
});

for(const region of ['mallorca','dolomites'])test(region+' roadbed tiles share identical boundary heights',()=>{
 const dir=regionDataUrl(region);
 const {tiles,revision}=JSON.parse(fs.readFileSync(new URL('index.json',dir)));
 const edge=new Map(),n=CELLS*SUBDIVISIONS;
 let matches=0;
 for(const t of tiles.filter(t=>t.roadbed)){
  const bytes=fs.readFileSync(new URL(revision+'/'+t.x+'-'+t.y+'.grade.bin',dir));
  const data=new Float32Array(bytes.buffer,bytes.byteOffset,bytes.byteLength/4);
  for(let i=0;i<data.length;i+=2){
   const x=data[i]%(n+1),y=Math.floor(data[i]/(n+1));
   if(x%n&&y%n)continue;
   const key=(x+t.x*n)+'/'+(y+t.y*n);
   if(edge.has(key)){assert.equal(edge.get(key),data[i+1],key);matches++;}
   edge.set(key,data[i+1]);
  }
 }
 assert.ok(matches>10000);
});
