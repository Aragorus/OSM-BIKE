import {ecologySources,applyEcology,inferredPlantingKind} from './ecology-data.js?v=naturalblend1';
import {SpatialIndex} from './osm-index.js';
import {roadTexture,terrainRoadTexture,roadWearLevel} from './local-ground.js?v=ground-parallax-safe1';
import {inside,roadMatch,surfaceKind,surfaceRoughness} from './osm-detail.js?v=building-gen1';
import {buildingEnvironment} from './building-generator.js?v=shore-path1';
import {earthRoadWidths} from './building-road-clearance.js?v=building-gen1';
import {smallBuilding} from './building-context.js?v=building-gen1';
import {parkingRoads} from './parking-access.js?v=building-gen1';
import {business} from './storefront-plan.js?v=streetscape3';
import {preloadSources} from './osm-distance.js?v=circle1';
import {detailHeights} from './terrain-detail.js?v=range30k1';
import {retainImagery} from './terrain-colour.js?v=ortho1';
import {reliefAxis,overviewArea,overviewGrid,backdropSource,distantBackdropSource,VIEW_RANGE} from './relief-overview.js?v=range30k1';
import {MapDataLoader} from './map-data-cache.js?v=regional-landscape1';
import {waterwayZones,inlandLiquids} from './osm-water.js?v=shore-path1';
import {vegetationZone,summitRelief,clipSegment} from './osm-world.js?v=facade-paving1';
import {vegetationKind,plantMeta,metres,hiddenRail,buildingAttributes} from './osm-detail.js?v=building-gen1';
import {Cover as C,coverCode,mapCover,rasterCover,applySnowZones,COVER_PADDING_METRES} from './earth-cover.js?v=naturalblend1';
import {satelliteSource} from './satellite.js?v=regional-landscape1';
import {roadDetails} from './road-details.js?v=regional-landscape1';
import {bridgeAt,bridgeSurvey} from './live-bridges.js?v=normal-only1';
import {elevationSource} from './live-elevation.js?v=mapcache1';
import {Pbf,VectorTile} from './vendor/geo.js';
import {METRES_PER_WORLD_UNIT as M} from './units.js';
import {TILE_SIZE} from './adt.js?v=river3';
import {DOLOMITES_ID,decodeGrid} from './dolomites-grid.js';
import {bindClearance,roadMargin,structureSegmentKey} from './live-roads.js?v=structure-continuity1';
import {structureProfileSource,sourceTileKeys} from './bridge-profile-source.js?v=structure-continuity1';
import {streetQueue} from './street-queue.js?v=structure-continuity1';
import {roadWindow} from './street-build.js?v=structure-continuity1';
import {earthFrame,trackRoute} from './earth-track.js?v=router1';
import {loadDolomitesTextures} from './dolomites-textures.js?v=naturalblend1';
import {orchardSites} from './proctree-orchards.js?v=building-gen1';
import {forestLeafType} from './tree-species.js';
import {mergeVegetationZones} from './forest-stands.js?v=building-gen1';

const size=TILE_SIZE*M,step=size/64;
const plantDensity={[C.wood]:.42,[C.scrub]:.42,[C.heath]:.14,[C.reedbed]:.59,
  [C.wetland]:.34,[C.saltmarsh]:.22,[C.peat]:.07,[C.swamp]:.32,[C.orchard]:.58,[C.vineyard]:.62};
const widths=earthRoadWidths;
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b));
function memo(limit,load){
  const cache=new Map();
  return key=>{
    let result=cache.get(key);
    if(result)cache.delete(key);
    else result=load(key).catch(e=>{cache.delete(key);throw e;});
    cache.set(key,result);
    if(cache.size>limit)cache.delete(cache.keys().next().value);
    return result;
  };
}

