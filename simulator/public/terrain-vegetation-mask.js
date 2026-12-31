import {woodySlopeLimit} from './ecology-data.js?v=regional-landscape1';
import {Cover as C} from './earth-cover.js?v=ground-parallax-safe1';
import {gridHeight} from './dolomites-grid.js?v=graded1';
import {TILE_SIZE} from './adt.js?v=river3';
import {METRES_PER_WORLD_UNIT as M} from './units.js';

// Match the terrain shader's ridgeCliff transition. At its midpoint the
// bare-rock relief has become the dominant material on natural ground.
export const ROCK_SLOPE_START=.092,ROCK_SLOPE_END=.34;
const ROCK_DOMINANT=(ROCK_SLOPE_START+ROCK_SLOPE_END)/2;
const rockKind=c=>c===C.rock||c===C.gravel||c===C.quarry;
const natural=c=>!c||c===C.rock||c===C.wood||c===C.scrub||c===C.grass||c===C.meadow||c===C.heath;
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));

// The renderer blends four classified ground samples, including the apron
// across tile edges. Do the same at the actual root, not the forest centroid.
export function treeGroundAllowed(grid,x,z){
  const u=(grid.east-x/M)/TILE_SIZE,v=(grid.north-z/M)/TILE_SIZE;
  if(!Number.isFinite(u)||!Number.isFinite(v)||u< -1e-6||u>1+1e-6||v< -1e-6||v>1+1e-6)return true;
  let side=64,border=0,source=grid.land,stride=1;
  if(grid.materials?.length===258*258*2){side=258;border=1;source=grid.materials;stride=2;}
  else if(grid.cover?.length===256*256){side=256;source=grid.cover;}
  const size=side-border*2;
  const px=clamp(u,0,1)*size+border-.5,py=clamp(v,0,1)*size+border-.5;
  const col=Math.floor(px),row=Math.floor(py),tx=px-col,ty=py-row;
  let stone=0,relief=0,woody=0;
  for(let dy=0;dy<2;dy++)for(let dx=0;dx<2;dx++){
    const kind=source?.[(clamp(row+dy,0,side-1)*side+clamp(col+dx,0,side-1))*stride]??0;
    const weight=(dx?tx:1-tx)*(dy?ty:1-ty);
    if(rockKind(kind))stone+=weight;
    if(natural(kind))relief+=weight;
    if(kind===C.wood||kind===C.scrub||kind===C.heath)woody+=weight;
  }
  if(stone>=.5)return false;
  if(relief<.5||!grid.values)return true;
  // Slope from the same road-graded terrain surface used by the mesh.
  // Exclude dominant cliff texture, while keeping gentler green hillsides.
  const delta=1/M,wx=clamp(x/M,grid.east-TILE_SIZE,grid.east),wz=clamp(z/M,grid.north-TILE_SIZE,grid.north);
  const left=clamp(wx-delta,grid.east-TILE_SIZE,grid.east),right=clamp(wx+delta,grid.east-TILE_SIZE,grid.east);
  const down=clamp(wz-delta,grid.north-TILE_SIZE,grid.north),up=clamp(wz+delta,grid.north-TILE_SIZE,grid.north);
  const sx=(gridHeight(grid,right,wz)-gridHeight(grid,left,wz))/Math.max(1e-6,right-left);
  const sz=(gridHeight(grid,wx,up)-gridHeight(grid,wx,down))/Math.max(1e-6,up-down);
  const steep=1-1/Math.hypot(1,sx,sz);
  const k=Math.min(63,Math.floor(clamp(v,0,1)*64))*64+Math.min(63,Math.floor(clamp(u,0,1)*64));
  const presence=grid.satellite?.forest?.[k]??0;
  return steep<(woody>=.5?woodySlopeLimit(C.scrub):stone>.05?ROCK_DOMINANT:woodySlopeLimit(0,presence));
}
