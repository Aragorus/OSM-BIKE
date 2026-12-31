import decode, { init } from '@jsquash/webp/decode.js';
import { fetchBounded, validateMapterhornWebp } from '../../Remote Data Lab/geography/sources.mjs';
import { decodeTerrarium, tileBounds } from '../../Remote Data Lab/public/geography/geo.js';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');
export async function loadElevationTiles(bounds,{zoom,project,cached,offshore=()=>false}) {
function pixels(lon,lat) {
  const world = 512 * 2 ** zoom;
  return [(lon+180)/360*world-.5, (1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)/2*world-.5];
}


  const [west,south,east,north] = bounds;
  const [left,top] = pixels(west,north),[right,bottom] = pixels(east,south);
  const entries = [];
  for (let y=Math.floor(top/512);y<=Math.floor((bottom+1)/512);y++) {
    for (let x=Math.floor(left/512);x<=Math.floor((right+1)/512);x++) entries.push({x,y,z:zoom});
  }
  await init(await WebAssembly.compile(await readFile(new URL('../node_modules/@jsquash/webp/codec/dec/webp_dec.wasm',import.meta.url))));
  const rasters = new Map(), receipts = [];
  let next = 0;
  await Promise.all(Array.from({length:6},async () => {
    while (next < entries.length) {
      const {x,y,z} = entries[next++];
      const url = `https://tiles.mapterhorn.com/${z}/${x}/${y}.webp`;
      let bytes;
      try{bytes = await cached(`dem-${z}-${x}-${y}.webp`,async () => {
        const {bytes} = await fetchBounded(url,{},3*1024*1024);
        validateMapterhornWebp(bytes);
        return bytes;
      });}catch(error){
        if(error.code!=='UPSTREAM_NOT_FOUND'||!offshore(x,y,z))throw error;
        rasters.set(x+'/'+y,new Float32Array(512*512));
        receipts.push({x,y,z,sea:true});
        continue;
      }
      validateMapterhornWebp(bytes);
      const image = await decode(bytes);
      rasters.set(`${x}/${y}`,decodeTerrarium(image.data));
      receipts.push({z,x,y,bounds:tileBounds({z,x,y}),sha256:sha256(bytes)});
    }
  }));
  console.log(`Read ${receipts.length} Mapterhorn elevation tiles at zoom ${zoom}.`);
  function pixel(x,y) {
    const values=rasters.get(`${Math.floor(x/512)}/${Math.floor(y/512)}`);
    if (!values) throw Error('Elevation sample falls outside the downloaded Mapterhorn tiles.');
    return values[(y%512)*512+x%512];
  }
  return {receipts:receipts.sort((a,b)=>a.y-b.y||a.x-b.x),sample(e,n) {
    const [u,v] = pixels(...project.inverse([e,n]));
    const x=Math.floor(u),y=Math.floor(v),fx=u-x,fy=v-y;
    return (1-fy)*((1-fx)*pixel(x,y)+fx*pixel(x+1,y))+
      fy*((1-fx)*pixel(x,y+1)+fx*pixel(x+1,y+1));
  }};
}