async function get(url,signal,allowEmpty=false,loader=new MapDataLoader(),kind='osm'){
  const r=await loader.fetch(kind,url,{signal:AbortSignal.any([signal,AbortSignal.timeout(18000)]),credentials:'omit'});
  if(allowEmpty&&(r.status===404||r.status===204))return null;
  if(!r.ok)throw Error('Map tile unavailable ('+r.status+'). Try again or choose a nearby point.');
  return r;
}
async function terrain(r){
  const image=await createImageBitmap(await r.blob(),{colorSpaceConversion:'none'});
  if(image.width!==512||image.height!==512){image.close();throw Error('Unexpected elevation tile size.');}
  const ctx=new OffscreenCanvas(512,512).getContext('2d',{willReadFrequently:true});
  ctx.drawImage(image,0,0);image.close();
  const bytes=ctx.getImageData(0,0,512,512).data,values=new Float32Array(512*512);
  for(let i=0;i<values.length;i++)values[i]=bytes[4*i]*256+bytes[4*i+1]+bytes[4*i+2]/256-32768;
  return values;
}
export function decodeVectors(bytes,grid,u,v,seaOnly=false){
  const layers=new VectorTile(new Pbf(new Uint8Array(bytes))).layers;
  const ways=[],houses=[],zones=[],objects=[],businesses=[];
  for(const name of seaOnly?['water']:['transportation','barrier','barriers','landcover','landuse','building','water','aeroway','waterway','poi','housenumber','mountain_peak']){
    const layer=layers[name];if(!layer)continue;
    for(let i=0;i<layer.length;i++){
      const feature=layer.feature(i),t=feature.properties,c=t.class,e=feature.extent;
      if(seaOnly&&c!=='ocean'&&c!=='sea')continue;
      // The 2D outline can coexist with the 3D parts in the same vector tile.
      if(name==='building'&&[true,1,'1','true','yes'].includes(t.hide_3d))continue;
      const road=name==='transportation'&&feature.type===2&&Object.hasOwn(widths,c)&&t.subclass!=='steps',house=name==='building';
      if(!road&&(feature.type!==3||name==='barrier'||name==='barriers'||t.barrier)){
        if(!seaOnly){
          let tags=null;
          if(name==='waterway'&&feature.type===2)tags={waterway:c,intermittent:t.intermittent};
          if(name==='transportation'&&feature.type===2){
            if(c==='rail'||c==='transit'){
              if(hiddenRail(t))continue;
              tags={railway:t.subclass??c,layer:t.layer,bridge:t.brunnel==='bridge'?'yes':t.bridge,gauge:t.gauge};
            }else if(c==='aerialway')tags={aerialway:t.subclass??'cable_car'};
            else if(c==='pier')tags={man_made:'pier'};
          }
          if(name==='housenumber'&&feature.type===1){
            const number=t.housenumber??t['addr:housenumber']??t.number;
            if(number!=null&&String(number).trim())for(const path of feature.loadGeometry())for(const q of path)
              if(q.x>=0&&q.x<e&&q.y>=0&&q.y<e)objects.push({id:'address/'+(feature.id??i),t:{'addr:housenumber':String(number),'addr:street':t.street??t['addr:street']},p:[grid.world(u+q.x/e,v+q.y/e)],node:true});
            continue;
          }
          if(name==='mountain_peak')tags={natural:c==='volcano'?'volcano':'peak',name:t.name,ele:t.ele};
          if(name==='poi'&&feature.type===1){
            const shop=business(t);
            if(shop)for(const path of feature.loadGeometry())for(const q of path){
              if(q.x>=0&&q.x<e&&q.y>=0&&q.y<e)businesses.push({...shop,vector:true,id:'poi/'+(feature.id??i),p:[grid.world(u+q.x/e,v+q.y/e)]});
            }
          }
          if(name==='poi'){const k=t.subclass??c;if(['bench','drinking_water','waste_basket','shelter','bicycle_parking'].includes(k))tags={amenity:k};else if(['viewpoint'].includes(k))tags={tourism:k};else if(['lighthouse','tower','windmill','water_tower'].includes(k))tags={man_made:k};}
          if(name==='barrier'||name==='barriers'||t.barrier)tags={...t,barrier:t.barrier??(c==='barrier'?t.subclass:c??t.subclass)};
          if(tags)for(const path of feature.loadGeometry()){
            const world=q=>grid.world(u+q.x/e,v+q.y/e);
            if(!tags.railway&&(!tags.barrier||feature.type===1)){
              objects.push({id:feature.id??i,t:tags,p:path.map(world),node:feature.type===1});
              continue;
            }
            // Discard the vector buffer before adjoining rail tiles meet.
            let p=[];
            for(let j=1;j<path.length;j++){
              const xy=q=>[-q.x,-q.y],part=clipSegment(xy(path[j-1]),xy(path[j]),0,0,e);
              if(!part)continue;
              const [a,b]=part.map(q=>Array.isArray(q)?world({x:-q[0],y:-q[1]}):q);
              if(!p.length||Math.hypot(p.at(-1)[0]-a[0],p.at(-1)[1]-a[1])>.001){
                p=[a];objects.push({id:feature.id??i,t:tags,p,node:false});
              }
              p.push(b);
            }
          }
        }
        continue;
      }
      const code=coverCode(name,t);
      if(!road&&!house&&!code)continue;
      const rings=feature.loadGeometry();
      let outer;
      for(const path of rings){
        const p=path.map(q=>grid.world(u+q.x/e,v+q.y/e));
        if(road){
          let station=0;
          for(let j=1;j<path.length;j++){
            const a=p[j-1],b=p[j],len=Math.hypot(a[0]-b[0],a[1]-b[1]);
            if(len<.01)continue;
            // Cut the MVT buffer at the source tile edge to avoid duplicate roads.
            let lo=0,hi=1;
            for(const axis of ['x','y']){
              const x=path[j-1][axis],d=path[j][axis]-x;
              if(!d){if(x<0||x>=e)hi=-1;continue;}
              lo=Math.max(lo,Math.min(-x/d,(e-x)/d));
              hi=Math.min(hi,Math.max(-x/d,(e-x)/d));
            }
            if(hi>lo){
              const at=f=>[a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f];
              ways.push({a:at(lo),b:at(hi),station:station+len*lo,c,id:feature.id??i,
                bridge:t.brunnel==='bridge'||[true,1,'1','yes','true'].includes(t.bridge),tunnel:t.brunnel==='tunnel'||[true,1,'1','yes','true'].includes(t.tunnel),paved:t.surface==='paved',
                layer:Number(t.layer)||0,subclass:t.subclass,tags:{service:t.service,parking:t.parking,location:t.location,tunnel:t.tunnel,covered:t.covered,indoor:t.indoor,width:t.width,lanes:t.lanes,surface:t.surface,smoothness:t.smoothness,condition:t.condition,'surface:condition':t['surface:condition'],oneway:t.oneway,access:t.access,bicycle:t.bicycle,layer:t.layer,cycleway:c==='path'||t.subclass==='cycleway'?undefined:t.cycleway},
                dirt:['unpaved','gravel','fine_gravel','dirt','earth','ground','sand','compacted'].includes(t.surface)||(!t.surface&&(c==='track'||c==='path'&&!['cycleway','footway'].includes(t.subclass)))});
            }
            station+=len;
          }
          continue;
        }
        if(p.length<4)continue;
        p.pop();
        let area=0,left=Infinity,right=-Infinity,bottom=Infinity,top=-Infinity;
        for(let j=0;j<p.length;j++){
          const [x,z]=p[j],[a,b]=p[(j+1)%p.length];
          area+=x*b-z*a;left=Math.min(left,x);right=Math.max(right,x);bottom=Math.min(bottom,z);top=Math.max(top,z);
        }
        if(area<0){if(outer){if(house)outer.holes.push(p);else outer.rings.push(p);}continue;}
        const bounds=[left,bottom,right,top];
        if(house){
          const [mx,my]=grid.at((left+right)/2,(bottom+top)/2);
          if(Math.floor(mx)===u&&Math.floor(my)===v&&area>10){
            const attrs=buildingAttributes(t),render=Number(t.render_height);
            // Keep cartographic extrusion separate from a surveyed height or floor count.
            outer={...attrs,p,holes:[],bounds,id:feature.id||i,architectureId:feature.id?undefined:'footprint/'+Math.round((left+right))+'/'+Math.round((bottom+top)),base:Number(t.render_min_height)||attrs.base,
              renderHeight:render>0?clamp(render,2,500):undefined,flat:attrs.flat||render>16};
            houses.push(outer);
          }else outer=null;
        }else{
          outer={rings:[p],bounds,code,vectorId:feature.id,vectorClipped:path.some(q=>q.x<=0||q.y<=0||q.x>=e||q.y>=e),t:{crop:t.crop,produce:t.produce,'row:direction':t['row:direction'],landuse:t.landuse??c,natural:t.natural,subclass:t.subclass,leaf_type:t.leaf_type,leaf_cycle:t.leaf_cycle,wood:t.wood,forest_type:t.forest_type,species:t.species,taxon:t.taxon,genus:t.genus,meadow:t.meadow,animal:t.animal,livestock:t.livestock},waterType:name==='water'&&(c==='river'||c==='canal'||t.subclass==='river')?'river':undefined};zones.push(outer);
        }
      }
    }
  }
  return {ways,houses,zones,objects,businesses};
}

