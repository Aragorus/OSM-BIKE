import {mkdir,readFile,writeFile,rename} from 'node:fs/promises';
import proj4 from 'proj4';
import {loadElevationTiles} from './dolomites-dem.mjs';
import {METRES_PER_WORLD_UNIT as M} from '../public/units.js';

import {mallorcaDir,cacheDir} from './mallorca-route.mjs';
const island=process.argv.includes('--mallorca');
const dir=island?mallorcaDir:new URL('../public/data/dolomites/',import.meta.url);
const cache=island?cacheDir:new URL('../.local/dolomites-source/',import.meta.url);
const {source,route,revision}=JSON.parse(await readFile(new URL('index.json',dir)));
const project=proj4('EPSG:4326',source.projection);
await mkdir(cache,{recursive:true});
async function cached(name,acquire){
  const file=new URL(name,cache);
  try{return await readFile(file);}catch(e){if(e.code!=='ENOENT')throw e;}
  for(let n=0;;n++){
    try{
      const data=await acquire();
      await writeFile(new URL(name+'.tmp',cache),data);
      await rename(new URL(name+'.tmp',cache),file);
      return data;
    }catch(e){if(n>=2)throw e;await new Promise(r=>setTimeout(r,1500*(1+n)));}
  }
}
// 64 x 64 quads per block. A sample is eight times the fine riding grid spacing.
const step=source.spacingMetres*8,block=step*64,range=16000;
const xs=route.points.map(p=>p[1]*M),zs=route.points.map(p=>p[3]*M);
const start=vs=>Math.floor((Math.min(...vs)-range-2000)/block)*block;
const count=(vs,first)=>Math.ceil((Math.max(...vs)+range+2000-first)/block)*64+1;
const x=start(xs),z=start(zs),cols=count(xs,x),rows=count(zs,z);
const e=col=>source.easting-x-col*step,n=row=>source.northing+z+row*step;
const border=[];
for(let col=-1;col<=cols+32;col+=32)for(const row of [-1,rows])border.push(project.inverse([e(col),n(row)]));
const bounds=[Math.min(...border.map(p=>p[0]))-.01,Math.min(...border.map(p=>p[1]))-.01,
  Math.max(...border.map(p=>p[0]))+.01,Math.max(...border.map(p=>p[1]))+.01];
const {sample,receipts}=await loadElevationTiles(bounds,{zoom:11,project,cached,
  // North of Mallorca the provider omits tiles containing only open water.
  offshore:(x,y)=>island&&y===774&&x>=1038&&x<=1040});
const bytes=Buffer.alloc(cols*rows*2);
let peak=0;
for(let row=0;row<rows;row++)for(let col=0;col<cols;col++){
  const h=sample(e(col),n(row));
  if(!Number.isFinite(h))throw Error('Missing horizon elevation');
  peak=Math.max(peak,h);
  bytes.writeInt16LE(Math.round(h*4),2*(row*cols+col));
}
const meta={revision,x,z,step,range,cols,rows,peak,receipts};
await writeFile(new URL('horizon.bin',dir),bytes);
await writeFile(new URL('horizon.json',dir),JSON.stringify(meta));
console.log({cols,rows,peak,bytes:bytes.length});
