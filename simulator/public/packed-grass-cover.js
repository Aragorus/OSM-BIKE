// Convert offline land classification + PNOA vegetation likelihood into a
// grass-only cover view. Never assign this to grid.cover (that flag also
// enables live-only infrastructure, agriculture, terrain materials, etc).
import {Cover as C} from './earth-cover.js';
const coarse=64,fine=256,baseSize=coarse**2;
export function packedGrassGrid(grid,houses=[]){
  if(grid.cover)return grid;
  const raw=grid.land;
  if(!raw||raw.length<baseSize)return null;
  const res=Math.sqrt((raw.length-baseSize)/2),photo=Number.isInteger(res)&&res>=coarse&&res<=512;
  const land=raw.subarray(0,baseSize),cover=new Uint8Array(fine*fine),green=new Float32Array(baseSize).fill(-1);
  // PNOA holds exactly two bytes per pixel: foliage likelihood and brightness.
  // Never treat the appended imagery bytes as class IDs or RGB.
  if(photo){
    const sample=(col,row)=>raw[baseSize+2*(row*res+col)]/255;
    for(let j=0;j<coarse;j++)for(let i=0;i<coarse;i++){
      let total=0,n=0;
      for(let y=Math.floor(j*res/coarse);y<Math.floor((j+1)*res/coarse);y++)for(let x=Math.floor(i*res/coarse);x<Math.floor((i+1)*res/coarse);x++){total+=sample(x,y);n++;}
      green[j*coarse+i]=total/n;
    }
  }
  for(let j=0;j<fine;j++)for(let i=0;i<fine;i++){
    const code=land[(j>>2)*coarse+(i>>2)];
    // Preserve all mapped land-cover. For unclassified PNOA pixels,
    // a weak vegetation signal suppresses grass on stone, roofs and water.
    const likely=photo?raw[baseSize+2*(Math.floor(j*res/fine)*res+Math.floor(i*res/fine))]/255:-1;
    cover[j*fine+i]=code||((photo&&likely<.16)?C.rock:0);
  }
  const buildingBounds=houses.flatMap(h=>{
    const p=h.p?.filter(a=>Number.isFinite(a[0])&&Number.isFinite(a[1]));
    if(!p?.length)return [];
    return [[Math.min(...p.map(a=>a[0])),Math.min(...p.map(a=>a[1])),Math.max(...p.map(a=>a[0])),Math.max(...p.map(a=>a[1]))]];
  });
  // Inherit terrain masks dynamically: the road surface can attach them after
  // the terrain/scenery load has begun. Only override grass data.
  return Object.assign(Object.create(grid),{land,cover,buildingBounds:[...(grid.buildingBounds??[]),...buildingBounds],satellite:photo?{green}:grid.satellite});
}