// Optional imagery and supplemental Overpass tags cannot hold up an otherwise
// usable DEM + vector tile. Keep their requests alive in the provider memo so
// adjacent tiles can benefit if the slow response arrives later.
export async function resolveTileInputs(required,optional,grace=80){
  const values=optional.map(()=>null);
  const finished=Promise.all(optional.map((job,i)=>Promise.resolve(job).then(value=>{values[i]=value;},()=>{})));
  const core=await Promise.all(required);
  let timer;
  try{await Promise.race([finished,new Promise(resolve=>{timer=setTimeout(resolve,grace);})]);}
  finally{clearTimeout(timer);}
  return [...core,...values];
}

const ownsMidpoint=([l,b,r,t],e,n,s)=>(l+r)/2<=e&&(l+r)/2>e-s&&(b+t)/2<=n&&(b+t)/2>n-s;
// Bounding boxes only select candidates. Test the actual footprint and
// subtract interior courts before rejecting an inferred planting site.
export function buildingMask(houses){
  const index=new SpatialIndex(48);
  for(const h of houses)if(!h.base)index.add(h,h.bounds);
  return (x,z)=>index.around([x,z],0).some(h=>inside([x,z],h.p)&&!h.holes?.some(r=>inside([x,z],r)));
}

export function providers(frame,template,signal,loader=new MapDataLoader()){
  const solve=streetQueue(signal),centre=frame.inverse(0,0);
  const ecology=ecologySources(frame,signal,loader);
  // Use one global source across the live ground; no regional orthophoto
  // requests or replacements that could create sharp source boundaries.
  const imagery=satelliteSource(frame,signal,loader);
  const dem=frame.tiles(13),osm=frame.tiles(14),details=roadDetails(frame,signal,loader,undefined,bytes=>solve({bytes,origin:centre},'decode')),survey=bridgeSurvey(frame);
  const wrapped=(x,n)=>(x%n+n)%n;
  const raster=elevationSource(async (z,x,y)=>{
    const r=await get('https://tiles.mapterhorn.com/'+z+'/'+wrapped(x,2**z)+'/'+y+'.webp',signal,true,loader,'terrain');
    return r?terrain(r):null;
  });
  const elevations=key=>raster(13,...key.split('/').map(Number));
  const vectors=memo(64,async key=>{
    const [u,v]=key.split('/').map(Number);
    const url=template.replace('{z}','14').replace('{x}',wrapped(u,osm.n)).replace('{y}',v);
    return decodeVectors(await (await get(url,signal,false,loader)).arrayBuffer(),osm,u,v);
  });
  async function region(grid,load,x,z,pad){
    const [a,b]=grid.at(x+pad,z+pad),[c,d]=grid.at(x-size-pad,z-size-pad);
    const jobs=[];
    for(let j=Math.floor(b);j<=d;j++)for(let i=Math.floor(a);i<=c;i++){
      const k=i+'/'+j;jobs.push(load(k).then(data=>[k,data]));
    }
    return new Map(await Promise.all(jobs));
  }
  const planStructures=structureProfileSource({sourceGrid:osm,loadVectors:vectors,side:size,signal,solve:async({bounds,keys,ways})=>{
    const extent=(bounds[2]-bounds[0]+2*(roadMargin+26))*(bounds[3]-bounds[1]+2*(roadMargin+26))*(512/dem.span)**2;
    if(extent>2000000)throw Error('Structure profile corridor exceeds DEM budget');
    const rasters=await Promise.all(sourceTileKeys(dem,bounds,roadMargin+28).map(async key=>[key,await elevations(key)]));
    const window=roadWindow(dem,new Map(rasters),bounds[2],bounds[3],bounds);
    return solve({ways,widths,centre,window,bounds,keys},'structure');
  }});
  async function tile(x,y){
    const east=(32-x)*size,north=(32-y)*size;
    const satelliteJob=imagery(east,north,size),detailJob=details(east-size/2,north-size/2);
    const ecologyJobs=ecology(east,north,size);
    for(const job of ecologyJobs)job?.catch?.(()=>{});
    const [heights,features,satellite,detail]=await resolveTileInputs(
      [region(dem,elevations,east,north,roadMargin+28),region(osm,vectors,east,north,roadMargin+10)],
      [satelliteJob,detailJob],80);
    signal.throwIfAborted();
    const structureJob=planStructures(features,east,north);
    structureJob.catch(()=>{});
    function pixel(i,j){return heights.get(Math.floor(i/512)+'/'+Math.floor(j/512))[(j&511)*512+(i&511)];}
    function sample(x,z){
      const [a,b]=dem.at(x,z),u=a*512-.5,v=b*512-.5,i=Math.floor(u),j=Math.floor(v),t=u-i,r=v-j;
      return (1-r)*((1-t)*pixel(i,j)+t*pixel(i+1,j))+r*((1-t)*pixel(i,j+1)+t*pixel(i+1,j+1));
    }
    const grid=decodeGrid(Float32Array.from({length:4225},(_,k)=>sample(east-k%65*step,north-Math.floor(k/65)*step)/M).buffer,x,y);
    const ways=[],vectorHouses=[],heightSamples=[],zones=[],blocks=[];
    const intersects=([l,b,r,t],pad=0)=>l<east+pad&&r>=east-size-pad&&b<north+pad&&t>=north-size-pad;

    for(const f of features.values()){
      for(const h of f.houses){
        if(intersects(h.bounds,300)&&(h.h||h.renderHeight)&&!h.part&&!h.base){
          const [l,b,r,t]=h.bounds;
          heightSamples.push([(l+r)/2,(b+t)/2,h.h??h.renderHeight,h.id,!!h.h,h.kind,smallBuilding(h)]);
        }
        if(!intersects(h.bounds,30))continue;
        const [l,b,r,t]=h.bounds;
        if(survey.isTower((l+r)/2,(b+t)/2))continue;
        blocks.push(h.bounds);
        // Compare both sides of the scene tile boundary before assigning
        // ownership. Quantisation can shift a footprint across the seam.
        vectorHouses.push(h);
      }
      for(const zone of f.zones)if(intersects(zone.bounds,COVER_PADDING_METRES+6))zones.push(zone);
      for(const way of f.ways)ways.push(way);

    }
    const environment=buildingEnvironment(...frame.inverse(east-size/2,north-size/2),grid.values,M);
    grid.buildingEnvironment=environment;
    const {local,houses:merged}=await solve({
      sources:[detail,...features.values()],east,north,size,vectorHouses,heightSamples,environment,widths
    },true);
    signal.throwIfAborted();
    const houses=merged.filter(h=>{const [l,b,r,t]=h.bounds;return !survey.isTower((l+r)/2,(b+t)/2);});
    for(const h of detail?.buildings??[])if(intersects(h.bounds,30))blocks.push(h.bounds);
    for(const zone of detail?.areas??[])if(intersects(zone.bounds,COVER_PADDING_METRES+6))zones.push(zone);

    zones.unshift(...waterwayZones(local.waterways??local.objects));
    mapCover(grid,zones,east,north,size,M);
    summitRelief(grid,local.objects,step,M);
    [grid.latitude,grid.longitude]=frame.inverse(east-size/2,north-size/2);
    grid.satellite=satellite;grid.satelliteFallback=satellite;grid.buildingBounds=blocks;
    // Keep explicit grazing/pasture tags rather than populating cropped fields.
    const faunaPastures=areas=>areas.filter(a=>a.code===C.meadow&&(a.t?.landuse==='meadow'||a.t?.meadow==='pasture'||a.t?.animal||a.t?.livestock)).map(a=>{
      const tags=a.t??{},livestock=String(tags.livestock??tags.animal??'').toLowerCase().split(/[;,]/).map(s=>s.trim()).filter(Boolean).map(s=>({horses:'horse',goats:'goat',pigs:'pig',cattle:'cow',cows:'cow',chickens:'chicken',hens:'chicken',poultry:'chicken'}[s]??s));
      return {bounds:a.bounds,rings:a.rings,livestock};
    });
    grid.faunaPastures=faunaPastures(zones);grid.faunaRevision=0;
    if(!satellite)retainImagery(grid,satelliteJob);
    const structurePlan=await structureJob;
    signal.throwIfAborted();
    // Replace any independently clipped pieces with the shared source seam
    // coordinates, and supply the full connected structure even beyond this tile.
    if(structurePlan.ways.size){
      const found=new Set();
      for(let i=0;i<ways.length;i++){const key=structureSegmentKey(ways[i]);if(structurePlan.ways.has(key)){ways[i]=structurePlan.ways.get(key);found.add(key);}}
      for(const [key,way] of structurePlan.ways)if(!found.has(key))ways.push(way);
    }
    const subset=source=>{
      const result=new Map();
      for(const way of ways)for(const id of [way.id,Math.floor(way.id/10)])if(source?.has(id))result.set(id,source.get(id));
      return result;
    };
    const roadData=detail?{roads:subset(detail.roads),roadTags:subset(detail.roadTags),tags:subset(detail.tags),rails:detail.rails??new Map()}:null;
    // Long bridges can extend beyond the worker's small DEM window.
    // Pass sparse end samples from the rasters already in memory.
    const banks=new Map();
    for(const way of ways.concat(local.railWays??[]))if(way.bridge){
      for(const [x,z] of [way.a,way.b]){
        if(x<=east+roadMargin&&x>=east-size-roadMargin&&z<=north+roadMargin&&z>=north-size-roadMargin)continue;
        const [u,v]=dem.at(x,z),i=Math.floor(u*512-.5),j=Math.floor(v*512-.5);
        const key=Math.round(x*100)+'/'+Math.round(z*100);
        if(banks.has(key))continue;
        const loaded=(a,b)=>heights.has(Math.floor(a/512)+'/'+Math.floor(b/512));
        if(loaded(i,j)&&loaded(i+1,j)&&loaded(i,j+1)&&loaded(i+1,j+1))banks.set(key,sample(x,z));
      }
    }
    const {rows:segments,plan,values,roadbed}=await solve({
      window:roadWindow(dem,heights,east,north),centre,widths,blocks,props:local.props,banks,structureProfiles:structurePlan.profiles,
      grid:{east:grid.east,north:grid.north,values:grid.values.slice()},detail:roadData,ways:parkingRoads(ways,local.parkingEdits),railWays:local.railWays
    });
    signal.throwIfAborted();
    grid.values=values;grid.roadbed=roadbed;grid.streets=plan;grid.laundryRoads=segments;local.props=plan.props;
    grid.liquids=inlandLiquids(grid,zones,sample,segments.concat(plan.waterRailRows??[]));
    if(local.railWays?.length){
      local.objects=local.objects.filter(f=>!f.kind.startsWith('rail_')||f.p.length<2).concat(plan.rails);
      delete local.railWays;
    }
    grid.decks=segments.filter(row=>row.bridge||row.tunnel);
    if(grid.decks.some(row=>row.survey))grid.survey=survey;
    bindClearance(grid,segments);
    const [landCover,canopyHeight,ecoregion,flora]=await resolveTileInputs([],ecologyJobs,700);
    signal.throwIfAborted();
    applyEcology(grid,landCover,canopyHeight);grid.ecoregion=ecoregion;grid.flora=flora;
    grid.vegetationZones=mergeVegetationZones(detail?.vegetation,zones);
    // Keep an unlabelled parcel in one crop even when it spans ride tiles.
    grid.fields=zones.filter(zone=>zone.code===C.farm||zone.code===C.vineyard).map(zone=>({
      ...zone,t:{...zone.t,fieldCentre:[(zone.bounds[0]+zone.bounds[2])*.5,(zone.bounds[1]+zone.bounds[3])*.5]}
    }));
    const planting=(local,buildings,vegetation)=>{
      const trees=local.trees.slice(),palms=local.palms.slice(),mapped=new SpatialIndex(12);
      for(const [a,b] of trees.concat(palms.map(p=>[p.x,p.z])))mapped.add([a,b],[a,b,a,b]);
      const occupied=buildingMask(buildings);
      let seed=(Math.imul(x,73856093)^Math.imul(y,19349663))>>>0;
      const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
      for(let k=0;k<4096;k++){
        seed=(Math.imul(x,73856093)^Math.imul(y,19349663)^Math.imul(k+1,83492791))>>>0;
        const mappedCover=grid.land[k];
        if(mappedCover===C.orchard)continue;
        const canopy=grid.satellite?.forest[k]??-1,observedHeight=grid.canopyHeight?.[k]??-1;
        const kind=inferredPlantingKind(mappedCover,observedHeight,canopy,grid.ecoregion);
        let density=plantDensity[kind];
        if(canopy>=0&&(kind===C.wood||kind===C.scrub))density*=.65+.95*canopy;
        const low=kind===C.scrub||kind===C.heath;
        const patch=.5+.24*Math.sin((east-k%64*step)*.13)+.26*Math.cos((north-(k>>6)*step)*.19);
        const candidates=low?(patch>.68?3:2):1;
        density=low?Math.min(.86,(density??0)*(.62+1.18*patch)):density;
        if(kind===C.wood&&observedHeight>=3.2)density=Math.min(.85,Math.max(density,.48));
        for(let j=0;j<candidates;j++){
          if(!density||rand()>density)continue;
          const a=east-(k%64+.08+.84*rand())*step,b=north-(Math.floor(k/64)+.08+.84*rand())*step;
          const clearance=low?1.65:5;
          if(mapped.around([a,b],clearance).some(p=>Math.hypot(p[0]-a,p[1]-b)<clearance))continue;
          if(occupied(a,b)||grid.clearRoad&&!grid.clearRoad(a,b,low?.8:2)||grid.clearTunnel&&!grid.clearTunnel(a,b,low?1:2))continue;
          const col=Math.floor((east-a)*256/size),row=Math.floor((north-b)*256/size);
          if(grid.cover[row*256+col]!==mappedCover)continue;
          const tags=vegetationZone(vegetation,a,b),mappedKind=vegetationKind(tags);
          const measured=observedHeight>=3.2?Math.min(45,observedHeight*(.83+.34*rand())):8+rand()*7;
          const shrubHeight=observedHeight>=.6?Math.min(3.2,observedHeight*(.72+.48*rand())):.7+rand()*1.9;
          if(mappedKind!==undefined&&[C.wood,C.orchard,C.vineyard,C.scrub].includes(kind)){
            const h=metres(tags?.height)??(mappedKind===2?shrubHeight:mappedKind===5?1.6:measured);
            if(mappedKind===4)palms.push({x:a,z:b,h,yaw:rand()*6.28,tropical:true,meta:plantMeta(tags)});
            else trees.push([a,b,h,mappedKind,true,false,plantMeta(tags)]);
          }else if(kind===C.wood&&tags&&(forestLeafType(tags)==='mixed'||metres(tags.height)>0||tags.old_growth==='yes'||tags.forest_type==='old_growth')){
            trees.push([a,b,metres(tags.height)||measured,rand()<.52?1:0,true,false,plantMeta(tags)]);
          }else if(kind===C.wetland||kind===C.saltmarsh||kind===C.reedbed||kind===C.peat)
            trees.push([a,b,.74+rand()*(kind===C.reedbed?1.42:.88),8]);
          else if(low)trees.push([a,b,shrubHeight,2,true,false,observedHeight>=.6?{canopyHeight:true,heightKnown:true}:undefined]);
          else if(kind===C.vineyard)trees.push([a,b,1.3+rand()*.45,5]);
          else trees.push([a,b,measured,kind===C.swamp||rand()<.52?1:0,true,false,observedHeight>=3.2?{canopyHeight:true,heightKnown:true}:undefined]);
          mapped.add([a,b],[a,b,a,b]);
        }
      }
      trees.push(...orchardSites({east,north,size,cover:grid.cover,vegetation,zones,latitude:grid.latitude,longitude:grid.longitude,
        occupied,clear:grid.clearRoad,mapped:(a,b)=>mapped.around([a,b],3).some(p=>Math.hypot(p[0]-a,p[1]-b)<3)}));
      return {trees,palms};
    };
    const nearbyBuildings=(raw,rows)=>rows.concat(vectorHouses.filter(h=>!ownsMidpoint(h.bounds,east,north,size)),
      (raw?.buildings??[]).filter(h=>intersects(h.bounds,10)&&!ownsMidpoint(h.bounds,east,north,size)));
    const scenery={houses,...planting(local,nearbyBuildings(detail,houses),grid.vegetationZones),
      props:local.props,lines:local.lines,objects:local.objects,entrances:local.entrances,status:detail?.status};
    if(!detail){
      // A late build is requested only by visible tiles. Reuse its resolved
      // payload across outer sprite / near geometry transitions and retries.
      let first=detailJob,pending,released=false;
      // The shared provider/disk cache remains useful to new tiles, but
      // an evicted tile must not run a late street solve or retain its result.
      grid.releaseTile=()=>{released=true;first=null;pending=null;};
      scenery.refine=()=>{
        if(released)return Promise.resolve(null);
        if(pending)return pending;
        const request=first??details(east-size/2,north-size/2);
        first=null;
        pending=request.then(async raw=>{
          if(released||!raw||signal.aborted)return null;
          applySnowZones(grid,(raw.areas??[]).filter(z=>intersects(z.bounds,34)),east,north,size);
          // Late detail can upgrade road wear without rebuilding terrain or geometry.
          let wearChanged=false;
          for(const row of segments){
            if(row.rail)continue;
            const tags=roadMatch(raw,{id:row[9],a:[(east-row[0])*M,(north-row[1])*M],b:[(east-row[2])*M,(north-row[3])*M]})?.tags;
            if(!tags)continue;
            const attrs=row.attrs??(row.attrs={}),smooth=tags.smoothness??attrs.smoothness,condition=tags['surface:condition']??tags.condition??attrs.condition;
            const kind=row.surface??(row[5]?'gravel':'road'),id=terrainRoadTexture(kind,attrs,row.roadClass,row.subclass),before=roadWearLevel(attrs,roadTexture(kind,attrs,row.roadClass),row.roadClass,row.subclass);
            attrs.smoothness=smooth;attrs.condition=condition;
            if(tags.surface&&tags.surface!==attrs.surface&&!row.bridge&&!row.tunnel){
              attrs.surface=tags.surface;attrs.tracktype=tags.tracktype??attrs.tracktype;
              row.surface=surfaceKind(tags.surface);row.roughness=surfaceRoughness(row.surface,smooth,attrs.tracktype);
              wearChanged=true;
            }
            const next=terrainRoadTexture(row.surface??kind,attrs,row.roadClass,row.subclass);
            wearChanged ||= id!==next||before!==roadWearLevel(attrs,roadTexture(row.surface??kind,attrs,row.roadClass),row.roadClass,row.subclass);
          }
          if(wearChanged){grid.updateRoadWear?.();grid.updateBridgeWear?.();}
          const extra=await solve({sources:[raw,...features.values()],east,north,size,upgrade:true,vectorHouses,heightSamples,environment,widths},true);
          signal.throwIfAborted();if(released)return null;
          extra.houses=extra.houses.filter(h=>{const [l,b,r,t]=h.bounds;return !survey.isTower((l+r)/2,(b+t)/2);});
          const faunaAreas=(raw.areas??[]).filter(z=>intersects(z.bounds,34));
          const additionalPastures=faunaPastures(faunaAreas);
          if(additionalPastures.length)grid.faunaPastures=additionalPastures.concat(grid.faunaPastures);
          grid.buildingBounds=[...blocks,...(raw.buildings??[]).filter(h=>intersects(h.bounds,30)).map(h=>h.bounds)];
          grid.faunaRevision++;
          const vegetation=mergeVegetationZones(raw.vegetation.filter(v=>intersects(v.bounds,10)),zones);
          return {...extra,...planting(extra,nearbyBuildings(raw,extra.houses),vegetation),vegetation,status:raw.status};
        }).then(result=>{if(!result)pending=null;return result;},error=>{pending=null;throw error;});
        return pending;
      };
    }
    return {grid,segments,scenery};
  }
  tile.preload=preloadSources([[dem,elevations,12],[osm,vectors,48]],signal);
  tile.elevation=raster;
  tile.raster=imagery.raster;
  return tile;
}

