import {beachMoisture} from './beach-detail.js';

// First eight codes are shared with the prepared .land files. A separate
// priority determines which polygon wins, independent of source layer order.
export const Cover=Object.freeze({
  grass:1,farm:2,wood:3,scrub:4,rock:5,sand:6,water:7,urban:8,ocean:9,
  wetland:10,mud:11,swamp:12,saltmarsh:13,peat:14,gravel:15,ice:16,
  orchard:17,vineyard:18,heath:19,meadow:20,soil:21,paving:22,asphalt:23,
  dune:24,pool:25,reedbed:26,snow:27,quarry:28,salt:29,grassPitch:30
});
const C=Cover;
const priority=[
  [C.urban],[C.grass],[C.soil],[C.heath,C.scrub],[C.wood],
  [C.meadow],[C.farm],[C.orchard,C.vineyard],[C.quarry],[C.rock,C.salt],[C.sand],[C.dune,C.gravel],[C.ice,C.snow],
  [C.wetland],[C.mud,C.swamp,C.saltmarsh,C.peat,C.reedbed],[C.grassPitch],
  [C.paving,C.asphalt],[C.water,C.pool],[C.ocean]
].reduce((map,list,index)=>{for(const code of list)map[code]=index;return map;},{});
export function preferredCover(current,next){
  return (priority[next]??-1)>(priority[current]??-1)?next:current;
}
const classes={
  water:C.water,swimming_pool:C.pool,
  grass:C.grass,park:C.grass,garden:C.grass,flowerbed:C.grass,recreation_ground:C.grass,golf_course:C.grass,
  village_green:C.grass,cemetery:C.grass,grave_yard:C.grass,grassland:C.meadow,meadow:C.meadow,
  forest:C.wood,wood:C.wood,orchard:C.orchard,olive_grove:C.orchard,vineyard:C.vineyard,
  plant_nursery:C.farm,allotments:C.farm,farmland:C.farm,farm:C.farm,agriculture:C.farm,cropland:C.farm,pasture:C.meadow,scrub:C.scrub,shrubbery:C.scrub,heath:C.heath,
  bare_rock:C.rock,rock:C.rock,cliff:C.rock,scree:C.gravel,shingle:C.gravel,gravel:C.gravel,
  beach:C.sand,sand:C.sand,dune:C.dune,desert:C.sand,salt_pond:C.salt,salt_flat:C.salt,
  wetland:C.wetland,marsh:C.wetland,wet_meadow:C.wetland,mud:C.mud,mudflat:C.mud,tidalflat:C.mud,
  bog:C.peat,fen:C.peat,string_bog:C.peat,swamp:C.swamp,mangrove:C.swamp,
  reedbed:C.reedbed,saltmarsh:C.saltmarsh,salt_marsh:C.saltmarsh,
  glacier:C.ice,ice_shelf:C.ice,ice:C.ice,snow:C.snow,snowfield:C.snow,
  residential:C.urban,retail:C.urban,commercial:C.urban,industrial:C.urban,farmyard:C.urban,
  railway:C.gravel,quarry:C.quarry,construction:C.soil,brownfield:C.soil,landfill:C.soil,
  parking:C.asphalt,apron:C.asphalt,runway:C.asphalt,taxiway:C.asphalt,helipad:C.asphalt,
  pedestrian:C.paving,cycleway:C.asphalt,footway:C.paving
};
const surface={
  sand:C.sand,pebblestone:C.gravel,gravel:C.gravel,fine_gravel:C.gravel,compacted:C.gravel,
  grass:C.grassPitch,artificial_turf:C.grassPitch,clay:C.soil,dirt:C.soil,mud:C.mud,earth:C.soil,
  asphalt:C.asphalt,paved:C.paving,concrete:C.paving,paving_stones:C.paving,cobblestone:C.paving
};
export function coverCode(layer,t){
  const c=t.class;
  if(layer==='water')return c==='ocean'||c==='sea'?C.ocean:c==='swimming_pool'?C.pool:C.water;
  if(t.brunnel==='tunnel'||c==='bridge'||c==='pier'||c==='aerodrome')return 0;
  // A grass or soil surface inside a cultivated parcel is still a field.
  if(layer==='landuse'||layer==='landcover'){
    for(const key of [t.landuse,t.subclass,c]){
      const code=classes[key];
      if(code===C.orchard||code===C.vineyard||code===C.farm||code===C.meadow)return code;
    }
  }
  // A pitch can be sand, hard court or turf. Leave the substrate intact
  // when the surface is absent (e.g. beach volleyball at Venice).
  if(t.surface&&Object.hasOwn(surface,t.surface))return surface[t.surface];
  if(layer==='transportation'&&c!=='path')return 0;
  for(const key of [t.wetland,t.subclass,t.natural,t.landuse,t.leisure,c]){
    if(Object.hasOwn(classes,key))return classes[key];
  }
  return 0;
}
export function coverSound(code){
  switch(code){
    case C.sand:case C.dune:return 'sand';
    case C.wetland:case C.mud:case C.swamp:case C.peat:case C.saltmarsh:case C.reedbed:
    case C.farm:case C.soil:case C.orchard:case C.vineyard:return 'dirt';
    case C.rock:case C.salt:return 'stone';
    case C.quarry:case C.gravel:return 'gravel';
    case C.snow:case C.ice:return 'snow';
    case C.water:case C.ocean:case C.pool:return 'water';
    case C.asphalt:return 'road';
    case C.paving:return 'cobble';
    default:return 'grass';
  }
}

