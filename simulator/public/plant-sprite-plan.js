import {boundedPlantHeight} from './plant-size.js?v=ground-parallax-safe1';
import {Cover as C} from './earth-cover.js?v=ground-parallax-safe1';
import {treeClimate} from './tree-habitat.js?v=regional-landscape1';
import {plantPages} from './plant-sprite-catalog.js?v=flora2';
import {procPlantPages} from './proctree-catalog.js';
import {procRegion,procLocalTags} from './proctree-habitats.js';
import {extraAccent,extraVariant,isExtraFamily} from './proctree-extra-plan.js?v=ground-parallax-safe1';

// Treat the filenames as visual archetypes, not verified botanical species.
// Climate + land cover always win over the fantasy asset's source zone.
export const plantTileLimit=2100;
export const sproutDistances=Object.freeze({small:[115,220],shrub:[200,360],tall:[275,480]});
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export function plantHash(x,z,salt=0){let a=(Math.imul(Math.floor(x),73856093)^Math.imul(Math.floor(z),19349663)^Math.imul(salt+1,83492791))>>>0;a=Math.imul(a^(a>>>16),0x7feb352d);a=Math.imul(a^(a>>>15),0x846ca68b);return ((a^(a>>>16))>>>0)/4294967296;}
export function plantProfile(grid,island=false){
  const {latitude:lat,longitude:lon}=grid,p=treeClimate(grid,island);
  const dry=p.zone==='dry'||p.zone==='mediterranean';
  const warm=dry||p.zone==='tropical';
  // Deliberately conservative approximation, not a worldwide cactus range.
  const sonoran=Number.isFinite(lat)&&lat>=26.2&&lat<=34.4&&lon>=-115.4&&lon<=-108.4;
  const americanDry=Number.isFinite(lat)&&lat>=22&&lat<=37&&lon>=-118&&lon<=-101;
  return {...p,latitude:lat,longitude:lon,localTags:procLocalTags(lat,lon),dry,warm,sonoran,americanDry,plantRegion:procRegion(lat,lon),regionX:Number.isFinite(lon)?Math.floor(lon*2):0,regionZ:Number.isFinite(lat)?Math.floor(lat*2):0};
}
const families=new Map();
for(const [page,p] of Object.entries(plantPages))p.entries.forEach((v,layer)=>{
  const list=families.get(v.family)??[];list.push({...v,page,layer});families.set(v.family,list);
});
const procFamilies=new Map();
for(const [page,p] of Object.entries(procPlantPages))p.entries.forEach((v,layer)=>{
  const list=procFamilies.get(v.family)??[];list.push({...v,page,layer});procFamilies.set(v.family,list);
});
// A region uses at most two of each family's assets. Geographic variety comes
// from palette selection, not additional materials or random native requests.
export function plantVariant(family,p,x,z,info={}){
  if(p.procPlants){const live=extraVariant(family,p,x,z,info);if(live)return live;}
  const generated=p.procPlants?procFamilies.get(family):null;
  const regional=generated?.filter(a=>!p.plantRegion||a.regions?.includes(p.plantRegion));
  const habitat=regional?.filter(a=>a.habitats?.includes(p.zone));
  const list=habitat?.length?habitat:regional?.length?regional:families.get(family);
  if(!list?.length)return null;
  const seed=Math.floor(plantHash(p.regionX,p.regionZ,family.length)*list.length);
  const next=(seed+Math.max(1,Math.floor(list.length/2)))%list.length;
  return list[plantHash(x*3,z*3,11)<.24?next:seed];
}
// [family, minimum height, maximum height, relative weight, colour-preserve]
const choose=(rows,r)=>{const total=rows.reduce((n,a)=>n+a[3],0);let q=r*total;for(const row of rows){q-=row[3];if(q<0)return row;}return rows.at(-1);};
const waterLand=new Set([C.wetland,C.reedbed,C.swamp,C.peat,C.saltmarsh]);
const fertile=new Set([C.wood,C.scrub,C.heath,C.meadow,C.grass,C.orchard]);
export function plantHabitat(cover,p,{elevation=0,green=-1,nearWater=false,garden=false,shrub=false,reed=false}={}){
  if(!Number.isFinite(elevation)||elevation>p.limit+360||[C.water,C.ocean,C.pool,C.farm,C.vineyard,C.asphalt,C.paving,C.ice,C.snow,C.salt,C.grassPitch,C.mud].includes(cover))return null;
  const alpine=elevation>p.limit-180;
  if(garden&&!alpine){const rows=[['flower',.23,.57,6,1],['leafy',.45,.95,2],['grass',.3,.65,2]];if(p.warm)rows.push(['aloe',.35,.8,2],['succulent',.4,1.05,1],['oasisflower',.4,.85,1,1]);return {chance:.65,rows};}
  if(reed||waterLand.has(cover)||nearWater&&fertile.has(cover)){
    const salt=cover===C.saltmarsh,peat=cover===C.peat;
    if(shrub)return {chance:1,rows:[['willow',.7,1.8,5],['leafy',.5,1.4,2]]};
    const rows=salt?[['dune',.38,.85,4],['grass',.35,.75,3]]:peat?[['moss',.12,.32,4],['willow',.4,.9,2],['grass',.22,.55,2]]:[['cattail',.85,1.95,6],['willow',.48,1.25,2],['grass',.45,.8,2]];
    if(p.warm&&!salt&&!peat)rows.push(['oasisgrass',.45,.95,2],['oasisbush',.55,1.4,1]);
    return {chance:reed?1:.32,rows};
  }
  if(cover===C.dune||cover===C.sand){
    // Never paint dense grass over bare beach sand or active desert dunes.
    if(cover===C.sand&&green<.13&&!p.americanDry&&!p.dry)return null;
    const rows=[['dune',.35,.95,4],['dunedry',.45,.95,3]];
    if(p.dry&&cover===C.sand){rows.push(['dryshrub',.45,1.3,1]);if(p.americanDry&&elevation<1900)rows.push(['ball',.25,.78,1],['prickly',.5,1.45,2]);if(p.sonoran&&elevation<1450)rows.push(['saguaro',2,5.4,1],['spiked',.8,1.85,.7]);}
    return {chance:cover===C.dune?.25:green>.18?.085:.027,rows};
  }
  if(!fertile.has(cover)&&!(p.dry&&(cover===0||cover===C.rock||cover===C.gravel)&&green>.05))return null;
  if(alpine){if(shrub)return {chance:.7,rows:[['willow',.25,.7,3],['birch',.3,.7,2],['thorn',.2,.55,1]]};return {chance:.11,rows:[['grass',.13,.37,4],['flower',.13,.31,2,1],['moss',.1,.24,2],['wildwheat',.28,.53,1]]};}
  if(cover===C.wood){
    const rows=shrub?[['leafy',.65,1.6,4],['thorn',.6,1.35,3],['birch',.9,1.9,1],['willow',.55,1.2,1]]:[['leafy',.28,.65,3],['thorn',.34,.83,2],['moss',.1,.28,2],['ivy',.38,.7,1],['grass',.25,.5,2],['flower',.18,.4,.5,1]];
    if(p.warm)rows.push(['fern',.32,.82,2],['oasisbush',.55,1.35,1]);
    return {chance:shrub?1:.145,rows};
  }
  if(p.dry&&(cover===C.scrub||cover===C.heath||cover===C.rock||cover===C.gravel||cover===0||shrub)){
    const rows=[['sprig',.65,1.75,4],['dryshrub',.55,1.8,4],['flowerbush',.35,.85,1]];
    if(!shrub)rows.push(['desertflower',.3,.8,2,1],['dunedry',.3,.65,3],['aloe',.32,.85,.85],['succulent',.35,.95,.6]);
    if(elevation<950&&p.zone==='mediterranean')rows.push(['prickly',.55,1.5,.65]);
    if(p.americanDry&&elevation<1900)rows.push(['ball',.28,.95,.75],['prickly',.55,1.65,2]);
    if(p.sonoran&&elevation<1450&&!shrub)rows.push(['saguaro',2,5.5,1.2],['spiked',.65,1.7,.65]);
    return {chance:shrub?1:cover===0?.045:.19,rows};
  }
  if(shrub||cover===C.scrub||cover===C.heath){
    const rows=[['leafy',.55,1.3,3],['willow',.65,1.65,2],['thorn',.4,1.1,4],['birch',.85,1.75,1]];
    if(!shrub)rows.push(['moss',.1,.3,1],['wildwheat',.35,.65,1],['flower',.2,.45,1,1]);
    return {chance:shrub?1:.18,rows};
  }
  const rows=[['grass',.32,.7,5],['wildwheat',.35,.85,3],['flower',.18,.53,cover===C.meadow?4:1,1]];
  if(p.warm)rows.push(['oasisgrass',.4,.85,.6]);
  return {chance:cover===C.meadow?.22:cover===C.orchard?.10:.075,rows};
}
export function choosePlant(cover,p,x,z,info={}){
  if((cover===C.sand||cover===C.dune)&&info.beachMoisture>.05)return null;
  if(p.procPlants){const extra=extraAccent(cover,p,x,z,info);if(extra)return extra;}
  const habitat=plantHabitat(cover,p,info);if(!habitat)return null;
  // Correlated natural patches rather than isolated random dots everywhere.
  const patches=.7+.65*plantHash(x/25,z/25,17);
  if(!info.shrub&&!info.reed&&plantHash(x*10,z*10,3)>habitat.chance*patches*(info.green<0?1:clamp(.65+info.green,.65,1.35)))return null;
  const rows=habitat.rows.filter(a=>families.has(a[0])||p.procPlants&&isExtraFamily(a[0]));if(!rows.length)return null;
  const [family,min,max,,flower]=choose(rows,plantHash(x*7,z*7,4));
  const asset=plantVariant(family,p,x,z,{...info,cover});if(!asset)return null;
  const intended=asset.spec?clamp((Number(asset.spec.height)||min)*(.85+.3*plantHash(x*8,z*8,5)),min*.7,max*1.35):min+(max-min)*plantHash(x*8,z*8,5);
  const height=boundedPlantHeight(asset,family,intended);
  return {asset,family,height,flower:!!flower||family==='flowerbush',band:height>2.2?'tall':height>.8?'shrub':'small'};
}
export function spriteSiteKey(point){return `${Math.round(point[0]*10)}/${Math.round(point[1]*10)}/${point[4]}`;}
