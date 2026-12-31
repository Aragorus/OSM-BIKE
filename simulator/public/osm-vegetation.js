import {embeddedRockBase} from './embedded-rock.js?v=ground-parallax-safe1';
import {TILE_SIZE} from './adt.js?v=river3';
import {METRES_PER_WORLD_UNIT as M} from './units.js';

// FileDataID references only. The existing WorldObjects catalogue supplies the
// skin and each material's own BLP. Run npm run check:vegetation after a build.
export const trees={
  alpineFir:[195901,201514,202001,202003,203580,203588,203590,203591,203619,203979,203983],
  islandFir:[253347,253348,189923,203588,203590],
  deciduous:[189927,189928,189930,190121,190124,190126,203547],
  islandWood:[1006138,1042640],
  islandScrub:[1083619,1083620,1119680,1121470],
  oak:[190121,190124,189927],
  grove:[983876,1089574,1093329,1095303,1095304,1095306],
  // Rounded crown substitutes for olive trees when the build lacks Azsuna.
  groveProxy:[189930,189927],
  rounded:[189927,189928,190121,983876,1093329],
  lowland:[189697,189698,189700,303863,303864],
  alpine:[203299,203565,203969,189698],
  dry:[1083619,1083620,1110150,1110151,202906,202908,190566],
  palm:[201800,201801,201802],
  marsh:[326437],
  vine:[189953],
  cypress:[1087459,1087460]
};

export const rockTypes={coast:[1120480,1120481],forest:[1119857,1119860],stone:[980743,980745]};
export function rockPlacement(models,{x,y,z,kind,radius},id){
  const pool=rockTypes[kind],file=pool[Math.floor(Math.abs(x*13+z*17))%pool.length];
  const b=models[file]?.bounds;
  if(!b)return null;
  const scale=radius/Math.hypot(Math.max(-b[0],b[3]),Math.max(-b[1],b[4]));
  // Embed half the mesh's actual height, including off-centre model pivots.
  const base=embeddedRockBase(y,b[2],b[5],scale);
  return {type:'m2',id:'osm-rock-'+id,file,noCollision:true,s:scale/M,r:[0,x*31%360,0],
    p:[32*TILE_SIZE-x/M,base/M,32*TILE_SIZE-z/M],hillsideFade:[185,300]};
}

// Use a single distance band per model, including where palettes overlap.
const small=[195,310],canopy=[300,450],standard=[220,250];
export function nativeRange(kind){
  return kind===2||kind===8?small:kind===1||kind===3||kind===6||kind===7?canopy:standard;
}
export function streamedCover(kind){return nativeRange(kind)!==standard;}

export function vegetationChoices(models,island){
  const valid=ids=>ids.filter(id=>{
    const m=models[id];
    return m?.vegetation&&m.type==='m2'&&m.skin&&m.textures?.length&&m.bounds?.[5]>m.bounds[2];
  });
  const kinds=[island?trees.islandFir:trees.alpineFir,island?trees.oak:trees.deciduous,
    trees.lowland,trees.grove,trees.palm,trees.vine,trees.rounded,trees.cypress,trees.marsh].map(valid);
  if(island){
    kinds[1].push(...valid(trees.islandWood));
    kinds[2].push(...valid(trees.islandScrub));
  }
  if(!kinds[3].length)kinds[3]=valid(trees.groveProxy);
  const dry=valid(trees.dry),alpine=valid(trees.alpine);
  return ({broad,y,h,exposed})=>{
    if(broad===2){
      if(island&&(exposed||h<1.6)&&dry.length)return dry;
      if(!island&&y>1100&&alpine.length)return alpine;
    }
    return kinds[broad];
  };
}

// Select one available mesh per role across the entire climate region.
// Special mapped orchard, cypress, vine and marsh roles retain their identity.
export function regionalVegetationChoices(models,island=false){
  const valid=id=>{
    const m=models[id];
    return m?.vegetation&&m.type==='m2'&&m.skin&&m.textures?.length&&m.bounds?.[5]>m.bounds[2];
  };
  const pick=(...pools)=>pools.flat().find(valid);
  const regions={
    mediterranean:[trees.islandFir,trees.oak,trees.islandScrub],
    temperate:[trees.alpineFir,trees.deciduous,trees.lowland],
    boreal:[[203580,...trees.alpineFir],[203547,...trees.deciduous],trees.alpine],
    tropical:[trees.islandFir,trees.islandWood,trees.lowland],
    dry:[trees.islandFir,trees.rounded,trees.dry]
  };
  const palettes=new Map(Object.entries(regions).map(([zone,[fir,leaf,shrub]])=>{
    const broad=pick(leaf,trees.deciduous);
    return [zone,[pick(fir,trees.alpineFir),broad,pick(shrub,trees.lowland),
      pick(trees.grove,trees.groveProxy),pick(trees.palm),pick(trees.vine),
      broad,pick(trees.cypress),pick(trees.marsh)]];
  }));
  return site=>palettes.get(site.climate??(island?'mediterranean':'temperate'))?.[site.broad];
}