// Scan pixel centres with even-odd fill. Canvas antialiasing can manufacture
// unrelated class IDs at a boundary. Rings are in the same metre frame as roads.
export function rasterCover(zones,east,north,pixel,width){
  const out=new Uint8Array(width*width);
  for(const {rings,code} of zones.slice().sort((a,b)=>priority[a.code]-priority[b.code])){
    const rows=[];
    for(const ring of rings){
      let [ax,az]=ring.at(-1);
      for(const [bx,bz] of ring){
        const y0=(north-az)/pixel-.5,y1=(north-bz)/pixel-.5;
        const stop=Math.min(width,Math.ceil(Math.max(y0,y1)));
        for(let j=Math.max(0,Math.ceil(Math.min(y0,y1)));j<stop;j++){
          const x=ax+(bx-ax)*(j-y0)/(y1-y0);
          (rows[j]??=[]).push(Math.min(width,Math.max(0,Math.ceil((east-x)/pixel-.5))));
        }
        ax=bx;az=bz;
      }
    }
    rows.forEach((xs,j)=>{
      xs.sort((a,b)=>a-b);
      for(let i=1;i<xs.length;i+=2)out.fill(code,j*width+xs[i-1],j*width+xs[i]);
    });
  }
  return out;
}

export const coverSize=256;
// Soft exposed-rock margins, in real metres, independent of elevation/LOD.
// The original class byte remains untouched for vegetation and ride physics.
export const ROCK_FEATHER_METRES=30;
export const COVER_PADDING_METRES=ROCK_FEATHER_METRES+8;
const rockFeatherGround=c=>c===0||c===C.rock||c===C.grass||c===C.meadow||c===C.soil||c===C.wood||c===C.scrub||c===C.heath;
const sand=c=>c===C.sand||c===C.dune;
const water=c=>c===C.ocean||c===C.water||c===C.pool;

// Paved polygons often occupy a hole cut out of the land cover. Carry
// material from each bank into the cutout before filtering. The road paint
// still determines the exact paved area. Never grow the beach across a park.
function underPavement(mask,paved,stride){
  const adjacent=[-1,1,-stride,stride,-stride-1,-stride+1,stride-1,stride+1];
  const next=mask.slice();
  for(let pass=0;pass<2;pass++){
    for(let i=stride+1;i<mask.length-stride-1;i++){
      if(water(mask[i])||i%stride===0||i%stride===stride-1)continue;
      if(!paved[i]){
        // Independently simplified OSM lines can leave an unclassified
        // sliver between path and beach. Only close gaps touching paving.
        if(mask[i]||pass||!adjacent.some(d=>paved[i+d]))continue;
      }
      for(const delta of adjacent){
        const code=mask[i+delta];
        if((pass||!paved[i+delta])&&code&&!water(code))next[i]=preferredCover(next[i],code);
      }
    }
    mask.set(next);
  }
}

