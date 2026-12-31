import {worldUnits} from './units.js?v=0.1.0-alpha.3-outland';
import {TILE_SIZE} from './adt.js?v=river3';
const BASE=1600/3*32;
const random=(x,z,s)=>{const n=Math.sin(x*127.1+z*311.7+s*74.7)*43758.5453;return n-Math.floor(n);};
export const GRASS_MODEL=189757,GRASS_RADIUS=500,GRASS_FADE_START=450;
// Full density 24 fills the 8×8 candidate grid. Lower native table values
// occupy proportionally fewer slots within their authored terrain layer.
const FULL_COVERAGE_DENSITY=24;
const SPACING=TILE_SIZE/128;

export function keepPlacedVegetation(id,amount){
 if(amount>=100)return true;
 let seed=0;
 for(const char of String(id))seed=Math.imul(seed,31)+char.charCodeAt(0)|0;
 return random(seed,0,9)<amount/100;
}

export function chooseGroundDoodad(effects,definitions,seed){
 const choices=[];for(const {id,weight}of effects||[]){const effect=definitions?.effects[id];if(!effect||weight<=0)continue;for(const[doodad,w]of effect.doodads){const d=definitions.doodads[doodad];if(d&&w>0)choices.push({d,weight:weight*w});}}
 let remaining=seed*choices.reduce((sum,c)=>sum+c.weight,0);for(const c of choices){remaining-=c.weight;if(remaining<0)return c.d;}return null;
}
export function* groundDetailSteps(position,origin,sample,definitions,cache,renderRadius=GRASS_RADIUS,amount=100){
 if(!sample||!definitions)return[];
 const out=[],radius=worldUnits(Math.min(GRASS_RADIUS,renderRadius)),px=position.x+origin.x,pz=position.z+origin.z;
 const cx=Math.floor(px/SPACING),cz=Math.floor(pz/SPACING),cells=Math.ceil(radius/SPACING);
 const maxDensity=Object.values(definitions.effects).reduce((max,e)=>Math.max(max,e.density||0),0);
 const population=amount/(100*FULL_COVERAGE_DENSITY);
 for(let z=cz-cells;z<=cz+cells;z++)for(let x=cx-cells;x<=cx+cells;x++){
  yield; // One bounded cell per step; runtime generation yields to the next frame.
  const roll=random(x,z,3);
  if(roll>=maxDensity*population)continue;
  const wx=(x+random(x,z,1))*SPACING,wz=(z+random(x,z,2))*SPACING;
  if((wx-px)**2+(wz-pz)**2>radius**2)continue;
  const key=`${x}/${z}`;
  let ground;
  if(cache?.has(key))ground=cache.get(key);
  else{
   ground=sample(wx,wz);
   if(cache){if(cache.size>=64000)cache.delete(cache.keys().next().value);cache.set(key,ground);}
  }
  if(!ground||!Number.isFinite(ground.height)||ground.suppressed||ground.water>ground.height+.02||ground.road)continue;
  const effects=(ground.effects||[]).map(e=>({id:e.id,weight:e.weight*(definitions.effects[e.id]?.density||0)}));
  if(roll>=effects.reduce((sum,e)=>sum+e.weight,0)*population)continue;
  const doodad=chooseGroundDoodad(effects,definitions,random(x,z,6));if(!doodad)continue;
  out.push({type:'m2',file:doodad.file,id:`detail-${x}-${z}-${doodad.file}`,p:[BASE-wx,ground.height,BASE-wz],r:[0,doodad.minRotation+random(x,z,4)*(doodad.maxRotation-doodad.minRotation),0],s:doodad.minScale+random(x,z,5)*(doodad.maxScale-doodad.minScale)});
 }
 return out;
}

// The synchronous wrapper is for offline inspection/tests. Riding uses the job.
export function groundDetailPlacements(...args){const iterator=groundDetailSteps(...args);let result;do{result=iterator.next();}while(!result.done);return result.value;}
export class GroundDetailJob{
 constructor(position,origin,sample,definitions,cache,renderRadius=GRASS_RADIUS,amount=100){this.iterator=groundDetailSteps({...position},{...origin},sample,definitions,cache,renderRadius,amount);this.done=false;this.placements=null;}
 step({budgetMs=2,maxCells=768,now=()=>performance.now()}={}){const start=now();for(let cells=0;cells<maxCells&&(cells===0||now()-start<budgetMs);cells++){const result=this.iterator.next();if(result.done){this.done=true;this.placements=result.value;return true;}}return this.done;}
}