// Low zoom water polygons extend the same coastline out to the horizon.
// Their load is independent of the DEM and never blocks spawning.
export function oceanOverview(frame,template,signal,loader=new MapDataLoader()){
  const grid=frame.tiles(8),width=768,pixel=80;
  const load=memo(12,async key=>{
    const [u,v]=key.split('/').map(Number);
    const url=template.replace('{z}','8').replace('{x}',(u%grid.n+grid.n)%grid.n).replace('{y}',v);
    const r=await get(url,signal,true,loader);
    return r?decodeVectors(await r.arrayBuffer(),grid,u,v,true).zones:[];
  });
  return async (x,z)=>{
    const span=width*pixel,east=x+span/2,north=z+span/2;
    const [a,b]=grid.at(east,north),[c,d]=grid.at(east-span,north-span),jobs=[];
    for(let i=Math.floor(a);i<=c;i++)for(let j=Math.floor(b);j<=d;j++)jobs.push(load(i+'/'+j));
    const zones=(await Promise.all(jobs)).flat();
    return {mask:rasterCover(zones,east,north,pixel,width),east,north,span,width};
  };
}

// Sample a second, coarser elevation level for distant mountain silhouettes.
// Reuse each source raster when the rolling backdrop recentres on a long route.
export function liveRelief(frame,signal,loader=new MapDataLoader(),readElevation=null){
  const imagery=backdropSource(frame,signal,loader);
  const step=size/8,axis=reliefAxis(step),cols=axis.length,rows=cols;
  const radius=(axis.at(-1)-axis[0])/2;
  const grid=overviewGrid(frame,10,Math.max(21000,2*radius/3));
  const load=memo(25,async key=>{
    const [u,v]=key.split('/').map(Number);
    const x=(u%grid.n+grid.n)%grid.n;
    const r=await loader.fetch('terrain','https://tiles.mapterhorn.com/'+grid.zoom+'/'+x+'/'+v+'.webp',
      {signal:AbortSignal.any([signal,AbortSignal.timeout(18000)]),credentials:'omit'});
    if(r.status===404)return new Float32Array(512*512);
    if(!r.ok)throw Error('Distant elevations unavailable.');
    return terrain(r);
  });
  return async (cx,cz)=>{
    const centerX=Math.round(cx/size)*size,centerZ=Math.round(cz/size)*size;
    const x=centerX-axis[256],z=centerZ-axis[256];
    const {jobs,left,top,width}=overviewArea(grid,centerX,centerZ,radius);
    const rasters=[];
    async function read(){
      while(jobs.length){
        signal.throwIfAborted();
        const {x:i,y:j}=jobs.shift();
        rasters[(j-top)*width+i-left]=await load(i+'/'+j);
      }
    }
    await Promise.all([read(),read()]);
    signal.throwIfAborted();
    // Mercator coordinates are separable. Project each row/column once.
    const u=axis.map(d=>grid.at(x+d,z)[0]-left);
    const v=axis.map(d=>grid.at(x,z+d)[1]-top);
    const heights=new Int16Array(rows*cols);
    for(let j=0;j<rows;j++){
      const row=Math.floor(v[j])*width,base=((v[j]*512)&511)*512;
      for(let i=0;i<cols;i++){
        const values=rasters[row+Math.floor(u[i])];
        if(values)heights[j*cols+i]=clamp(Math.round(values[base+((u[i]*512)&511)]*4),-32768,32767);
      }
    }
    return {step,x,z,cols,rows,axis,range:VIEW_RANGE,heights,latitude:frame.inverse(centerX,centerZ)[0],
      loadDetail:readElevation?()=>detailHeights(frame,readElevation,signal,centerX,centerZ,step,heights):null,
      loadBackdrop:requestSignal=>imagery(centerX,centerZ,requestSignal)};
  };
}