// Chamfer distance in pixels, measured from the nearest cell of a class.
// Two passes keep this linear even on long, winding beaches.
function distances(mask,stride,source){
  const d=Float32Array.from(mask,c=>source(c)?0:1000);
  for(const s of [1,-1]){
    for(let j=0;j<d.length;j++){
      const i=s===1?j:d.length-1-j;
      if(!d[i])continue;
      const left=i%stride!==(s===1?0:stride-1),above=i-s*stride;
      if(left)d[i]=Math.min(d[i],d[i-s]+1);
      if(above<0||above>=d.length)continue;
      d[i]=Math.min(d[i],d[above]+1);
      if(left)d[i]=Math.min(d[i],d[above-s]+Math.SQRT2);
      if(i%stride!==(s===1?stride-1:0))d[i]=Math.min(d[i],d[above+s]+Math.SQRT2);
    }
  }
  return d;
}
function smooth(a,b,x){
  const t=Math.max(0,Math.min(1,(x-a)/(b-a)));
  return t*t*(3-2*t);
}

// Live DEMs use mean sea level. Form a continuous beach across the OSM
// coastline, where the DEM often jumps straight to a flat zero. Heights
// are in metres here, then converted back to the terrain's world units.
function shoreProfile(grid,mask,stride,at,pixel,metres,east,north){
  const toSea=distances(mask,stride,c=>c===C.ocean);
  const toLand=distances(mask,stride,c=>c!==C.ocean);
  const beach=mask.includes(C.sand)||mask.includes(C.dune);
  const toSand=beach?distances(mask,stride,sand):null;
  const signed=i=>mask[i]===C.ocean ? .5-toLand[i]:toSea[i]-.5;
  for(let y=0;y<=64;y++)for(let x=0;x<=64;x++){
    const i=at(4*x,4*y),k=y*65+x;
    const d=(signed(i)+signed(i-1)+signed(i-stride)+signed(i-stride-1))*pixel*.25;
    const h=grid.values[k]*metres;
    if(d>=24)continue;
    let profile=h;
    if(d<0)profile=Math.min(h,-Math.min(5,-d*.21));
    if(beach){
      const offset=Math.min(toSand[i],toSand[i-1],toSand[i-stride],toSand[i-stride-1])*pixel;
      // Preserve cliffs and embankments. Blend back into the measured
      // terrain inland, and into deeper water beyond the surf.
      const weight=(1-smooth(8,24,Math.abs(d)))*(1-smooth(4,13,offset+Math.min(0,d)))*
        (1-smooth(3,8,h));
      profile+=(d*.075-profile)*weight;
    }
    grid.values[k]=profile/metres;
  }
  if(!beach)return;
  const n=coverSize;
  grid.damp=new Uint8Array(n*n);
  grid.surf=new Uint8Array(n*n);
  for(let y=-1;y<=n;y++)for(let x=-1;x<=n;x++){
    const i=at(x,y),c=mask[i],k=(y+1)*(n+2)+x+1;
    const onBeach=sand(c);
    // Keep wet sand visible through shallow, transparent water. The
    // authoritative ocean polygon remains intact for physics and sound.
    if(c===C.ocean&&toSand[i]*pixel<=15){
      grid.materials[2*k]=C.sand;
      grid.materials[2*k+1]=255;
    }
    if(!onBeach)continue;
    const wet=Math.round(255*beachMoisture((toSea[i]-.5)*pixel,east-(x+.5)*pixel,north-(y+.5)*pixel));
    grid.materials[2*k+1]=wet;
    if(x<0||y<0||x>=n||y>=n)continue;
    grid.damp[y*n+x]=wet;
    if(toSea[i]*pixel<=7)grid.surf[y*n+x]=1;
  }
}

