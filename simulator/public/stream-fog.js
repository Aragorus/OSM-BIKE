import {TILE_SIZE} from './adt.js?v=river3';
import {worldUnits} from './units.js?v=0.1.0-alpha.3-outland';
import {REAL_SECONDS_PER_WORLD_MINUTE} from './world-clock.js?v=real-time-shadows1';

const MIN_ZONE_FOG_START=worldUnits(100);
const MIN_ZONE_FOG_END=worldUnits(180);
const ZONE_FOG_DISTANCE_SCALE=1.15;
// A step in time or region settles 95% over ten game minutes (50 real seconds).
// Continuous retargeting avoids jumps when a rider turns back across a boundary.
export const WEATHER_TRANSITION_MINUTES=10;
export const WEATHER_TRANSITION_SECONDS=WEATHER_TRANSITION_MINUTES*REAL_SECONDS_PER_WORLD_MINUTE;
const WEATHER_RESPONSE_SECONDS=WEATHER_TRANSITION_SECONDS/-Math.log(.05);

export function weatherTransitionAmount(dt){
  return -Math.expm1(-Math.max(0,dt)/WEATHER_RESPONSE_SECONDS);
}
export const fogTransitionAmount=weatherTransitionAmount;
// Distance to exposed edges of the currently loaded terrain, in scene units.
// The circular fog cap is independent of the camera heading and viewport.
export function fogDistance(tiles,origin,position,fov,aspect,maximum=460,circular=true){
  const present=new Set([...tiles].map(t=>`${t.x}/${t.y}`));let nearest=Infinity;const x=position.x+origin.x,z=position.z+origin.z;
  const edge=(ax,az,bx,bz)=>{const dx=bx-ax,dz=bz-az,t=Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz)));nearest=Math.min(nearest,Math.hypot(x-ax-t*dx,z-az-t*dz));};
  for(const tile of tiles){const x0=(31-tile.x)*TILE_SIZE,x1=x0+TILE_SIZE,z0=(31-tile.y)*TILE_SIZE,z1=z0+TILE_SIZE;
    if(!present.has(`${tile.x+1}/${tile.y}`))edge(x0,z0,x0,z1);if(!present.has(`${tile.x-1}/${tile.y}`))edge(x1,z0,x1,z1);if(!present.has(`${tile.x}/${tile.y+1}`))edge(x0,z0,x1,z0);if(!present.has(`${tile.x}/${tile.y-1}`))edge(x0,z1,x1,z1);
  }
  const corner=circular?1:Math.sqrt(1+Math.tan(fov*Math.PI/360)**2*(1+aspect*aspect));return Math.max(4,Math.min(maximum,Number.isFinite(nearest)?nearest/corner-10:maximum));
}
export function updateLinearFog(fog,streamLimit,dt,profiles=[],circular=false,distanceScale=1){
  fog.streamFar=streamLimit; // Geometry residency is independent of regional weather.
  let start=streamLimit*.7,end=streamLimit;
  if(profiles.length){
    start=0;
    end=0;
    for(const profile of profiles){
      const regional=profile.end>0;
      const range=regional?Math.min(streamLimit,Math.max(MIN_ZONE_FOG_END,profile.end*ZONE_FOG_DISTANCE_SCALE*distanceScale)):streamLimit;
      const factor=regional?Math.max(0,Math.min(.98,profile.startFactor)):.7;
      // Keep nearby roads clear and spread the regional haze a little farther.
      const clearRoad=Math.min(MIN_ZONE_FOG_START,range*.8);
      start+=Math.max(range*factor,clearRoad)*profile.weight;
      end+=range*profile.weight;
    }
  }
  const blend=fogTransitionAmount(dt);
  // Changes in the regional profile ease in either direction. A newly
  // exposed terrain edge still caps both distances immediately.
  const previousStart=Math.abs(fog.near)*Math.min(1,streamLimit/fog.far);
  fog.far=Math.min(streamLimit,fog.far+(end-fog.far)*blend);
  const near=Math.min(fog.far*.98,previousStart+(start-previousStart)*blend);
  fog.near=Math.max(.001,near)*(circular?-1:1);
}

// Use the sign of the linear fog start to select horizontal or view-depth fog.
// The selector rides on the existing per-scene uniform, including instanced
// and skinned materials, and leaves exponential fog untouched.
export function installCircularFog(chunks){
  if(chunks.fog_vertex.includes('vFogHorizontal'))return;
  const varying='varying vec2 vFogHorizontal;';
  for(const key of ['fog_pars_vertex','fog_pars_fragment']){
    chunks[key]=chunks[key].replace('varying float vFogDepth;', 'varying float vFogDepth;\n'+varying);
  }
  chunks.fog_vertex=chunks.fog_vertex.replace('vFogDepth = - mvPosition.z;',
    'vFogDepth = - mvPosition.z;\nvFogHorizontal = (vec4(mvPosition.xyz, 0.0) * viewMatrix).xz;');
  chunks.fog_fragment=chunks.fog_fragment.replace('smoothstep( fogNear, fogFar, vFogDepth )',
    'smoothstep(abs(fogNear), fogFar, fogNear < 0.0 ? length(vFogHorizontal) : vFogDepth)');
}