export function nearestRoad(grid,segments,x,z,max=100){
  let nearest=null,cycle=null,bridge=false,legal=null;
  for(const row of segments){
    const [a,b,c,d,w,,s,h,k]=row;
    const dx=c-a,dz=d-b,l=dx*dx+dz*dz;
    if(!l)continue;
    const t=clamp(((grid.east-x-a)*dx+(grid.north-z-b)*dz)/l,0,1);
    const u=grid.east-a-t*dx,v=grid.north-b-t*dz;
    const dist=Math.hypot(u-x,v-z)*M;
    if(dist>max)continue;
    const hit={dist,point:[0,u,(h+(k-h)*t)/M,v,Math.atan2(dx,dz)+(row.attrs?.oneway==='-1'?Math.PI:0)]};
    if(row.attrs?.legal!==false&&dist<(legal?.dist??Infinity))legal=hit;
    if(row.cycle&&dist<=18&&dist<(cycle?.dist??Infinity))cycle=hit;
    if(dist<(nearest?.dist??Infinity)){nearest=hit;bridge=row.bridge;}
  }
  // A map pin on a divided bridge usually lands between the carriageways.
  return bridge&&cycle&&Math.abs(cycle.point[2]-nearest.point[2])*M<2?cycle:legal??nearest;
}