export function mapCover(grid,zones,east,north,size,metres){
  const n=coverSize,pixel=size/n,pad=Math.ceil(COVER_PADDING_METRES/pixel)+2,stride=n+2*pad;
  const hard=z=>z.code===C.paving||z.code===C.asphalt;
  const paths=grid.hardscape=zones.filter(hard);
  const raster=list=>rasterCover(list,east+pad*pixel,north+pad*pixel,pixel,stride);
  const mask=raster(zones.filter(z=>!hard(z)));
  const at=(x,y)=>(y+pad)*stride+x+pad;
  if(paths.length)underPavement(mask,raster(paths),stride);
  const cover=grid.cover=new Uint8Array(n*n);
  for(let y=0;y<n;y++)cover.set(mask.subarray(at(0,y),at(n,y)),y*n);
  grid.land=Uint8Array.from({length:4096},(_,i)=>cover[(4*(i>>6)+2)*n+4*(i%64)+2]);
  if(paths.length){
    const paved=rasterCover(paths,east,north,size/64,64);
    for(let i=0;i<4096;i++)if(paved[i]&&!water(grid.land[i]))grid.land[i]=paved[i];
  }
  // Reserve a small visual-only softness guard around real mapped features.
  // Compute from the padded polygon raster, so the guard agrees across tiles.
  // This is discarded after the ecology fallback has been encoded.
  if(mask.includes(0)&&mask.some(c=>c!==0)){
    const toMapped=distances(mask,stride,c=>c!==0);
    grid.ecologyMargin=new Uint8Array((n+2)**2);
    for(let y=-1;y<=n;y++)for(let x=-1;x<=n;x++)
      grid.ecologyMargin[(y+1)*(n+2)+x+1]=Math.round(7*smooth(2,6,toMapped[at(x,y)]));
  }
  // One sample beyond every edge makes the four filtered neighbours
  // identical on either side of a tile boundary.
  grid.materials=new Uint8Array((n+2)**2*2);
  for(let y=-1;y<=n;y++)for(let x=-1;x<=n;x++)
    grid.materials[2*((y+1)*(n+2)+x+1)]=mask[at(x,y)];
  // Encode the signed distance to the rock boundary in the existing spare
  // green byte of natural cover cells. The padded polygon raster supplies
  // the same neighbours on both sides of every tile seam; beaches and crops
  // retain their own metadata. No extra texture, or per-frame filtering.
  grid.rockFeather=mask.includes(C.rock);
  if(grid.rockFeather){
    const toRock=distances(mask,stride,c=>c===C.rock);
    const toGround=distances(mask,stride,c=>c!==C.rock);
    for(let y=-1;y<=n;y++)for(let x=-1;x<=n;x++){
      const i=at(x,y),c=mask[i];
      if(!rockFeatherGround(c))continue;
      const signed=(c===C.rock?toGround[i]-.5:.5-toRock[i])*pixel;
      grid.materials[2*((y+1)*(n+2)+x+1)+1]=Math.round(255*smooth(-ROCK_FEATHER_METRES,ROCK_FEATHER_METRES,signed));
    }
  }
  grid.hasOcean=cover.includes(C.ocean);
  if(mask.includes(C.ocean))shoreProfile(grid,mask,stride,at,pixel,metres,east,north);
  grid.hasSurf=!!grid.surf?.includes(1);
}

// Late OSM snow polygons alter only the land-class byte, not the DEM,
// road mask, portal heights or other surface metadata.
export function applySnowZones(grid,zones,east,north,size){
  const n=coverSize,pixel=size/n,stride=n+2;
  const snow=zones.filter(z=>z.code===C.snow||z.code===C.ice);
  if(!snow.length||!grid.materials||!grid.cover||!grid.land)return false;
  const mask=rasterCover(snow,east+pixel,north+pixel,pixel,stride);
  let changed=false;
  for(let j=0;j<stride;j++)for(let i=0;i<stride;i++){
    const k=j*stride+i,code=mask[k],old=grid.materials[k*2];
    if(!code||code===old||preferredCover(old,code)!==code)continue;
    grid.materials[k*2]=code;
    if(i>0&&i<=n&&j>0&&j<=n)grid.cover[(j-1)*n+i-1]=code;
    changed=true;
  }
  if(changed){
    for(let i=0;i<4096;i++){
      const code=grid.cover[(4*(i>>6)+2)*n+4*(i%64)+2];
      if(code===C.snow||code===C.ice)grid.land[i]=code;
    }
    grid.updateSnowMaterials?.();
  }
  return changed;
}
