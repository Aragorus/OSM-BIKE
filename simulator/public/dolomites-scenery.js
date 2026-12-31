import {packedGrassGrid} from './packed-grass-cover.js';
import {treeGroundAllowed} from './terrain-vegetation-mask.js?v=regional-landscape1';
import {tileDistanceSquared} from './osm-distance.js';
import {forestBudget} from './proctree-forest-engine.js?v=perf-budget1';
import {renderRangeUniforms} from './render-range-fade.js';
import {forestRange} from './tree-lod.js';
import {woodlandLibrary,treeHalf} from './woodland.js?v=regional-landscape1';
import {procTreeLibrary} from './proctree-vegetation.js?v=default2';
import {meshoptExperiment} from './meshopt-experiment.js?v=default2';
import {splitWoW,splitGrass} from './grass-assets.js';
import {attachHouseFade} from './vista-material.js?v=circle1';
import {GroupLoadFade,LOAD_FADE_SECONDS,assetFadeClock} from './asset-fade.js?v=0.1.0-alpha.3-outland';
import {CHUNK_DETAIL_SECONDS} from './terrain-palette.js?v=ground-parallax-safe1';
import * as T from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {METRES_PER_WORLD_UNIT as M} from './units.js';
import {gridHeight} from './dolomites-grid.js?v=graded1';
import {TILE_SIZE} from './adt.js?v=river3';
import {rockPlacement} from './osm-vegetation.js?v=ground-parallax-safe1';
import {treeLibrary,soullandTrees} from './dolomites-trees.js?v=regional-landscape1';
import {hillside,crags} from './hillside.js?v=ground-parallax-safe1';
import {detailedBuildings,buildBuildingBatch} from './osm-buildings.js?v=ground-parallax-safe1';
import {getArchitectureLibrary} from './architecture.js?v=shore-path1';
import {infrastructure,roadInfrastructure} from './osm-infrastructure.js?v=ground-parallax-safe1';
import {Cover as C} from './earth-cover.js?v=ground-parallax-safe1';
import {plantLibrary} from './plant-sprite-assets.js?v=default2';
import {buildFlora} from './plant-sprite-placement.js?v=ground-parallax-safe1';
import {buildAgriculture} from './osm-agriculture.js?v=building-gen1';
import {buildings} from './vigo.js?v=ground-parallax-safe1';
import {addPalms,placedPalms} from './palms.js?v=regional-landscape1';
import {grassWindow,streamedGrassWindow,streamedGrassMaterials,buildDistantGrass,grassDistances} from './ground-grass.js?v=ground-parallax-safe1';
import {roadside} from './mallorca-roadside.js?v=ground-parallax-safe1';

import {planReferenceSites,syncReferenceSites} from './reference-vegetation.js?v=mapcache1';

const directory=new URL('./data/dolomites/',import.meta.url);
export async function registerScenery(index,revision,base=directory){
  const folder=new URL(revision+'/scenery/',base);
  const response=await fetch(new URL('index.json',folder),{cache:'no-cache'});
  if(!response.ok)throw Error('Missing scenery catalog. Run npm run prepare:scenery.');
  const catalog=await response.json();
  if(catalog.revision!==revision)throw Error('Scenery revision mismatch');
  const land=new Set(catalog.land);
  for(const key of catalog.tiles){
    const file=index.get(key.replace('-','/'));
    if(file)file.scenery=new URL(key+'.json',folder);
    if(file&&land.has(key))file.land=new URL(key+'.land',folder);
  }
}

function release(group){
  group.removeFromParent();
  for(const mesh of group.children){
    if(mesh.userData.tileAtlas)mesh.material.map.dispose();
    if(mesh.userData.ownMaterial)mesh.material.dispose();
    if(mesh.isInstancedMesh){mesh.dispose();if(!mesh.userData.woodland)mesh.geometry.dispose();}
    else {mesh.geometry.dispose();mesh.material.dispose();}
  }
  group.clear();
}

