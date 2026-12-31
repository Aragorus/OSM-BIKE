import {Color,MathUtils} from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {METRES_PER_WORLD_UNIT as M} from './units.js';
import {TILE_SIZE} from './adt.js?v=river3';
const {smoothstep,clamp}=MathUtils;
const landHints=new WeakMap();

// Neighbouring terrain contributes gradually as a rider nears the sea.
// No weather or location service is required.
function hints(grid){
  if(landHints.has(grid))return landHints.get(grid);
  const samples=grid.satellite?.green;
  let sum=0,n=0;
  if(samples)for(let k=0;k<samples.length;k+=7){
    if(samples[k]>=0){sum+=samples[k];n++;}
  }
  const value={green:n?sum/n:.42,sea:grid.hasOcean?1:0};
  landHints.set(grid,value);
  return value;
}

export function ridingSky(geo,tiles,x,z,height){
  if(!geo)return null;
  const [latitude,longitude]=geo(x,z);
  const u=32-x/TILE_SIZE,v=32-z/TILE_SIZE;
  let green=0,sea=0,total=0;
  for(let i=Math.floor(u)-1;i<=Math.floor(u)+1;i++)
    for(let j=Math.floor(v)-1;j<=Math.floor(v)+1;j++){
      const grid=tiles.get(i+'/'+j)?.data.grid;
      if(!grid)continue;
      const weight=Math.max(0,1.5-Math.hypot(i+.5-u,j+.5-v))**2;
      const h=hints(grid);
      total+=weight;green+=weight*h.green;sea+=weight*h.sea;
    }
  return regionalPalette(latitude,longitude,height*M,total?green/total:.42,total?sea/total:0);
}

// Artistic climate cues, not a weather forecast. All transitions are
// continuous and operate on the current time-of-day lighting targets.
export function regionalPalette(latitude,longitude,metres,green,sea){
  const lat=Math.abs(latitude);
  const cold=smoothstep(lat,46,68);
  const alpine=smoothstep(metres,550,2300);
  const coast=Math.sqrt(sea)*(1-smoothstep(metres,150,950));
  const mediterranean=smoothstep(latitude,28,36)*(1-smoothstep(latitude,42,48))*
    smoothstep(longitude,-16,-7)*(1-smoothstep(longitude,32,42));
  const humid=smoothstep(green,.35,.82)*(1-alpine);
  const arid=(1-smoothstep(green,.10,.41))*(1-cold)*(1-coast)*(1-alpine);
  const clear=mediterranean*(1-.65*humid)*(1-alpine);
  const zenith=new Color(0x548acf).lerp(new Color(0x879db9),cold)
    .lerp(new Color(0x197bcc),clear).lerp(new Color(0x2457a3),alpine);
  const horizon=new Color(0xc2d6e5).lerp(new Color(0xf1d3ac),arid)
    .lerp(new Color(0x91d6ee),coast).lerp(new Color(0xa6c2ea),alpine);
  const density=clamp(1+.39*cold+.27*humid+.15*coast-.36*clear-.31*arid+.12*alpine,.45,1.65);
  return {zenith,horizon,density};
}

export function tintSky(sky,palette,daylight,zoneFog){
  if(!palette)return;
  const {density,zenith,horizon}=palette;
  const amount=daylight*(1-.85*sky.uniforms.uTwilightStrength.value);
  for(const [i,band] of sky.targetBands.entries()){
    band.lerp(i<2?zenith:horizon,amount*[.46,.31,.23,.34][i]);
  }
  sky.targetSkylineColor.lerp(horizon,.35*amount);
  if(zoneFog)sky.targetFogColor.copy(sky.targetSkylineColor);
  sky.targetCloudDensity*=density;
  sky.targetCloudShade.lerp(zenith,.14*amount);
}
