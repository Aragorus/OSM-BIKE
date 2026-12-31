import fs from 'node:fs';
import {METRES_PER_WORLD_UNIT as M} from '../public/units.js';
import {gridHeight,CELLS,SUBDIVISIONS as R} from '../public/dolomites-grid.js';
import {network,size} from './road-profile.mjs';
import {roadIndex} from '../public/vigo-road.js';
import {createHash} from 'node:crypto';

const cells=CELLS*R,step=size/cells,margin=5,n=cells+1+2*margin;
const smooth=t=>t<=0?0:t>=1?1:t*t*(3-2*t);
const scores=new Float64Array(n*n),heights=new Float64Array(n*n),coverage=new Float64Array(n*n);
const scratch=new Float64Array(n*n),closest=new Float64Array(n*n),localHeight=new Float64Array(n*n);
// Across a hairpin, a neighbouring texel can be a different road several
// metres higher. Keep that elevation change outside the carriageway.
function connected(k,q){
 return scores[q]<Infinity&&Math.abs(heights[k]-heights[q])<.64?1:0;
}
function filter(){
 // Separable binomial filter rounds bends and softens switches between
 // nearest segments. Normalise at the outside of the shoulder.
 for(let k=1;k<n*n-1;k++){
  const a=connected(k,k-1),c=connected(k,k+1);
  scratch[k]=(heights[k-1]*a+2*heights[k]+heights[k+1]*c)/(a+2+c);
 }
 for(let k=n;k<n*n-n;k++)if(scores[k]<Infinity){
  const a=connected(k,k-n),c=connected(k,k+n);
  heights[k]=(scratch[k-n]*a+2*scratch[k]+scratch[k+n]*c)/(a+2+c);
 }
}
// Share final samples even where two rounded tile-local OSM segments
// had slightly different shoulder elevations in the original coarse DEM.
const seam=new Map();
function patch(tile,grid,deck){
 const ox=(tile.x-32)*size,oy=(tile.y-32)*size;
 closest.fill(Infinity);scores.fill(Infinity);coverage.fill(0);heights.fill(0);
 for(const {a,b,width,major} of tile.lines){
  const x=a.x-ox,y=a.y-oy,dx=b.x-a.x,dy=b.y-a.y,len=dx*dx+dy*dy;
  const flat=width*.5+3.4,reach=flat+(major?13:8);
  const lo=X=>Math.max(0,Math.floor((X-reach)/step)+margin);
  const hi=X=>Math.min(n-1,Math.ceil((X+reach)/step)+margin);
  const i0=lo(Math.min(x,x+dx)),i1=hi(Math.max(x,x+dx));
  const j0=lo(Math.min(y,y+dy)),j1=hi(Math.max(y,y+dy));
  for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){
   const u=(i-margin)*step-x,v=(j-margin)*step-y;
   const t=Math.max(0,Math.min(1,(u*dx+v*dy)/len));
   const d=Math.hypot(u-dx*t,v-dy*t),k=j*n+i;
   if(d>=reach)continue;
   coverage[k]=Math.max(coverage[k],smooth((reach-d)/(reach-flat)));
   const score=d-(a.bias+(b.bias-a.bias)*t);
   if(!bridge){
    const bias=a.bias+(b.bias-a.bias)*t;
    const local=d-Math.min(.45,bias);
    if(local<closest[k]){closest[k]=local;localHeight[k]=a.h+(b.h-a.h)*t;}
   }
   if(score>=scores[k])continue;
   scores[k]=score;heights[k]=a.h+(b.h-a.h)*t;
  }
 }
 // Allow a deep tunnel to dominate overlying rock. At closely matched
 // grades, use the actual closest centreline all the way to the junction.
 if(!bridge)for(let k=0;k<n*n;k++){
  if(Math.abs(localHeight[k]-heights[k])<12)heights[k]=localHeight[k];
 }
 for(let pass=0;pass<3;pass++)filter();
 const records=[];
 for(let j=0;j<=cells;j++)for(let i=0;i<=cells;i++){
  const k=(j+margin)*n+i+margin;
  if(!coverage[k])continue;
  const x=grid.east-i*step/M,z=grid.north-j*step/M;
  const base=gridHeight(grid,x,z);
  let target=heights[k];
  if(deck){
   const hit=deck(x*M,z*M);
   if(hit&&hit.distance<8){
    const t=smooth((Math.abs(hit.s)-10)/16)*smooth((8-hit.distance)/3.3);
    const a=bridge[hit.i-1],b=bridge[hit.i];
    const dx=b[0]-a[0],dz=b[1]-a[1];
    const along=((x*M-a[0])*dx+(z*M-a[1])*dz)/(dx*dx+dz*dz);
    const top=a[2]+(b[2]-a[2])*along-.09*(1-smooth((Math.abs(hit.s)-29)/8))-.008;
    target+=(top-target)*t;
    if(hit.distance<4.2)target=Math.min(top,target);
   }
  }
  let h=base+(target/M-base)*coverage[k];
  if(!i||!j||i===cells||j===cells){
   const key=(tile.x*cells+i)*1e6+tile.y*cells+j;
   if(seam.has(key))h=seam.get(key);
   else seam.set(key,h);
  }
  records.push(j*(cells+1)+i,h);
 }
 return new Float32Array(records);
}

const region=process.argv.includes('--mallorca')?'mallorca':'dolomites';
const dir=new URL('../public/data/'+region+'/',import.meta.url),file=new URL('index.json',dir);
const data=JSON.parse(fs.readFileSync(file)),folder=new URL(data.revision+'/',dir);
const {tiles,bridge}=data,grids=network(folder,tiles,bridge,new Set(data.source.tunnels),new Set(data.source.motorways));
const deck=bridge&&roadIndex(bridge);
let total=0,count=0;
for(const t of tiles){
 const grid=grids.get(t.x+'/'+t.y);
 const near=bridge&&Math.hypot(grid.east*M-size/2-bridge[6][0],grid.north*M-size/2-bridge[6][1])<420;
 const records=t.lines.length?patch(t,grid,near?deck:null):null;
 delete t.lines;delete t.roadbed;
 if(!records?.length)continue;
 const buffer=Buffer.from(records.buffer),hash=createHash('sha256').update(buffer).digest('hex').slice(0,12);
 const path=new URL(t.x+'-'+t.y+'.grade.bin',folder);
 fs.writeFileSync(path,buffer);
 t.roadbed=hash;
 total+=buffer.length;count++;
}
fs.writeFileSync(new URL('index.json.tmp',dir),JSON.stringify(data));
fs.renameSync(new URL('index.json.tmp',dir),file);
console.log(region,count,'roadbed tiles,',total,'bytes, spacing',step,'metres');
