import {Cover as C} from './earth-cover.js?v=ground-parallax-safe1';
import {inside,plantMeta,metres,vegetationKind} from './osm-detail.js?v=building-gen1';
import {forestLeafType,speciesName,coniferForm,broadleafForm} from './tree-species.js';

const isStand=z=>z.code===C.wood||z.t?.natural==='wood'||z.t?.landuse==='forest';
const hasTags=z=>forestLeafType(z.t)||speciesName(z.t)||z.t?.leaf_cycle||z.t?.height||z.t?.old_growth||z.t?.forest_type;
// Detail beats simplified vector footprints, even if a vector tile overlaps
// the edge of a detailed polygon. Only add genuinely tagged vector forests.
export function mergeVegetationZones(detail=[],vectors=[]){
  return [...detail,...vectors.filter(z=>isStand(z)&&hasTags(z)&&!detail.includes(z)).map(z=>({...z,vectorStand:true}))];
}
const compiled=new WeakMap();
function stands(zones){
  if(!zones)return [];
  if(!compiled.has(zones)){
    const area=z=>(z.bounds[2]-z.bounds[0])*(z.bounds[3]-z.bounds[1]);
    compiled.set(zones,zones.filter(z=>isStand(z)&&hasTags(z)&&z.rings?.length).sort((a,b)=>Number(!!a.vectorStand)-Number(!!b.vectorStand)||area(a)-area(b)));
  }
  return compiled.get(zones);
}
export function standTagsAt(zones,x,z){
  return stands(zones).find(({bounds:[l,b,r,t],rings})=>x>=l&&x<=r&&z>=b&&z<=t&&inside([x,z],rings[0])&&!rings.slice(1).some(h=>inside([x,z],h)))?.t;
}
// All tree renderers, including legacy placeholders and distant impostors,
// resolve against the latest polygon metadata rather than stale placement.
// Explicitly mapped individuals and orchards retain their own tags and height.
export function forestTreeSite(point,grid,cover){
  const [x,z,y,h,kind=0,inferred,exposed,meta]=point;
  if((cover!==C.wood&&cover!==0&&cover!==undefined)||!(coniferForm(kind)||broadleafForm(kind))||kind===13&&h<4||meta?.orchard)return point;
  if((meta?.individual||meta?.surveyed||inferred===false)&&(meta?.species||meta?.leafType))return point;
  const tags=standTagsAt(grid.vegetationZones,x,z);
  if(!tags)return point;
  const derived=plantMeta(tags),individual=meta?.individual||meta?.surveyed||inferred===false;
  const height=individual?h:metres(tags.height)??h;
  return [x,z,y,height,vegetationKind(tags)??kind,inferred,exposed,{...meta,...derived,mapped:individual?meta?.mapped:derived.mapped,individual,surveyed:meta?.surveyed,heightKnown:individual?meta?.heightKnown:derived.heightKnown,crown:meta?.crown??derived.crown}];
}
