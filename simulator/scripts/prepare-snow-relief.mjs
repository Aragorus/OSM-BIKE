import {readFile,writeFile} from 'node:fs/promises';
import proj4 from 'proj4';
import {loadElevationTiles} from './dolomites-dem.mjs';

// A high-resolution slope and shelter map for the ridges around Vigo. Keep
// these coordinates in the same projected metre frame as the route and DEM.
const dir=new URL('../public/data/dolomites/',import.meta.url);
const cache=new URL('../.local/dolomites-source/',import.meta.url);
const {source}=JSON.parse(await readFile(new URL('index.json',dir)));
const project=proj4('EPSG:4326',source.projection);
const size=1536,step=8,west=-33200,south=-22000,pad=10,n=size+pad*2;
const point=(i,j)=>[source.easting-west-(i+.5)*step,source.northing+south+(j+.5)*step];
const corners=[-pad,size+pad].flatMap(i=>[-pad,size+pad].map(j=>project.inverse(point(i,j))));
const lon=corners.map(v=>v[0]),lat=corners.map(v=>v[1]);
const {sample}=await loadElevationTiles([Math.min(...lon)-.001,Math.min(...lat)-.001,
  Math.max(...lon)+.001,Math.max(...lat)+.001],{zoom:13,project,cached:name=>readFile(new URL(name,cache))});
const heights=new Float32Array(n*n);
for(let j=0;j<n;j++)for(let i=0;i<n;i++)heights[j*n+i]=sample(...point(i-pad,j-pad));
const packed=Buffer.alloc(size*size*4);
const encode=f=>Math.round(Math.max(0,Math.min(255,127.5+127.5*f)));
for(let j=0;j<size;j++)for(let i=0;i<size;i++){
  const p=(j+pad)*n+i+pad,k=4*(j*size+i),h=heights[p];
  const dx=(heights[p-1]-heights[p+1])/(2*step),dz=(heights[p-n]-heights[p+n])/(2*step);
  const length=Math.hypot(dx,dz,1);
  // Mean elevation of the surrounding rim relative to this cell. Positive
  // values mean a concave gully, negative values mean an exposed crest.
  const bowl=r=>(heights[p+r]+heights[p-r]+heights[p+n*r]+heights[p-n*r])*.25-h;
  packed[k]=encode(dx/length);packed[k+1]=encode(dz/length);
  packed[k+2]=encode(bowl(2)/5+bowl(8)/21);
  packed[k+3]=Math.min(255,Math.max(0,Math.round((h-1600)/7)));
}
await writeFile(new URL('snow-relief.bin',dir),packed);
console.log('Vigo relief',size,step,packed.length);

