// Split the local Overpass export by terrain tile. Only footprint data and
// planting sites go on disk. The browser builds geometry on the loaded DEM.
import fs from 'node:fs';
import proj4 from 'proj4';
import {readScenery} from './dolomites-sources.mjs';
import {worldTile} from '../public/tile-window.js';
import {TILE_SIZE} from '../public/adt.js';
import {METRES_PER_WORLD_UNIT as M} from '../public/units.js';
import {decodeGrid,gridHeight} from '../public/dolomites-grid.js';
import {SCRUB,MIN_TREE_METRES} from '../public/dolomites-vegetation.js';

const dir=new URL('../public/data/dolomites/',import.meta.url);
const {tiles,source,revision}=JSON.parse(fs.readFileSync(new URL('index.json',dir)));
const folder=new URL(revision+'/scenery/',dir);
fs.mkdirSync(folder,{recursive:true});
const {features,dates}=await readScenery(source.bounds);
const project=proj4('EPSG:4326',source.projection),side=TILE_SIZE*M;
const round=n=>Math.round(n*100)/100;
function xy({lon,lat}){
  const [u,v]=project.forward([lon,lat]);
  return [round(source.easting-u),round(v-source.northing)];
}
const key=({x,y})=>x+'-'+y;
const cells=new Map(tiles.map(t=>[key(t),{...t,houses:[],trees:[],blocks:[]}]));
const cell=(x,z)=>cells.get(key(worldTile(x/M,z/M)));
const pitch=10;
const hash=(x,z)=>((Math.imul(x,73856093)^Math.imul(z,19349663))>>>0);
function plant([x,z],kind){
  const c=cell(x,z);
  if(c)c.trees.push([x,z,kind]);
}
for(const {type,tags:t,geometry,id,...item} of features){
  if(type==='node'){
    if(t.natural==='tree')plant(xy(item),t.leaf_type==='needleleaved'?0:1);
    continue;
  }
  if(!geometry?.length||geometry.some(p=>!p))continue;
  const p=geometry.map(xy);
  if(t.natural==='tree_row'){
    for(let i=1;i<p.length;i++){
      const [x,z]=p[i-1],dx=p[i][0]-x,dz=p[i][1]-z;
      for(let d=0,len=Math.hypot(dx,dz);d<len;d+=8)plant([round(x+d*dx/len),round(z+d*dz/len)],1);
    }
    continue;
  }
  if(p.length<4||p[0][0]!==p.at(-1)[0]||p[0][1]!==p.at(-1)[1])continue;
  p.pop();
  const xs=p.map(q=>q[0]),zs=p.map(q=>q[1]);
  const l=Math.min(...xs),r=Math.max(...xs),b=Math.min(...zs),a=Math.max(...zs);
  if(t.building){
    if(['no','collapsed','ruins'].includes(t.building)||r-l<1||a-b<1)continue;
    const c=cell((l+r)/2,(b+a)/2);
    if(c){
      const h=Math.min(100,Math.max(0,parseFloat(t.height)||Number(t['building:levels'])*3||0));
      c.houses.push({id,p,kind:t.building,h});
    }
    const start=worldTile((r+2)/M,(a+2)/M),end=worldTile((l-2)/M,(b-2)/M);
    for(let x=start.x;x<=end.x;x++)for(let y=start.y;y<=end.y;y++)cells.get(key({x,y}))?.blocks.push([l-2,b-2,r+2,a+2]);
    continue;
  }
  if(t.landuse==='vineyard')continue;
  const kind=t.natural==='scrub'?2:t.leisure==='park'||t.landuse==='orchard'||t.leaf_type==='broadleaved'?1:0;
  // Scan the polygon once per planting row, using stable offsets across seams.
  for(let j=Math.ceil(b/pitch);j<=a/pitch;j++){
    const z=j*pitch,ends=[];
    for(let i=0,k=p.length-1;i<p.length;k=i++){
      const [x,u]=p[i],[y,v]=p[k];
      if((u>z)!==(v>z))ends.push(x+(y-x)*(z-u)/(v-u));
    }
    ends.sort((x,y)=>x-y);
    for(let k=1;k<ends.length;k+=2)for(let i=Math.ceil(ends[k-1]/pitch);i*pitch<ends[k];i++){
      const seed=hash(i,j);
      plant([round(i*pitch+(seed%800)*.01-4),round(z+((seed>>>12)%800)*.01-4)],kind);
    }
  }
}
const catalog={revision,dates,tiles:[],buildings:0,plants:0,hillside:0};
// One forest mask shared by the detailed terrain and mountain background.
// At 30.48 m per pixel each tile covers 16 samples on each axis.
const horizon=JSON.parse(fs.readFileSync(new URL('horizon.json',dir)));
const cols=(horizon.cols-1)*2,rows=(horizon.rows-1)*2;
const mask=new Uint8Array(cols*rows);
function crown(x,z,value){
  const i=Math.floor((x-horizon.x)/30.48),j=Math.floor((z-horizon.z)/30.48);
  const k=j*cols+i;
  if(i>=0&&i<cols&&j>=0&&j<rows)mask[k]=Math.min(255,mask[k]+value);
}
const vigo=JSON.parse(fs.readFileSync(new URL('vigo.json',dir)));
const occupied=new Set();
const bin=(x,z)=>Math.floor(x/9)*100000+Math.floor(z/9);
for(const [x,z,,,kind] of vigo.trees){
  occupied.add(bin(x,z));
  if(kind!==SCRUB)crown(x,z,28);
}
function noise(x,z,scale){
  const u=x/scale,v=z/scale,i=Math.floor(u),j=Math.floor(v);
  const f=t=>t*t*(3-2*t),fx=f(u-i),fz=f(v-j);
  const n=(x,z)=>((Math.imul(hash(x,z)^(hash(x,z)>>>13),0x85ebca6b)>>>0)/4294967296);
  return (1-fz)*((1-fx)*n(i,j)+fx*n(i+1,j))+fz*((1-fx)*n(i,j+1)+fx*n(i+1,j+1));
}
for(const [id,c] of cells){
  const base=new URL(revision+'/'+id,dir);
  const bytes=fs.readFileSync(new URL(base.href+'.bin'));
  const grid=decodeGrid(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),c.x,c.y);
  const east=(32-c.x)*side,north=(32-c.y)*side;
  const roads=c.roads?JSON.parse(fs.readFileSync(new URL(base.href+'.json'))).map(([x,z,u,v,w])=>{
    const dx=(x-u)*M,dz=(z-v)*M;
    return [east-x*M,north-z*M,dx,dz,dx*dx+dz*dz||1,(w*M/2+4)**2];
  }):[];
  // Fill inclined, sheltered ground with broken stands. Keep valley floors,
  // exposed rock, high pastures, roads and building footprints clear.
  const seen=new Set(),trees=[];
  for(const [x,z] of c.trees)occupied.add(bin(x,z));
  for(let i=0;i<42;i++)for(let j=0;j<42;j++){
    const seed=hash(c.x*42+i,c.y*42+j);
    const x=round(east-(i+.1+seed%800/1000)*side/42);
    const z=round(north-(j+.1+(seed>>>12)%800/1000)*side/42);
    if(occupied.has(bin(x,z)))continue;
    const k=Math.floor((east-x)/7.62)+65*Math.floor((north-z)/7.62);
    const h=grid.values[k]*M;
    const grade=Math.hypot(grid.values[k+1]-grid.values[k],grid.values[k+65]-grid.values[k])*M/7.62;
    if(h<370||h>2220||grade<.19||grade>.98)continue;
    const stand=.54*noise(x,z,245)+.32*noise(x,z,85)+.14*noise(x,z,28);
    if(stand<.34+Math.max(0,.35-grade)*2+Math.max(0,h-1850)/630+Math.max(0,grade-.7))continue;
    c.trees.push([x,z,3]);
  }
  for(const [x,z,kind] of c.trees){
    const y=gridHeight(grid,x/M,z/M)*M;
    const seed=hash(Math.round(x*10),Math.round(z*10));
    const k=Math.round(x/4)*100000+Math.round(z/4);
    if(seen.has(k)||y>2130+seed%130)continue;
    if(c.blocks.some(([l,b,r,a])=>x>=l&&z>=b&&x<=r&&z<=a))continue;
    if(roads.some(([u,v,dx,dz,len,r2])=>{
      const f=Math.min(1,Math.max(0,((x-u)*dx+(z-v)*dz)/len));
      return (x-u-f*dx)**2+(z-v-f*dz)**2<r2;
    }))continue;
    seen.add(k);
    const fraction=(seed%1000)/1000;
    const h=kind===SCRUB?1.6+fraction*2:MIN_TREE_METRES+fraction*((kind===1?12:20)-MIN_TREE_METRES);
    const tree=[x,z,round(h),kind===3?0:kind];
    if(kind===3){tree.push(1);catalog.hillside++;}
    trees.push(tree);
    if(kind!==2)crown(x,z,kind===3?44:27);
  }
  if(!trees.length&&!c.houses.length)continue;
  catalog.tiles.push(id);catalog.buildings+=c.houses.length;catalog.plants+=trees.length;
  fs.writeFileSync(new URL(id+'.json',folder),JSON.stringify({houses:c.houses,trees}));
}
fs.writeFileSync(new URL('canopy.bin',folder),mask);
console.log('Additional hillside trees',catalog.hillside,'mask',cols,rows);
fs.writeFileSync(new URL('index.json',folder),JSON.stringify(catalog));
console.log(catalog.tiles.length,'scenery tiles,',catalog.buildings,'buildings,',catalog.plants,'planting sites');
