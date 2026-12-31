import {worldUnits} from './units.js?v=0.1.0-alpha.3-outland';
export const CREATURE_TILE_SIZE=1600/3;
export const renderableCreature=appearance=>Boolean(appearance)&&(!appearance.extra||Array.isArray(appearance.visibleGeosets));
export function outdoorOutfitFiles({creatureBuild,spawns,outfits}){
 const files={};
 const add=(id,kind)=>{if(id)files[id]={kind,build:creatureBuild,maxBytes:kind==='model'?32*1024*1024:8*1024*1024};};
 for(const outfit of outfits?Object.values(outfits):Object.values(spawns).map(review=>review.outfit)){
  add(outfit.hairTexture,'texture');
  add(outfit.furTexture,'texture');
  for(const item of outfit.equipment||[]){
   add(item.model,'model');
   add(item.skin,'skin');
   add(item.texture,'texture');
  }
 }
 return files;
}
export function nearbyCreatureTiles(map,x,z){const tx=Math.floor(32-x/CREATURE_TILE_SIZE),tz=Math.floor(32-z/CREATURE_TILE_SIZE),out=[];for(let dz=-1;dz<=1;dz++)for(let dx=-1;dx<=1;dx++)out.push(`${map}/${tx+dx}/${tz+dz}`);return out;}
export function spawnIdentity(row,catalog){const seed=row[0]>>>0,entry=row[1][seed%row[1].length],template=catalog.templates[entry];if(!template?.displays.length)return null;const display=row[10]||template.displays[seed%template.displays.length],appearance=catalog.appearances[display];if(!appearance)return null;return{entry,template,display,appearance};}
export function spawnsOverlap(a,b){
 return Math.abs(a.y-b.y)<worldUnits(1.1)&&Math.hypot(a.x-b.x,a.z-b.z)<worldUnits(.7);
}
export function creatureCandidates(tiles,catalog,x,z,radius,{fallbackOutfit=null}={}){
 const out=[],range=worldUnits(radius);
 for(const tile of tiles)for(const row of tile.spawns||[]){
  if(row[8]||catalog.inactivePools?.[row[0]])continue;
  const distance=Math.hypot(row[2]-x,row[4]-z);
  if(distance>range)continue;
  const identity=spawnIdentity(row,catalog);
  if(!identity)continue;
  const review=catalog.outdoorSpawns?.[row[0]];
  const reviewed=Boolean(review&&review.tile===tile.key&&review.entry===identity.entry&&review.display===identity.display&&
   row[7]===0&&review.position?.length===3&&review.position.every((coordinate,index)=>coordinate===row[index+2])&&
   identity.appearance.bakeTexture&&review.outfit?.visibleGeosets?.includes(0));
  const native=catalog.outdoorHumanoids?.spawns[row[0]];
  let outfit=reviewed?review.outfit:null;
  if(!outfit&&native&&(row[7]===0||identity.template.npcFlags&8)&&identity.appearance.bakeTexture){
   const [key,entry,display,x,y,z]=native;
   if(key===tile.key&&entry===identity.entry&&display===identity.display&&x===row[2]&&y===row[3]&&z===row[4])outfit=catalog.outdoorHumanoids.outfits[display];
  }
  outfit??=fallbackOutfit;
  let appearance=outfit?{...identity.appearance,...outfit}:identity.appearance;
  const equipmentId=catalog.equipment?(row[11]>=0?row[11]:identity.template.equipment??0):undefined;
  if(equipmentId!==undefined)appearance={...appearance,equipment:[...(appearance.equipment??[]),...(catalog.equipment[equipmentId]??[])]};
  if(renderableCreature(appearance))out.push({row,...identity,appearance,equipmentId,reviewed,distance,flightMaster:Boolean(identity.template.npcFlags&8)});
 }
 const priority=(a,b)=>Number(b.flightMaster)-Number(a.flightMaster)||Number(b.reviewed)-Number(a.reviewed);
 out.sort((a,b)=>priority(a,b)||a.row[0]-b.row[0]);
 const positions=[],unique=[];
 for(const candidate of out){
  const [, ,x,y,z]=candidate.row,position={x,y,z};
  if(positions.some(other=>spawnsOverlap(position,other)))continue;
  positions.push(position);
  unique.push(candidate);
 }
 return unique.sort((a,b)=>priority(a,b)||a.distance-b.distance||a.row[0]-b.row[0]);
}
export function originalSpawnPlacement(row,{origin,floor,water,blocked=()=>false,outdoors=()=>true},template){const x=row[2]-origin.x,z=row[4]-origin.z;if(!outdoors(x,row[3],z))return null;const y=floor(x,z,row[3]);if(!Number.isFinite(y)||Math.abs(y-row[3])>worldUnits(2)||blocked(x,y,z)||!outdoors(x,y,z))return null;const liquid=water(x,z);if(liquid&&liquid.height-y>worldUnits(.1)&&!(template.inhabit&2))return null;return{x:row[2],y,z:row[4],heading:Math.PI+row[5]};}
export function spawnWanderPosition(motion,dt,{origin,floor,water,blocked=()=>false,outdoors=()=>true}){const p=motion.position,step=worldUnits(motion.speed)*dt,x=p.x-Math.sin(motion.heading)*step,z=p.z-Math.cos(motion.heading)*step;if(Math.hypot(x-motion.home.x,z-motion.home.z)>motion.radius)return null;const lx=x-origin.x,lz=z-origin.z,y=floor(lx,lz,p.y);if(!Number.isFinite(y)||Math.abs(y-p.y)>worldUnits(.25)||blocked(lx,y,lz)||!outdoors(lx,y,lz))return null;const liquid=water(lx,lz);if(liquid&&liquid.height-y>worldUnits(.1))return null;return{x,y,z};}
export function updateSpawnMotion(motion,now,samples){const dt=Math.min(.2,Math.max(0,(now-motion.last)/1000));motion.last=now;if(!motion.radius)return'idle';if(now>=motion.until){motion.state=motion.state==='idle'?'walk':'idle';motion.until=now+(motion.state==='idle'?5000+(motion.seed%10000):2000+(motion.seed%1000));motion.seed=(Math.imul(motion.seed,1664525)+1013904223)>>>0;motion.heading=motion.seed/4294967296*Math.PI*2;}if(motion.state==='walk'){const next=spawnWanderPosition(motion,dt,samples);if(next)motion.position=next;else{motion.state='idle';motion.until=now+5000;}}return motion.state;}
