import {localFacadeColours,localRoofColours} from './building-colours.js?v=shore-path1';
import {buildingContextResolver,prepareBuildingDesign,buildingLandZones} from './building-generator.js?v=shore-path1';
import {clearBuildingRoads} from './building-road-clearance.js?v=building-gen1';
import {prepareRoof} from './roof-plan.js?v=building-gen1';
import {planParking} from './parking-access.js?v=building-gen1';
import {localHeights} from './building-context.js?v=building-gen1';
import {planStorefronts} from './storefront-plan.js?v=streetscape3';
import {roadMargin} from './live-roads.js?v=regional-landscape1';
import {SpatialIndex,segmentBounds} from './osm-index.js';
import {boundsOf} from './osm-detail.js?v=building-gen1';
import {mergeBuildings,localFeatures} from './osm-world.js?v=facade-paving1';

const indexes=new WeakMap();
function select(list,box,road=false){
  if(!list?.length)return [];
  let index=indexes.get(list);
  if(!index){
    index=new SpatialIndex(96);
    for(const f of list){
      if(road)index.add(f,segmentBounds(f.a,f.b));
      else if(f.p?.length)index.add(f,boundsOf(f.p));
    }
    indexes.set(list,index);
  }
  return index.query(...box);
}
export function buildInfrastructure({sources,east:e,north:n,size:s,vectorHouses,heightSamples,environment,widths,upgrade=false,barriersOnly=false,facadeHouses=null,facadeLines=[]}){
  const [detail,...tiles]=sources;
  // Waterways use a 50 m margin and feature matching needs another 12 m.
  const box=[e-s-64,n-s-64,e+64,n+64],roads=[e-s-100,n-s-100,e+100,n+100];
  const railBox=[e-s-roadMargin,n-s-roadMargin,e+roadMargin,n+roadMargin];
  const nearby=list=>select(list,box).filter(f=>!f.t.railway||f.node)
    .concat(select(list,railBox).filter(f=>f.t.railway&&!f.node));
  const features=nearby(detail?.features),ways=tiles.flatMap(t=>select(t.ways,roads,true));
  const vectorObjects=tiles.flatMap(t=>nearby(t.objects));
  const local=localFeatures({...detail,features},vectorObjects,e,n,s,ways,barriersOnly);
  // Raw entrances have the surveyed position. MVT house numbers are a
  // fallback, and are deduplicated against raw numbers during layout.
  const doors=features.concat(vectorObjects).filter(f=>f.node&&(f.t.entrance||f.t['addr:housenumber']));
  if(barriersOnly){
    if(facadeHouses){
      const ids=new Map((detail?.buildings??[]).filter(h=>h.number).map(h=>[h.osmId,h]));
      const initial=facadeHouses.map(h=>{
        const match=ids.get(h.osmId??Math.floor(h.id/10))??ids.get(h.id);
        const {shops,addressDoors,addressPlanned,...original}=h;
        return match?{...original,number:match.number,street:match.street}:original;
      });
      const pois=sources.flatMap(t=>select(t?.businesses,box));
      local.houses=planStorefronts(initial,pois,ways,doors,vectorHouses??[],facadeLines.concat(local.lines));
    }
    return local;
  }
  const nearbyBuildings=[];
  const merged=mergeBuildings(vectorHouses,detail,e,n,s,nearbyBuildings);
  const sampleBox=[e-s-300,n-s-300,e+300,n+300];
  const houses=localHeights(merged,select(detail?.buildings,sampleBox),heightSamples);
  const parking=planParking(houses,nearbyBuildings,ways,detail,features);
  if(parking.edits.size)local.parkingEdits=parking.edits;
  const pois=sources.flatMap(t=>select(t?.businesses,box));
  const cleared=clearBuildingRoads(parking.houses,ways,detail,parking.edits,widths);
  const context=buildingContextResolver([...detail?.areas??[],...tiles.flatMap(t=>t.zones??[])],merged.concat(nearbyBuildings),ways);
  let planned=planStorefronts(cleared,pois,ways,doors,nearbyBuildings,local.lines).map(h=>
    prepareRoof(environment?prepareBuildingDesign(h,environment,context(h)):h));
  if(environment){
    const neighbours=nearbyBuildings.map(h=>prepareBuildingDesign(h,environment,context(h)));
    const all=planned.concat(neighbours),colours=localFacadeColours(all,environment),roofs=localRoofColours(all,environment);
    planned=planned.map(h=>({...h,facadeColour:colours.get(h),facadeRoofColour:roofs.get(h)}));
  }
  if(upgrade){
    // Reconcile geometry exactly as on a warm load. Only newly received
    // boundaries may be appended, since the base tile already owns roads.
    const extra=localFeatures({...detail,features},vectorObjects,e,n,s,ways,true);
    return {...extra,houses:planned,trees:local.trees,palms:local.palms,entrances:local.entrances,
      roadside:{lines:local.lines,props:local.props}};
  }
  return {local,houses:planned};
}
// Each message arrives in FIFO order. Evictions are explicit, so the worker
// and sender need no separate synchronization or round trips to reuse regions.
export function infrastructureSender(){
  const ids=new Map();
  let next=0;
  return input=>{
    const additions=[],drop=[];
    const sources=input.sources.map((src,i)=>{
      if(!src)return null;
      let id=ids.get(src);
      if(!id){
        id=++next;
        const {features,buildings,roads,roadTags,tags,objects,ways,businesses,areas,zones}=src;
        additions.push([id,i===0?{features,buildings,roads,roadTags,tags,businesses,areas:buildingLandZones(areas)}:{objects,ways,businesses,zones:buildingLandZones(zones)}]);
      }
      ids.delete(src);ids.set(src,id);
      return id;
    });
    while(ids.size>Math.max(16,sources.length)){
      const oldest=ids.keys().next().value;
      drop.push(ids.get(oldest));ids.delete(oldest);
    }
    return {...input,sources,additions,drop};
  };
}
export function infrastructureReceiver(){
  const regions=new Map();
  return input=>{
    for(const id of input.drop)regions.delete(id);
    for(const [id,src] of input.additions)regions.set(id,src);
    const sources=input.sources.map(id=>{
      if(id===null)return null;
      if(!regions.has(id))throw Error('Missing OSM worker region');
      return regions.get(id);
    });
    return buildInfrastructure({...input,sources});
  };
}