export function createScenery(origin,textures,preview,changed=()=>{},skyUniforms,tilePacer=null){
  const originals=woodlandLibrary(textures.island),sceneryCache=new WeakMap(),floraLibrary=plantLibrary();
  let library,architectureLibrary,treeMode='original';
  const root=new T.Group(),active=new Map(),forestRoot=new T.Group(),grassMaterials=streamedGrassMaterials(textures);
  forestRoot.name="TreeGen streamed forest";
  const runtimeForest=typeof document!=='undefined'?forestRoot:null;
  if(runtimeForest)root.add(forestRoot);
  let nearBudget=Infinity;
  const proc=procTreeLibrary(originals,{island:textures.island,half:treeHalf.original,forestRoot:runtimeForest,nearBudget,onReady(key){
    for(const job of active.values())if(job.woodland?.pending?.has(key))job.procDirty=true;
  }});
  const procMode=mode=>mode==='original'||mode==='impostors';
  const treeRenderer=()=>procMode(treeMode)?proc:originals;
  root.name='Streamed Dolomites';if(!preview)root.userData.renderRangeFade=renderRangeUniforms(textures);root.userData.loadFadeManaged=true;root.position.set(-origin.x,0,-origin.z);root.scale.setScalar(1/M);
  // Ride origin and scale are immutable for this scenery instance. Freeze
  // known static groups and leaf transforms, including late-arriving batches.
  root.updateMatrix();root.matrixAutoUpdate=false;
  forestRoot.matrixAutoUpdate=false;
  function freezeLeaf(mesh){
    if(preview||!mesh.isMesh||mesh.isSkinnedMesh||mesh.children.length)return;
    mesh.updateWorldMatrix(true,false);mesh.matrixAutoUpdate=false;mesh.matrixWorldAutoUpdate=false;
    meshoptExperiment.offerMesh(mesh,'static scenery');
  }
  function attachStaticGroup(group){
    root.add(group);
    if(preview)return;
    group.updateWorldMatrix(true,true);group.matrixAutoUpdate=false;group.matrixWorldAutoUpdate=false;
    for(const child of group.children)freezeLeaf(child);
    group.addEventListener('childadded',event=>freezeLeaf(event.child));
  }
  const counts={buildings:0,plants:0,flora:0,native:0,shrubs:0,olives:0,rocks:0,loading:0,error:0};
  const houseEye={value:new T.Vector3(0,0,1.9*TILE_SIZE)};
let viewX=origin.x*M,viewZ=origin.z*M,rangeX=viewX,rangeZ=viewZ;
  let roadDebug=false;
  function showRoads(job){
    if(job.overlay){
      job.overlay.removeFromParent();job.overlay.geometry.dispose();job.overlay.material.dispose();job.overlay=null;
    }
    if(!roadDebug||!job.group||job.outer)return;
    const {grid}=job.tile.data,plan=grid.streets;
    if(!plan)return;
    const points=[],colors=[],color=new T.Color();
    const local=(x,z,h)=>[grid.east*M-x,h+.3,grid.north*M-z];
    function line(a,b,tint){
      color.setHex(tint);
      points.push(...a,...b);colors.push(color.r,color.g,color.b,color.r,color.g,color.b);
    }
    for(const r of job.tile.segments??[]){
      line(local(r[0]*M,r[1]*M,r[7]),local(r[2]*M,r[3]*M,r[8]),
        r.tunnel?0xff59de:r.bridge?0x00eaff:r.roadClass==='path'?0x7aff45:0xffe235);
    }
    for(const f of plan.rails){
      const [[x,z],[u,v]]=f.p;
      line([x,f.grade[0]+.3,z],[u,f.grade[1]+.3,v],0xff6929);
    }
    const ground=([x,z])=>local(x,z,gridHeight(grid,grid.east-x/M,grid.north-z/M)*M);
    for(const ring of plan.intersections)for(let i=1;i<ring.length;i++)line(ground(ring[i-1]),ground(ring[i]),0xffffff);
    if(!points.length)return;
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute(points,3));
    geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    job.overlay=new T.LineSegments(geometry,new T.LineBasicMaterial({vertexColors:true,transparent:true,opacity:.93,depthTest:false,depthWrite:false,toneMapped:false,fog:false}));
    job.overlay.renderOrder=990;job.overlay.name='Road network debug';job.group.add(job.overlay);
  }
  function setRoadDebug(value){
    roadDebug=value??!roadDebug;
    for(const job of active.values())showRoads(job);
    return roadDebug;
  }
  let grassMode='treegen';
  function setGrassMode(mode){
    splitWoW.value=mode==='compare'?-1:0;
    if(grassMode===mode)return;
    grassMode=mode;
    counts.grassModels=0;
    for(const job of active.values())job.refreshGrass?.();
  }
  function setTreeDetail(value){proc.setMeshDetail(value);}
  function setTreeDistance(value){proc.setMeshDistance(value);originals.setMeshDistance(value); }
  function setTreeBudget(value){nearBudget=forestBudget(value);proc.setNearBudget(treeMode==='impostors'?0:nearBudget);}
  function setTreeMode(mode){
    treeHalf.original.value=mode==='compare'?1:0;
    treeHalf.legacy.value=mode==='compare'?-1:0;
    if(treeMode===mode)return;
    const sameLibrary=procMode(treeMode)&&procMode(mode);
    treeMode=mode;
    proc.setNearBudget(mode==='impostors'?0:nearBudget);
    counts.native=counts.shrubs=counts.olives=counts.palmModels=0;
    for(const [id,job] of active){
      if(job.outer&&mode==='wow')remove(id);
      // Both ProcThreeTree modes share species, atlases and placements.
      // Rebuild only the inner tree batches, one nearby tile per frame.
      else if(sameLibrary){if(!job.outer)job.procDirty=true;}
      else job.refreshTrees?.();
    }
  }
  async function load(id,tile,job){
    const {grid}=tile.data,group=new T.Group();
    group.name='Scenery '+id;
    counts.loading++;
    try{
      let data=tile.data.scenery??{houses:[],trees:[]};
      if(sceneryCache.has(tile))data=sceneryCache.get(tile);
      else if(tile.file.scenery){
        const r=await fetch(tile.file.scenery,{signal:job.controller.signal,cache:'no-cache'});
        if(!r.ok)throw Error('OSM tile '+id+' HTTP '+r.status);
        data=await r.json();sceneryCache.set(tile,data);
      }
      if(job.controller.signal.aborted)return;
      const clamp=T.MathUtils.clamp;
      const height=(x,z)=>gridHeight(grid,clamp(x/M,grid.east-TILE_SIZE,grid.east),clamp(z/M,grid.north-TILE_SIZE,grid.north))*M;
      const plantable=([x,z])=>treeGroundAllowed(grid,x,z);
      const groundTrees=rows=>rows.filter(([x,z,,leaf,,,meta])=>!grid.clearRoad||grid.clearRoad(x,z,meta?.surveyed ? .2 : leaf===2?.8:3)).map(([x,z,h,leaf,inferred,exposed,meta])=>[x,z,height(x,z),h,leaf,inferred,exposed,meta?{...meta,latitude:grid.latitude}:meta]);
      const trees=groundTrees(data.trees).filter(plantable),siteCount=trees.length;
      if(!preview){
        job.details=[];
        const rocks=hillside(grid,grid.land,tile.segments,data.houses,trees,height,textures.island,job.outer?null:job.details);
        if(!job.outer)crags(group,rocks,textures,grid);
      }
      const features=preview?.scenery(id,data.houses,trees)??{houses:data.houses,trees};
      const hillsidePlants=trees.slice(siteCount).filter(plantable);
      features.trees=features.trees.filter(plantable);
      let palms,plants,buildingMeshes=[],roadsideMeshes=[],architecture;
      function refreshCrops(replace=false){
        job.cropBuild?.return();job.cropBuild=null;
        if(job.cropStage){release(job.cropStage);job.cropStage=null;}
        if(!grid.cover?.includes(C.farm)&&!grid.cover?.includes(C.vineyard))return;
        // Stage late surveyed crops without removing the provisional field.
        if(replace)job.cropStage=new T.Group();
        job.cropBuild=buildAgriculture(job.cropStage??group,grid,height,true,floraLibrary);
      }
      function refreshFlora(){
        if(!grid.cover||preview||job.outer)return;
        job.floraBuild?.return();job.floraBuild=null;job.floraReady=null;
        if(job.floraStage)release(job.floraStage);
        job.floraStage=new T.Group();
        job.floraBuild=buildFlora(job.floraStage,grid,height,plants,floraLibrary,textures.island,textures,true);
      }
      job.refreshFlora=refreshFlora;
      function plantList(mapped){
        features.trees=features.trees.filter(plantable);
        palms=grid.cover?placedPalms(grid,height,features.trees,mapped??[]).filter(p=>treeGroundAllowed(grid,p.x,p.z)):[];
        job.palms=palms.length;
        plants=features.trees.concat(palms.map(p=>[p.x,p.z,p.y,p.h,4,false,false,{...p.meta,mapped:true,yaw:p.yaw,tropical:p.tropical}]));
      }
      plantList(data.palms);
      const current=()=>!job.controller.signal.aborted&&job.group===group;
      function refine(){
        if(!grid.cover||preview||!data.refine)return;
        data.refine().then(async extra=>{
          if(!current())return;
          if(!extra){job.retryDetail=performance.now()+65000;return;}
          if(!job.outer&&extra.houses.length&&!architecture){
            architecture=await getArchitectureLibrary();
            if(architecture)architectureLibrary=architecture;
          }
          if(current())job.upgrade=applyDetail(extra);
        }).catch(error=>{
          if(current()){job.retryDetail=performance.now()+65000;console.warn('OSM detail deferred',error);}
        });
      }
      job.refine=refine;job.scenery=data;
      function* applyDetail(extra){
        // Keep roads, terrain and all existing meshes visible while staging.
        // Removal of the tile cancels the generator and releases its buffers.
        const replacement=new T.Group(),boundaries=new T.Group();
        try{
          if(!job.outer){
            // Upgrade the whole roadside batch atomically, so surveyed
            // construction/material tags can replace provisional fencing.
            if(extra.roadside){
              roadside(boundaries,extra.roadside,height,tile.segments,grid,textures);
              if(!current())return;
              for(const mesh of roadsideMeshes){
                job.fade?.detach(mesh);group.remove(mesh);
                if(mesh.userData.tileAtlas)mesh.material.map.dispose();
                mesh.geometry.dispose();mesh.material.dispose();
              }
              roadsideMeshes=[...boundaries.children];
              for(const mesh of roadsideMeshes)group.add(mesh);
              job.fade?.attach();
              yield;
            }
            if(extra.houses.length)yield* buildBuildingBatch(replacement,extra.houses,height,extra.entrances,textures.island,grid,architecture,skyUniforms);
            if(!current())return;
            for(const mesh of replacement.children)attachHouseFade(mesh,houseEye);
            for(const mesh of buildingMeshes){
              job.fade?.detach(mesh);group.remove(mesh);
              if(mesh.userData.tileAtlas)mesh.material.map.dispose();
              mesh.geometry.dispose();mesh.material.dispose();
            }
            buildingMeshes=[...replacement.children];
            for(const mesh of buildingMeshes)group.add(mesh);
            counts.buildings+=extra.houses.length-job.buildings;
            job.buildings=extra.houses.length;
            yield;
          }
          if(!current())return;
          const cropDetail=(extra.vegetation??[]).some(z=>z.t?.crop||z.t?.produce||['farmland','vineyard','allotments','plant_nursery'].includes(z.t?.landuse));
          grid.vegetationZones=extra.vegetation;
          if(!job.outer&&cropDetail){grid.updateFieldMaterials?.();refreshCrops(true);}
          features.trees=groundTrees(extra.trees).concat(hillsidePlants);
          plantList(extra.palms);
          // Keep the new snapshot on the source tile, including on an outer
          // to inner transition. Release the worker inputs retained by refine.
          Object.assign(data,{houses:extra.houses,trees:extra.trees,palms:extra.palms,entrances:extra.entrances,
            props:extra.roadside?.props??data.props.concat(extra.props),lines:extra.roadside?.lines??data.lines.concat(extra.lines),status:extra.status});
          delete data.refine;
          job.refreshTrees();
          if(!job.outer){
            refreshFlora();
            counts.plants-=job.plants;
            job.plants=features.trees.length+job.palms;
            counts.plants+=job.plants;
          }
          changed();
        }finally{release(replacement);release(boundaries);}
      }
      if(job.outer){
        // Reuse loaded DEM and site records only. No roads, grass, rocks,
        // buildings, native assets or full tree mesh instances out here.
        job.plants=job.buildings=0;
        job.refreshTrees=()=>{
          job.woodland?.dispose?.();
          for(const mesh of job.treeMeshes??[]){group.remove(mesh);mesh.dispose();}
          job.woodland=treeRenderer().populate(group,plants,grid,true);
          job.woodland(viewX,viewZ);
          job.treeMeshes=group.children.slice();
        };
        job.refreshTrees();
        attachStaticGroup(group);job.group=group;refine();
        return;
      }
      const houses=features.houses.map(h=>({...h,p:h.p.map(([x,z])=>[x,z,height(x,z)])}));
      const firstHouse=group.children.length;
      architecture=houses.length?await getArchitectureLibrary():null;
      if(job.controller.signal.aborted){release(group);return;}
      if(architecture)architectureLibrary=architecture;
      if(grid.cover&&features.houses.length)detailedBuildings(group,features.houses,height,data.entrances,textures.island,grid,architecture,skyUniforms);
      else if(houses.length)buildings(group,{houses,island:textures.island,grid,architecture});
      buildingMeshes=group.children.slice(firstHouse);
      if(!preview)for(const mesh of buildingMeshes)attachHouseFade(mesh,houseEye);
      if(textures.island||grid.cover){
        const first=group.children.length;
        roadside(group,data,height,tile.segments,grid,textures);
        roadsideMeshes=group.children.slice(first);
      }
      if(grid.cover){infrastructure(group,data.objects,height,grid);roadInfrastructure(group,grid,tile.segments,height);refreshCrops();}
      // Everything built so far is fixed in the ride coordinate system.
      // Later vegetation, animated objects and per-camera LOD remain dynamic.
      const grassGrid=grid.cover?grid:(!preview&&typeof document!=='undefined'&&new URLSearchParams(location.search).get('packedGrass')!=='off'?packedGrassGrid(grid,features.houses):null);
      if(grassGrid){
        // Keep the terrain, rider, lighting and deterministic positions fixed
        // while comparing. Only comparison mode needs two sets of cutouts.
        job.refreshGrass=()=>{
          job.grass?.dispose?.();job.otherGrass?.dispose?.();
          if(job.grass)for(const m of [...group.children]){
            if(!m.userData.grass&&!m.userData.farGrass)continue;
            group.remove(m);m.dispose?.();m.geometry.dispose();m.material.dispose();
          }
          const split=grassMode==='compare';
          const layers=split?[[true,-1],[false,1]]:[[grassMode==='wow',0]];
          const windows=grassMode==='treegen'&&runtimeForest?[streamedGrassWindow(group,grassGrid,height,textures.island,textures,grassMaterials)]:layers.map(([legacy,half])=>grassWindow(group,grassGrid,height,textures.island,textures,legacy,half,grassMode==='treegenGeometry'||grassMode==='treegen'));
          job.grass=windows[0];job.otherGrass=windows[1];
          for(const update of windows)update(viewX,viewZ);
          job.farGrass=null;
          job.farBuild=(function*(){
            const updates=[];
            for(const [legacy,half] of layers){
              const move=yield* buildDistantGrass(group,grassGrid,height,textures.island,textures,legacy,half);
              if(move)updates.push(move);
            }
            return (x,z)=>{for(const move of updates)move(x,z);};
          })();
        };
        job.refreshGrass();
      }
      job.refreshTrees=()=>{
        // Only replace the vegetation batches. Building meshes, ground,
        // placement data and the rider remain in place during comparison.
        job.woodland?.dispose?.();
        for(const m of job.treeMeshes??[]){
          group.remove(m);m.dispose();
          if(!m.userData.woodland)m.geometry.dispose();
          if(m.userData.ownMaterial)m.material.dispose();
        }
        const start=group.children.length;
        job.palmSites=[];job.updateTrees=null;job.woodland=null;
        const vineRows=!!job.cropMove&&group.children.some(m=>m.userData.crop&&m.name==='Field vineyard');
        const keepsVine=p=>!vineRows||p[4]!==5||p[5]===false||p[7]?.mapped;
        const visiblePlants=[...plants,...(job.floraResult?.woodySites??[])].filter(p=>plantable(p)&&keepsVine(p)&&(!['original','impostors','classic'].includes(treeMode)||!job.floraResult?.replaced(p)));
        if(treeMode!=='wow'){
          job.woodland=procMode(treeMode)?proc.populate(group,visiblePlants,grid,false,treeMode==='impostors'):originals.populate(group,visiblePlants,grid);
          job.woodland(viewX,viewZ);
        }
        if(treeMode==='compare'||treeMode==='wow'){
          library??=treeLibrary(textures.foliage,textures.island,treeHalf.legacy);
          if(palms.length){
            addPalms(group,grid,height,features.trees,job.palmSites,data.palms,palms);
            splitGrass(group.children.at(-1).material,treeHalf.legacy);
          }
          job.updateTrees=library.populate(group,features.trees.filter(keepsVine),id,grid);
          job.updateTrees(viewX,viewZ);
        }
        job.treeMeshes=group.children.slice(start);
      };
      job.refreshTrees();
      job.buildings=houses.length;
      job.plants=features.trees.length+(job.palms||0);
      counts.buildings+=job.buildings;counts.plants+=job.plants;
      // Static geometry reveals with the same dither as streamed tree
      // instances. Keep the terrain underneath completely opaque.
      if(!preview)job.fade=new GroupLoadFade(group);
      attachStaticGroup(group);job.group=group;
      refreshFlora();
      refine();
      if(roadDebug)showRoads(job);
    }catch(error){
      job.woodland?.dispose?.();job.grass?.dispose?.();job.otherGrass?.dispose?.();job.fade?.dispose();job.fade=null;release(group);
      if(job.controller.signal.aborted)return;
      console.warn('Scenery will retry',id,error);
      job.retry=performance.now()+8000;counts.error++;
    }finally{
      counts.loading--;
      tilePacer?.finish(job.streamToken);
      if(!job.controller.signal.aborted)changed();
    }
  }
  function remove(id){
    const job=active.get(id);
    if(!job)return;
    job.woodland?.dispose?.();job.grass?.dispose?.();job.otherGrass?.dispose?.();job.controller.abort();job.upgrade?.return();job.cropBuild?.return();job.farBuild?.return();if(job.cropStage)release(job.cropStage);job.floraBuild?.return();if(job.floraStage)release(job.floraStage);counts.flora-=job.floraCount??0;active.delete(id);
    const needed=new Set();for(const tileJob of active.values())for(const key of tileJob.woodland?.pending??[])needed.add(key);proc.prunePending(needed);
    if(job.retry)counts.error--;
    if(job.group){
      counts.buildings-=job.buildings;counts.plants-=job.plants;job.fade?.dispose();release(job.group);
    }
  }
  function sync(wanted,tiles,radius=2,ground=[]){
    // The global per-fragment range fade handles short ranges; buildings
    // have a separate circular close-detail budget at longer distances.
    houseEye.value.z=renderRangeUniforms(textures).uRenderMetres.value<=2*TILE_SIZE*M?1e6:2*TILE_SIZE;
    startupAreaFiles=wanted;
    const ids=new Set(wanted.map(t=>t.x+'/'+t.y));
    const outer=new Set();
    if(radius>2&&!preview&&treeMode!=='wow'){
      for(const file of ground){
        const id=file.x+'/'+file.y;
        if(ids.has(id))continue;
        const grid=tiles.get(id)?.data.grid;
        if(!grid)continue;
        const x=grid.east*M-rangeX,z=grid.north*M-rangeZ,span=TILE_SIZE*M;
        const d2=Math.max(0,-x,x-span)**2+Math.max(0,-z,z-span)**2;
        if(d2<(forestRange+45)**2)outer.add(id);
      }
    }
    for(const [id,job] of active){
      if((!ids.has(id)&&!outer.has(id))||job.outer!==outer.has(id)||tiles.get(id)!==job.tile||job.retry<=performance.now())remove(id);
    }
    function start(id,distant){
      const tile=tiles.get(id);
      if(!tile||active.has(id))return false;
      const streamToken=tilePacer?.tryStart('scenery',id);if(tilePacer&&!streamToken)return false;
      const job={controller:new AbortController(),tile,outer:distant,streamToken};
      active.set(id,job);
      void load(id,tile,job);
      return true;
    }
    for(const id of ids){
      if(counts.loading>=(tilePacer?1:2))return;
      start(id,false);
    }
    // Throttle optional batches after near scenery and reuse the next sync
    // tick instead of building the entire ring in a single frame.
    if(counts.loading<(tilePacer?1:2))for(const id of outer)if(start(id,true))break;
  }
  let startupTile=null,startupAreaFiles=[];
  function update(camera,dt=0,renderCamera=null,riderPosition=camera){
    houseEye.value.x=riderPosition.x;houseEye.value.y=riderPosition.z;
    rangeX=(riderPosition.x+origin.x)*M;rangeZ=(riderPosition.z+origin.z)*M;
    viewX=(camera.x+origin.x)*M;viewZ=(camera.z+origin.z)*M;
    // Limit asynchronous architecture work to one visible tile at a time.
    // Yield at building boundaries and prioritize the nearest pending tile.
    let next=null,best=Infinity;
    const now=performance.now();
    counts.detailed=counts.pendingDetail=counts.deferred=0;
    for(const job of active.values()){
      if(!job.outer&&job.scenery){
        if(job.scenery.status)counts.detailed++;
        else if(job.scenery.refine){
          counts.pendingDetail++;
          if(job.retryDetail)counts.deferred++;
        }
      }
      if(job.retryDetail<=now){job.retryDetail=undefined;job.refine?.();}
      if(!job.upgrade)continue;
      const {east,north}=job.tile.data.grid;
      const d=Math.hypot((east-TILE_SIZE/2)*M-viewX,(north-TILE_SIZE/2)*M-viewZ);
      if(d<best){best=d;next=job;}
    }
    if(next){
      const deadline=performance.now()+2;
      try{
        do{if(next.upgrade.next().done){next.upgrade=null;break;}}while(performance.now()<deadline);
      }catch(error){next.upgrade=null;next.retryDetail=performance.now()+65000;console.warn('OSM detail mesh failed',error);}
    }
    // Late-arriving species refine only the affected vegetation tile. Limit
    // refresh to one tile each frame, prioritising the rider's surroundings.
    let procJob=null,procDistance=Infinity;
    if(['original','impostors','classic'].includes(treeMode))for(const job of active.values())if(job.procDirty&&job.group){
      const {east,north}=job.tile.data.grid,d=Math.hypot((east-TILE_SIZE/2)*M-viewX,(north-TILE_SIZE/2)*M-viewZ);
      if(d<procDistance){procJob=job;procDistance=d;}
    }
    if(procJob){procJob.procDirty=false;procJob.refreshTrees?.();changed();}
    proc.trim();floraLibrary.trim();
    let grassBudget=startupTile?12:1.2;
    // One nearby flora task at a time; don't add a second unbounded tile job.
    let floraJob=null,floraDistance=Infinity;
    if(['original','impostors','classic'].includes(treeMode))for(const job of active.values()){
      if(!job.group||!(job.floraBuild||job.floraReady))continue;
      const {east,north}=job.tile.data.grid;
      const dx=Math.max(0,viewX-east*M,(east-TILE_SIZE)*M-viewX),dz=Math.max(0,viewZ-north*M,(north-TILE_SIZE)*M-viewZ),d=dx*dx+dz*dz;
      const rank=job===active.get(startupTile)?-1:d;
      if(rank<floraDistance&&d<500**2){floraJob=job;floraDistance=rank;}
    }
    if(floraJob){
      const start=performance.now(),job=floraJob;
      try{
        if(job.floraReady){
          const stage=job.floraStage,result=job.floraReady;job.floraReady=null;job.floraStage=null;
          for(const mesh of [...job.group.children])if(mesh.userData.flora){job.group.remove(mesh);mesh.dispose();if(!mesh.userData.woodland)mesh.geometry.dispose();}
          const resultCount=result.batches.reduce((n,b)=>n+(b.record.ready?b.mesh.count:0),0);
          for(const mesh of [...stage.children])job.group.add(mesh);
          job.floraResult=result;counts.flora+=resultCount-(job.floraCount??0);job.floraCount=resultCount;
          result.activate();result.move(viewX,viewZ,true);
          if(result.replacements.size||result.woodySites?.length||job.floraHadReplacement)job.refreshTrees?.();
          job.floraHadReplacement=Boolean(result.replacements.size||result.woodySites?.length);
        }else{
          do{const step=job.floraBuild.next();if(step.done){
            job.floraBuild=null;const stage=job.floraStage,result=step.value;
            if(result){
              // Initial accents can arrive individually; a late OSM refinement
              // keeps the preceding tile visible until its replacement is ready.
              if(!job.floraResult)job.floraReady=result;
              else Promise.all(result.records.map(r=>r.promise)).then(()=>{
                if(job.floraStage===stage&&!job.controller.signal.aborted)job.floraReady=result;
              });
            }else{release(stage);job.floraStage=null;}
            break;
          }}while(performance.now()-start<(startupTile?6:.65));
        }
      }catch(error){job.floraBuild?.return();job.floraBuild=null;job.floraReady=null;if(job.floraStage){release(job.floraStage);job.floraStage=null;}console.warn('Optional flora deferred',error);}
      grassBudget=Math.max(0,grassBudget-(performance.now()-start));
    }
    const updateJobs=startupTile&&active.has(startupTile)?[active.get(startupTile),...[...active.values()].filter(job=>job!==active.get(startupTile))]:active.values();
    for(const job of updateJobs){
      if(job.fade){
        job.fade.update(dt*LOAD_FADE_SECONDS/CHUNK_DETAIL_SECONDS);
        if(!job.fade.active.length){job.fade.dispose();job.fade=null;}
      }
      if(job.floraResult?.move(viewX,viewZ,['original','impostors','classic'].includes(treeMode))){
        const result=job.floraResult,resultCount=result.batches.reduce((n,b)=>n+(b.record.ready?b.mesh.count:0),0);
        counts.flora+=resultCount-(job.floraCount??0);job.floraCount=resultCount;
        if(result.replacements.size)job.procDirty=true;
      }
      job.woodland?.(viewX,viewZ);
      job.updateTrees?.(viewX,viewZ);
      const grassStart=performance.now();
      job.grass?.(viewX,viewZ,renderCamera,grassBudget);job.otherGrass?.(viewX,viewZ);
      grassBudget=Math.max(0,grassBudget-(performance.now()-grassStart));
      if(job.cropBuild&&grassBudget>0){
        const {east,north}=job.tile.data.grid;
        const dx=Math.max(0,viewX-east*M,(east-TILE_SIZE)*M-viewX),dz=Math.max(0,viewZ-north*M,(north-TILE_SIZE)*M-viewZ);
        if(dx*dx+dz*dz<380**2){
          const start=performance.now();
          do{const step=job.cropBuild.next();if(step.done){
            if(job.cropStage){
              for(const mesh of [...job.group.children])if(mesh.userData.crop){job.group.remove(mesh);mesh.dispose();mesh.geometry.dispose();mesh.material.dispose();}
              for(const mesh of [...job.cropStage.children]){mesh.material.userData.cropStart.value=assetFadeClock.value;job.group.add(mesh);}
              job.cropStage=null;
            }
            job.cropMove=step.value;job.cropBuild=null;if(job.tile.data.grid.cover?.includes(C.vineyard))job.refreshTrees?.();break;
          }}while(performance.now()-start<grassBudget);
          grassBudget-=performance.now()-start;
        }
      }
      job.cropMove?.(viewX,viewZ);
      if(job.farBuild&&grassBudget>0){
        const {east,north}=job.tile.data.grid;
        const dx=Math.max(0,viewX-east*M,(east-TILE_SIZE)*M-viewX);
        const dz=Math.max(0,viewZ-north*M,(north-TILE_SIZE)*M-viewZ);
        if(dx*dx+dz*dz<(grassDistances.farFade[1]+70)**2){
          const start=performance.now();
          do{
            const step=job.farBuild.next();
            if(step.done){job.farGrass=step.value;job.farBuild=null;break;}
          }while(performance.now()-start<grassBudget);
          grassBudget-=performance.now()-start;
        }
      }
      job.farGrass?.(viewX,viewZ);

    }
    proc.updateForest(renderCamera,viewX,viewZ);
  }
  function startupVegetation(id){
    if(id==null){startupTile=null;proc.prioritize([]);floraLibrary.prioritize([]);return null;}
    startupTile=id;
    const items=new Map(),treeKeys=new Set(),floraKeys=new Set();
    const enabled=['original','impostors','classic'].includes(treeMode);
    // Wait for the initial close-scenery disc, not a single lucky center tile.
    // Crops and understory only participate where the ordinary placement
    // scheduler actually generates them; distant optional details must not
    // block the ride forever. Tree recipes are deduplicated across tiles.
    const files=new Map(startupAreaFiles.map(t=>[`${t.x}/${t.y}`,t]));
    if(!files.has(id)){const [x,y]=id.split('/').map(Number);files.set(id,{x,y});}
    let tilesReady=0;
    function collectTrees(job,baseOnly=false){
      for(const item of job?.woodland?.bakes?.values()??[]){
        // Distant-only tiles do not request new alternate variants.
        if(baseOnly&&item.variant)continue;
        treeKeys.add(item.key);items.set('tree/'+item.key,proc.bakeStatus(item));
      }
    }
    for(const [key,file] of files){
      const job=active.get(key),distance=tileDistanceSquared(file,rangeX,rangeZ),crops=key===id||distance<380**2,flora=enabled&&(key===id||distance<500**2);
      collectTrees(job);
      if(job?.group&&!job.outer&&(!crops||!job.cropBuild)&&(!flora||!job.floraBuild&&!job.floraReady)&&(!enabled||!job.procDirty))tilesReady++;
      for(const group of [job?.group,crops?job?.cropStage:null,flora?job?.floraStage:null])for(const mesh of group?.children??[]){
        const record=mesh.bakeRecord;
        if(record?.dynamic&&(record.mode.startsWith('crop')?crops:flora)){
          floraKeys.add(record.name);
          items.set('flora/'+record.name,{key:record.name,name:record.spec.name,kind:record.mode.startsWith('crop')?'crop':record.spec.kind,source:record.source,status:record.ready?'ready':record.failed?'failed':record.loading?'baking':'queued'});
        }
        if(mesh.userData.treegenGrass)items.set('grass/'+key+'/'+mesh.name,{key:mesh.name,name:mesh.name,kind:'grass',status:'ready',source:'geometry'});
      }
    }
    // Include base models already requested by loaded outer woodland, but
    // never gate on optional outer tiles still being streamed from the map.
    for(const job of active.values())if(job.outer&&job.group)collectTrees(job,true);
    proc.prioritize(treeKeys);floraLibrary.prioritize(floraKeys);
    return {planned:tilesReady===files.size,tilesReady,tilesTotal:files.size,items:[...items.values()]};
  }
  let catalog,choose;
  function planTrees(models,plan,resolve){
    if(catalog!==models){catalog=models;choose=soullandTrees(models,textures.island);}
    for(const job of active.values()){
      if(!job.group)continue;
      planReferenceSites(job.palmSites??[],viewX,viewZ,plan,resolve);
      planReferenceSites(job.grass?.streamSites??[],viewX,viewZ,plan,resolve);
      for(const [i,site] of (job.details??[]).entries()){
        const d=Math.hypot(site.x-viewX,site.z-viewZ);
        if(d>320)continue;
        const p=site.placement??=rockPlacement(models,site,job.group.name+'-'+i);
        if(p)plan(String(p.file),p,(d+60)/M);
      }
      if(!job.updateTrees)continue;
      for(const site of job.updateTrees.nearSites){
        const p=site.placement??=choose(site);
        if(p)plan(String(p.file),p,Math.hypot(site.x-viewX,site.z-viewZ)/M);
      }
    }
  }
  function syncTrees(records){
    counts.native=counts.shrubs=counts.olives=counts.rocks=0;
    for(const job of active.values())if(job.group){if(job.updateTrees)counts.native+=job.updateTrees.sync(records,counts);syncReferenceSites(job.palmSites??[],records);job.grass?.sync(records);}
    counts.grassModels=counts.palmModels=0;
    for(const r of records.values()){
      if(r.loaded&&r.info?.reference&&r.info.name?.startsWith('palm-')&&r.meshes?.length)counts.palmModels+=r.placements.length;
      if(r.loaded&&r.info?.rock)counts.rocks+=r.placements.length;
      if(r.loaded&&r.info?.reference&&r.info.name?.startsWith('grass-')&&r.meshes?.length)counts.grassModels+=r.placements.length;
    }
  }
  function dispose(){
    for(const id of active.keys())remove(id);
    root.removeFromParent();library?.dispose();proc.dispose();originals.dispose();floraLibrary.dispose();
  }
  function nearbyBuildings(x,z){
    const hits=[];
    x*=M;z*=M;
    for(const job of active.values())for(const h of job.scenery?.houses??[]){
      const [l,b,r,t]=h.bounds??[Infinity,Infinity,-Infinity,-Infinity];
      const distance=Math.hypot(Math.max(l-x,x-r,0),Math.max(b-z,z-t,0));
      if(distance>80)continue;
      hits.push({distance:Math.round(distance*10)/10,id:h.id,osmId:h.osmId,source:h.osmId!=null?'OSM detail':'vector',kind:h.kind,
        bounds:h.bounds,base:h.base,height:h.h,levels:h.levels,minLevel:h.minLevel,roof:h.roofShape,part:h.part,
        footprint:h.p,holes:h.holes,shops:h.shops?.map(({name,edge,width})=>({name,edge,width})),tile:job.tile.file?.x+'/'+job.tile.file?.y});
    }
    return hits.sort((a,b)=>a.distance-b.distance).slice(0,40);
  }
  return {root,counts,sync,update,startupVegetation,planTrees,nearbyBuildings,syncTrees,setGrassMode,setTreeMode,setTreeBudget,setTreeDetail,setTreeDistance,setRoadDebug,dispose,architectureStats:()=>architectureLibrary?.stats(),floraStats:()=>({...floraLibrary.stats(),procTrees:proc.stats(),grassMaterials:grassMaterials.stats(),grass:[...active.values()].reduce((a,j)=>{const s=j.grass?.stats?.();if(s){a.blocks+=s.blocks;a.cards+=s.cards;}return a;},{blocks:0,cards:0})})};
}