export async function liveMap(request,signal,loader=new MapDataLoader()){
  const {coords,title,index=0}=request,centre=coords[index];
  const frame=earthFrame(centre);
  const island=centre[0]>35&&centre[0]<43&&centre[1]>-6&&centre[1]<16;
  const route=coords.length>1?trackRoute(request,frame,index):null;
  const meta=await (await get('https://tiles.openfreemap.org/planet',signal,false,loader,'metadata')).json();
  const url=meta.tiles?.find(t=>t.startsWith('https://tiles.openfreemap.org/planet/'));
  if(!url)throw Error('OpenStreetMap vector source unavailable.');
  const load=providers(frame,url,signal,loader);
  const tiles=new Map();
  tiles.preload=load.preload;
  tiles.ensure=({x,y},radius=4)=>{
    if(tiles.cx===x&&tiles.cy===y&&tiles.radius===radius)return;
    tiles.radius=radius;
    tiles.cx=x;tiles.cy=y;
    for(const [key,t] of tiles)if(Math.abs(t.x-x)>radius+1||Math.abs(t.y-y)>radius+1)tiles.delete(key);
    for(let i=x-radius;i<=x+radius;i++)for(let j=y-radius;j<=y+radius;j++){
      const key=i+'/'+j;
      if(!tiles.has(key))tiles.set(key,{mapId:DOLOMITES_ID,x:i,y:j,island,live:load});
    }
  };
  tiles.ensure({x:32,y:32});
  const tile=await load(32,32);
  signal.throwIfAborted();
  tiles.get('32/32').initial=tile;
  let spawn=route?.points[0];
  if(!spawn){
    // Search across both tile seams at the selected point.
    let hit=nearestRoad(tile.grid,tile.segments,0,0);
    if(!hit||hit.dist>25){
      for(const key of ['31/32','32/31','31/31']){
        const t=tiles.get(key);
        const nearby=t.initial=await load(t.x,t.y);
        hit=nearestRoad(nearby.grid,nearby.segments,0,0,hit?.dist??125)??hit;
      }
    }
    spawn=hit?.point??[0,0,tile.grid.values[0],0,0];
  }
  const deck=bridgeAt(tile.grid,spawn[1],spawn[3],route?undefined:spawn[2]);
  if(deck!=null)spawn[2]=deck;
  if(!route&&deck==null&&[C.water,C.ocean,C.pool].includes(tile.grid.cover[0])&&spawn[1]===0&&spawn[3]===0)throw Error("Choose a road or a point on land.");
  const textures=await loadDolomitesTextures(undefined,island,signal);
  textures.snowLatitude=centre[0];
  if(signal.aborted){textures.dispose();signal.throwIfAborted();}
  return {index:tiles,route,spawn,textures,frame,title,raster:load.raster,oceanLoader:oceanOverview(frame,url,signal,loader),reliefLoader:liveRelief(frame,signal,loader,load.elevation),distantPhotoLoader:distantBackdropSource(frame,signal,loader),source:{live:true},island,
    course:route?{live:true,title,points:route.points,request}:null};
}
