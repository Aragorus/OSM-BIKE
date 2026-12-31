import {yieldToBike} from './npc-yield.js?v=0.1.0-alpha.3-outland';
import {FrameLimiter} from './render-settings.js?v=motionblur1';
import {fadeProgress,fadeMaterial} from './asset-fade.js?v=0.1.0-alpha.3-outland';
import * as THREE from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {GLTFLoader} from './vendor/GLTFLoader.js?v=0.1.0-alpha.3-outland';
import {cloneSkinned} from './cyclist.js?v=ride-balance1';
import {fetchAsset,configureAssetSources} from './assets.js?v=0.1.0-alpha.3-outland';
import {worldUnits,METRES_PER_WORLD_UNIT as M} from './units.js?v=0.1.0-alpha.3-outland';
import {loadNativeCreature,nativeCreatureScale} from './native-creature.js?v=ride-balance1';
import {nearbyCreatureTiles,creatureCandidates,spawnsOverlap,originalSpawnPlacement,updateSpawnMotion,outdoorOutfitFiles} from './creature-spawns.js?v=0.1.0-alpha.3-outland';
import {compileTravelers,groundedTraveler,townOutfits,townResidents,travelPosition} from './npc-travel.js?v=0.1.0-alpha.3-outland';
import {makeNameTag} from './name-tag.js?v=0.1.0-alpha.3-outland';
import {SPECTATOR_CAST,SPECTATOR_EMOTES,finishRoadSpectators,spectatorPlacement,steepRoadSpectators} from './road-spectators.js?v=ride-balance1';
import {LazyModelCatalog} from './lazy-model-catalog.js?v=0.1.0-alpha.3-outland';
import {decodeAsset} from './asset-decode.js?v=ride-balance1';
import {patrolPosition,npcTemplateKey} from './npc-patrols.js?v=0.1.0-alpha.3-outland';
export const NPC_LIMIT=8,NPC_DISTANCE_METRES=90;
export const NPC_ROAD_MIN=10,NPC_ROAD_MAX=15;
export function roadNpcAnchors(graph){const anchors=[],cells=new Map();
 const add=(p,dx,dz,key)=>{const len=Math.hypot(dx,dz);if(len<.01)return;const cell=[Math.floor(p[0]/50),Math.floor(p[2]/50)];for(let x=-1;x<=1;x++)for(let z=-1;z<=1;z++)if((cells.get(`${cell[0]+x}/${cell[1]+z}`)||[]).some(q=>Math.hypot(q.x-p[0],q.z-p[2])<50))return;const seed=[...key].reduce((n,c)=>(n*31+c.charCodeAt(0))>>>0,0),a={id:key,x:p[0],y:p[1],z:p[2],dx:dx/len,dz:dz/len,seed};anchors.push(a);const k=cell.join('/'),list=cells.get(k)||[];list.push(a);cells.set(k,list);};
 for(const [index,e]of graph.edges.entries()){if(e[4]?.kind==='terrain-connector'||e[4]?.sources?.includes('terrain-connector'))continue;let at=Infinity;for(let i=1;i<e[2].length;i++){const a=e[2][i-1],b=e[2][i],length=Math.hypot(b[0]-a[0],b[2]-a[2]);at+=length;if(at>worldUnits(180)){add(a,b[0]-a[0],b[2]-a[2],`road-${graph.mapId}-${index}-${i}`);at=0;}}}
 for(const s of graph.settlements.filter(s=>!s.unavailable)){const e=graph.edges.find(e=>e[0]===s.node||e[1]===s.node);if(!e)continue;const path=e[0]===s.node?e[2]:e[2].slice().reverse();if(path.length>1)add(s.point,path[1][0]-path[0][0],path[1][2]-path[0][2],s.id);}
 return anchors;
}
export function npcPlacement(anchor,{origin,floor,water,blocked=()=>false}){
 const side=anchor.seed%2?1:-1;
 for(const metres of[12.5,10.5,14.5])for(const sign of[side,-side]){const offset=worldUnits(metres)*sign,wx=anchor.x-anchor.dz*offset,wz=anchor.z+anchor.dx*offset,x=wx-origin.x,z=wz-origin.z,y=floor(x,z,anchor.y);if(!Number.isFinite(y)||Math.abs(y-anchor.y)>worldUnits(2))continue;const liquid=water(x,z);if(liquid&&liquid.height-y>worldUnits(.1))continue;const l=floor(x+.35,z,y),r=floor(x-.35,z,y);if(!Number.isFinite(l)||!Number.isFinite(r)||Math.abs(l-r)>worldUnits(.4)||blocked(x,y,z))continue;return{x:wx,y,z:wz,heading:Math.atan2(wx-anchor.x,wz-anchor.z)};}
 return null;
}
// The appearance is deterministic for each road anchor, shared across riders.
export const NPC_SPECIES=['rabbit','sheep','boar','gnoll','peasant'];
export function npcSpecies(anchor){return NPC_SPECIES[anchor.seed%NPC_SPECIES.length];}
function random(motion){let n=motion.seed;n^=n<<13;n^=n>>>17;n^=n<<5;motion.seed=n>>>0;return motion.seed/4294967296;}
export function npcMotion(anchor,position,now=0,speed=.7){const motion={anchor,position:{...position},home:{...position},heading:position.heading||0,seed:anchor.seed||1,state:'idle',last:now,speed};motion.until=now+5000+random(motion)*10000;return motion;}
export function npcWanderPosition(motion,dt,{origin,floor,water,blocked=()=>false}){
 const p=motion.position,a=motion.anchor,step=worldUnits(motion.speed)*dt,x=p.x-Math.sin(motion.heading)*step,z=p.z-Math.cos(motion.heading)*step;
 const lateral=(-(x-a.x)*a.dz+(z-a.z)*a.dx)*M,homeLateral=(-(motion.home.x-a.x)*a.dz+(motion.home.z-a.z)*a.dx)*M;
 if(Math.sign(lateral)!==Math.sign(homeLateral)||Math.abs(lateral)<NPC_ROAD_MIN||Math.abs(lateral)>NPC_ROAD_MAX||Math.hypot(x-motion.home.x,z-motion.home.z)*M>5)return null;
 const lx=x-origin.x,lz=z-origin.z,y=floor(lx,lz,p.y);if(!Number.isFinite(y)||Math.abs(y-p.y)>worldUnits(.25))return null;
 const liquid=water(lx,lz);if(liquid&&liquid.height-y>worldUnits(.1))return null;
 const left=floor(lx+.35,lz,y),right=floor(lx-.35,lz,y);if(!Number.isFinite(left)||!Number.isFinite(right)||Math.abs(left-right)>worldUnits(.4)||blocked(lx,y,lz))return null;
 return{x,y,z};
}
export function updateNpcMotion(motion,now,samples){
 const dt=Math.min(.2,Math.max(0,(now-motion.last)/1000));motion.last=now;
 if(now>=motion.until){if(motion.state==='idle'){motion.state='walk';motion.until=now+2000+random(motion)*1000;
  // Choose a direction whose full walk remains in the roadside band.
  const distance=worldUnits(motion.speed)*(motion.until-now)/1000,a=motion.anchor,p=motion.position;
  for(let attempt=0;attempt<16;attempt++){motion.heading=random(motion)*Math.PI*2;const x=p.x-Math.sin(motion.heading)*distance,z=p.z-Math.cos(motion.heading)*distance,lateral=(-(x-a.x)*a.dz+(z-a.z)*a.dx)*M,side=(-(motion.home.x-a.x)*a.dz+(motion.home.z-a.z)*a.dx)*M;if(Math.sign(lateral)===Math.sign(side)&&Math.abs(lateral)>=NPC_ROAD_MIN&&Math.abs(lateral)<=NPC_ROAD_MAX&&Math.hypot(x-motion.home.x,z-motion.home.z)*M<=5)break;}
 }else{motion.state='idle';motion.until=now+5000+random(motion)*10000;}}
 if(motion.state==='walk'){const next=npcWanderPosition(motion,dt,samples);if(next)motion.position=next;else{motion.state='idle';motion.until=now+5000+random(motion)*10000;}}
 return motion.state;
}
export class AmbientNPCs{
 constructor(scene,origin,samples){Object.assign(this,{scene,origin,samples});this.limit=NPC_LIMIT;this.poseClock=new FrameLimiter(30);this.placementCache=new Map();this.anchors=[];this.live=new Map();this.templates=new Map();this.requests=new Map();this.failed=new Map();this.tiles=new Map();this.generation=0;this.controller=new AbortController();this.nextRefresh=0;this.travelers=[];}
 setLimit(limit){if(![4,8,16].includes(limit))return false;this.limit=limit;this.nextRefresh=0;return true;}
 setQuestActors(actors){this.questActors=actors;this.nextRefresh=0;}
 setTrialActors(segments){
  this.trialActors=new Map(segments.flatMap(({mapId,trial})=>
   [trial.challenger,trial.finishActor].filter(Boolean).map(actor=>[actor.id,{...actor,mapId}])));
  this.finishSpectators=segments.flatMap(finishRoadSpectators);
  this.nextRefresh=0;
  this.warmTrialActor();
 }
 async load(){
  const pack=this.assetPack;
  if(pack){
   if(!pack.creatureCatalogUrl)return;
   const response=await fetchAsset(pack.creatureCatalogUrl,this.controller.signal);
   if(!response.ok)throw Error('Creature catalog HTTP '+response.status);
   const catalog=await response.json();
   if(catalog.mapId!==this.mapId||catalog.build!==pack.terrain.build||catalog.creatureBuild!==pack.terrain.build)throw Error('Mismatched continent creature catalog');
   const pending={},ids=new Set();
   for(const a of Object.values(catalog.appearances)){
    pending[a.model]={type:'m2',name:'native/creatures/'+a.model+'.m2'};
    for(const id of [a.model,...a.textures,a.bakeTexture,a.hairTexture,a.furTexture])if(id)ids.add(id);
   }
   for(const a of [...Object.values(catalog.appearances),...Object.values(catalog.equipment??{}).map(equipment=>({equipment}))])for(const item of a.equipment??[]){
    pending[item.model]={type:'m2',name:'native/equipment/'+item.model+'.m2'};
    for(const id of [item.model,item.texture,...item.textures??[]])if(id)ids.add(id);
   }
   pack.registerAssetFiles([...ids]);
   const read=async(id,signal)=>{
    const r=await fetchAsset(pack.assetUrl(Number(id)),signal);if(!r.ok)throw Error(`Creature ${id}: HTTP ${r.status}`);
    return decodeAsset('blte',[await r.arrayBuffer()],{signal});
   };
   const lazy=new LazyModelCatalog({pending,models:catalog.renderModels,files:catalog.creatureFiles,
    register:ids=>pack.registerAssetFiles(ids),fetchBytes:id=>read(id,this.controller.signal),decode:(type,bytes)=>decodeAsset(type,[bytes])});
   if(this.assetPack!==pack)return;
   this.catalog=catalog;this.creatureModels=lazy;this.creatureRead=read;this.creatureDirectory=new URL('./',pack.creatureCatalogUrl);
   this.spectatorDisplays=new Set();return;
  }
  if(this.classicCatalog){this.catalog=this.classicCatalog;return;}
  if(!this.loading)this.loading=(async()=>{
   const signal=this.controller.signal;
   const readOutfits=file=>fetch(new URL('./data/creatures/'+file+'.json',import.meta.url),{signal,cache:'no-store'}).then(r=>{
    if(!r.ok)throw Error(file+' HTTP '+r.status);
    return r.json();
   }).catch(error=>{if(error.name!=='AbortError')console.warn(file,error);return null;});
   const supplements=Promise.all(['outdoor-npcs','outdoor-humanoids','hyjal-population'].map(readOutfits));
   const r=await fetchAsset(new URL('./data/creatures/catalog.json',import.meta.url).href,signal);
   if(!r.ok)throw Error('Creature catalog HTTP '+r.status);
   const catalog=await r.json(),[outdoors,humanoids,hyjal]=await supplements;
   signal.throwIfAborted();
   if(outdoors?.build===catalog.build&&outdoors.creatureBuild===catalog.creatureBuild){
    catalog.outdoorSpawns=outdoors.spawns;
    this.guardOutfit=Object.values(outdoors.spawns).find(spawn=>spawn.display===1598)?.outfit;
    Object.assign(catalog.creatureFiles,outdoorOutfitFiles(outdoors));
   }
   if(humanoids?.build===catalog.build&&humanoids.creatureBuild===catalog.creatureBuild){
    catalog.outdoorHumanoids=humanoids;
    Object.assign(catalog.creatureFiles,outdoorOutfitFiles(humanoids));
   }
   if(hyjal?.build===catalog.build&&hyjal.creatureBuild===catalog.creatureBuild){
    catalog.hyjalTiles=hyjal.tiles;
    Object.assign(catalog.templates,hyjal.templates);
    Object.assign(catalog.appearances,hyjal.appearances);
    Object.assign(catalog.renderModels,hyjal.renderModels);
    Object.assign(catalog.creatureFiles,hyjal.creatureFiles);
   }
   Object.assign(catalog.creatureFiles,outdoorOutfitFiles({creatureBuild:catalog.creatureBuild,outfits:townOutfits}));
   configureAssetSources(catalog);
   this.catalog=catalog;this.classicCatalog=catalog;
   this.spectatorDisplays=new Set(SPECTATOR_CAST.flatMap(([entry])=>catalog.templates[entry]?.displays??[]));
  })();
  return this.loading;
 }
 warmTrialActor(){
  if(!this.catalog||![...this.trialActors?.values()??[]].some(actor=>actor.mapId===this.mapId))return;
  const template=this.catalog.templates[4495],display=template?.displays[0],appearance=this.catalog.appearances[display];
  if(appearance)this.requestTemplate({display,appearance});
 }
 async setLocation(location,assetPack=null){const changedPack=this.assetPack!==assetPack;this.assetPack=assetPack;this.catalog=null;this.creatureModels=null;this.creatureRead=null;this.creatureDirectory=null;const generation=++this.generation;this.clear();if(changedPack){for(const template of this.templates.values())this.disposeTemplate(template);this.templates.clear();this.failed.clear();}for(const request of this.requests.values())request.abort();this.requests.clear();for(const tile of this.tiles.values())tile.controller.abort();this.tiles.clear();this.mapId=location.mapId;this.questActors=location.questActors;this.nextRefresh=0;this.travelers=[];this.spectators=[];this.roadGraph=null;this.travelRetryAt=0;this.travelLoading=null;try{await this.load();if(generation!==this.generation)return;this.warmTrialActor();}catch(error){if(error.name!=='AbortError')console.warn('Native creature catalog',error);}}
 refreshTravel(now){
  if(!this.samples.roads||this.travelLoading||now<this.travelRetryAt)return;
  const generation=this.generation,mapId=this.mapId;
  this.travelLoading=Promise.resolve().then(()=>this.samples.roads(mapId)).then(graph=>{
   if(this.generation!==generation||this.controller.signal.aborted)return;
   this.travelRetryAt=now+(graph?30000:15000);
   if(graph&&graph!==this.roadGraph){
    this.roadGraph=graph;
    this.travelers=mapId===0?compileTravelers(graph):[];
    this.spectators=steepRoadSpectators(graph.data);
    this.nextRefresh=0;
   }
  }).catch(error=>{
   if(this.generation!==generation||this.controller.signal.aborted)return;
   this.travelRetryAt=now+15000;
   console.warn('Travel routes could not load',error);
  }).finally(()=>{if(this.generation===generation)this.travelLoading=null;});
 }
 spectatorCandidates(x,z){
  const radius=worldUnits(NPC_DISTANCE_METRES);
  const finish=(this.finishSpectators??[]).filter(anchor=>anchor.mapId===this.mapId);
  return [...finish,...(this.spectators??[])].filter(a=>Math.hypot(a.x-x,a.z-z)<radius).map(anchor=>{
   const [entry,voice]=SPECTATOR_CAST[anchor.seed%SPECTATOR_CAST.length],template=this.catalog.templates[entry],display=template.displays[0];
   const appearance={...this.catalog.appearances[display],...this.catalog.outdoorHumanoids?.outfits[display],spectatorEmotes:true};
   return {row:[anchor.seed,[entry],anchor.x,anchor.y,anchor.z,0,0,0],template,display,appearance,spectator:anchor,voice};
  }).filter(c=>Array.isArray(c.appearance.visibleGeosets));
 }
 patrolCandidates(x,z,seconds){
  const candidates=[],seen=new Set();
  for(const tile of this.tiles.values())for(const row of tile.spawns??[]){
   const route=this.catalog.patrols?.[row[12]];
   if(!route||seen.has(row[0]))continue;seen.add(row[0]);
   const point=patrolPosition(route,seconds,row[0]);if(!point)continue;
   const moving=row.slice();moving.splice(2,3,point.x,point.y,point.z);
   const [candidate]=creatureCandidates([{key:tile.key,spawns:[moving]}],this.catalog,x,z,NPC_DISTANCE_METRES);
   if(candidate)candidates.push({...candidate,patrol:route});
  }
  return candidates.sort((a,b)=>a.distance-b.distance);
 }
 scheduledCandidates(x,z,worldMinute){
  const candidates=[],radius=worldUnits(NPC_DISTANCE_METRES);
  for(const itinerary of this.travelers){
   if(this.questActors?.has(String(itinerary.guid)))continue;
   const point=travelPosition(itinerary,worldMinute);
   if(Math.hypot(point.x-x,point.z-z)>=radius)continue;
   const {guid,entry,display}=itinerary;
   const row=[guid,[entry],point.x,point.y,point.z,0,0,2,0,0,display];
   const fallbackOutfit=townOutfits[display]??this.guardOutfit;
   const [candidate]=creatureCandidates([{spawns:[row]}],this.catalog,x,z,NPC_DISTANCE_METRES,{fallbackOutfit});
   if(candidate)candidates.push({...candidate,itinerary});
  }
  return candidates;
 }
 townCandidates(x,z){
  if(this.mapId!==0)return [];
  const candidates=[],radius=worldUnits(NPC_DISTANCE_METRES);
  for(const tile of this.tiles.values())for(const row of tile.spawns||[]){
   if(!townResidents.has(row[0])||this.questActors?.has(String(row[0]))||Math.hypot(row[2]-x,row[4]-z)>=radius)continue;
   const template=this.catalog.templates[row[1][0]],display=row[10]||template?.displays[row[0]%template.displays.length];
   const [candidate]=creatureCandidates([{key:tile.key,spawns:[row]}],this.catalog,x,z,NPC_DISTANCE_METRES,{fallbackOutfit:townOutfits[display]});
   if(candidate)candidates.push({...candidate,townResident:true});
  }
  return candidates.sort((a,b)=>a.distance-b.distance);
 }
 refreshTiles(x,z){
  const keys=new Set(nearbyCreatureTiles(this.mapId,x,z));
  for(const [key,tile] of this.tiles)if(!keys.has(key)){tile.controller.abort();this.tiles.delete(key);}
  for(const key of keys){
   const supplement=this.catalog.hyjalTiles?.[key],baseline=this.catalog.tiles[key],existing=this.tiles.get(key);
   if((!baseline&&!supplement)||(existing&&!(existing.retryAt<=performance.now())))continue;
   const tile=existing??{key,controller:new AbortController(),spawns:supplement??[]};
   tile.retryAt=Infinity;
   this.tiles.set(key,tile);
   if(!baseline)continue;
   (async()=>{
    const response=await fetchAsset(this.creatureDirectory?new URL(key.replaceAll('/','-')+'.json',this.creatureDirectory).href:new URL('./data/creatures/'+key.replaceAll('/','-')+'.json',import.meta.url).href,tile.controller.signal);
    if(!response.ok)throw Error('Spawn tile HTTP '+response.status);
    const data=await response.json();
    tile.controller.signal.throwIfAborted();
    if(data.build!==this.catalog.build||data.key!==key)throw Error('Mismatched spawn tile');
    tile.spawns=[...data.spawns,...(supplement??[])];
    this.nextRefresh=0;
   })().catch(error=>{
    if(error.name!=='AbortError'){
     tile.retryAt=performance.now()+15000;
     console.warn('Creature spawns',key,error);
    }
   });
  }
 }
 requestTemplate(candidate){
  const id=npcTemplateKey(candidate);
  if(this.templates.has(id)||this.requests.has(id)||this.requests.size>=(this.creatureModels?1:2)||performance.now()<(this.failed.get(id)||0))return;
  const catalog=this.catalog,known=catalog.renderModels?.[candidate.appearance.model];
  const definition=known?Promise.resolve(known):this.creatureModels?.request(candidate.appearance.model,'m2');
  if(!definition)return;
  const controller=new AbortController(),read=this.creatureRead;
  this.requests.set(id,controller);
  definition.then(async info=>{
   controller.signal.throwIfAborted();
   const appearance={...candidate.appearance,spectatorEmotes:candidate.appearance.spectatorEmotes||this.spectatorDisplays?.has(candidate.display)};
   if(this.creatureModels){
    appearance.equipment=[];
    for(const item of candidate.appearance.equipment??[]){
     const equipment=await this.creatureModels.request(item.model,'m2');
     if(!equipment)throw Error('Equipment metadata unavailable: '+item.model);
     appearance.equipment.push({...item,skin:equipment.skins[0],textures:equipment.textures});
    }
    appearance.animations={0:'clip',4:'walk',5:'run'};
   }
   return loadNativeCreature(appearance,info,controller.signal,read?file=>read(file,controller.signal):undefined);
  })
   .then(template=>{if(this.controller.signal.aborted||controller.signal.aborted||this.catalog!==catalog){this.disposeTemplate(template);return;}this.templates.set(id,template);this.nextRefresh=0;})
   .catch(error=>{if(error.name!=='AbortError'){this.failed.set(id,performance.now()+60000);console.warn('Native creature appearance',id,error);}})
   .finally(()=>{if(this.requests.get(id)===controller)this.requests.delete(id);this.nextRefresh=0;});
 }

 create(anchor,position){const template=this.templates.get(npcTemplateKey(anchor));if(!template)return null;const root=cloneSkinned(template.scene),materials=[],loadVisibility={value:0},skeletons=new Set(),phase=(anchor.seed%1000)/1000;
 root.traverse(o=>{if(o.isMesh){o.customDepthMaterial=fadeMaterial(new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking}),{visibility:loadVisibility});o.frustumCulled=false;if(o.isSkinnedMesh)skeletons.add(o.skeleton);const clone=m=>{const material=m.clone();material.transparent=true;material.opacity=0;materials.push(material);return material;};o.material=Array.isArray(o.material)?o.material.map(clone):clone(o.material);}});
 root.userData.loadFadeManaged=true;root.name=anchor.template.name;root.position.set(position.x-this.origin.x,position.y+.006,position.z-this.origin.z);root.rotation.y=position.heading;root.scale.setScalar(worldUnits(nativeCreatureScale(anchor.template,anchor.appearance)));const mixer=new THREE.AnimationMixer(root),idleClip=template.clip,idle=idleClip?mixer.clipAction(idleClip):null,walk=template.walk?mixer.clipAction(template.walk):null,run=template.run?mixer.clipAction(template.run):walk;idle?.play();const speed=Math.min(1.1,Math.max(.4,template.speed));if(walk)walk.timeScale=speed/template.speed;mixer.setTime(phase*(idleClip?.duration||1));root.updateMatrixWorld(true);root.traverse(o=>{o.updateMatrix();o.matrixAutoUpdate=false;});root.matrixAutoUpdate=true;this.scene.add(root);return{root,materials,loadVisibility,phase,anchor,appearedAt:performance.now(),skeletons,mixer,idle,walk,run,nativeRunSpeed:template.runSpeed||template.speed,nativeWalkSpeed:template.speed,motion:{...npcMotion(anchor,position,performance.now(),speed),radius:!anchor.questActor&&!anchor.flightMaster&&anchor.row[7]===1?Math.min(anchor.row[6],worldUnits(5)):0}};
 }
 update(now,active,rider,camera,worldMinute=0,clockRunning=true,bike={}){if(!active){for(const npc of this.live.values())npc.root.visible=false;return;}if(!this.catalog||this.mapId===undefined)return;
  this.refreshTravel(now);
  if(now>=this.nextRefresh){this.nextRefresh=now+1000;const x=rider.x+this.origin.x,z=rider.z+this.origin.z,wanted=new Set();this.refreshTiles(x,z);
   const revision=this.samples.revision?.()??0;
   if(this.placementRevision!==revision){this.placementRevision=revision;this.placementCache.clear();}
   const started=performance.now(),occupied=[];
   let unfinished=false,probes=0;
   const scheduled=new Set(this.travelers.map(itinerary=>itinerary.guid));
   const towns=this.townCandidates(x,z),townIds=new Set(towns.map(candidate=>candidate.row[0]));
   const ordinary=creatureCandidates(this.tiles.values(),this.catalog,x,z,NPC_DISTANCE_METRES)
    .filter(candidate=>!this.catalog.patrols?.[candidate.row[12]])
    .filter(candidate=>!this.questActors?.has(String(candidate.row[0]))&&!scheduled.has(candidate.row[0])&&!townIds.has(candidate.row[0]));
   const near=[
    ...this.spectatorCandidates(x,z),
    ...this.scheduledCandidates(x,z,worldMinute),
    ...this.patrolCandidates(x,z,now/1000),
    ...ordinary.filter(candidate=>candidate.flightMaster),
    ...towns,
    ...ordinary.filter(candidate=>!candidate.flightMaster)
   ];
   for(const actor of this.questActors?.values()??[]){
    const [ax,,az]=actor.point;
    if(Math.hypot(ax-x,az-z)>=worldUnits(NPC_DISTANCE_METRES))continue;
    const row=this.tiles.get(actor.tile)?.spawns.find(row=>String(row[0])===actor.id);
    if(!row)continue;
    const [candidate]=creatureCandidates([{key:actor.tile,spawns:[row]}],this.catalog,row[2],row[4],1,{fallbackOutfit:actor.outfit});
    if(candidate)near.unshift({...candidate,questActor:actor});
   }
   for(const actor of this.trialActors?.values()??[]){
    const [ax,,az]=actor.point;
    if(actor.mapId!==this.mapId||Math.hypot(ax-x,az-z)>=worldUnits(NPC_DISTANCE_METRES))continue;
    const template=this.catalog.templates[actor.entry],display=template?.displays[0],appearance=this.catalog.appearances[display];
    if(!appearance)continue;
    const [actorX,actorY,actorZ]=actor.point;
    const row=[actor.entry,[actor.entry],actorX,actorY,actorZ,0,0,0];
    near.unshift({row,template,display,appearance,trialActor:actor,voice:'7/0'});
   }
   for(const candidate of near){
    if(wanted.size>=this.limit)break;
    const id=candidate.trialActor?.id??candidate.spectator?.id??String(candidate.row[0]),npc=this.live.get(id);
    let walking=null;
    if(candidate.itinerary||candidate.patrol){
     walking=groundedTraveler(candidate.patrol?patrolPosition(candidate.patrol,now/1000,candidate.row[0]):travelPosition(candidate.itinerary,worldMinute),{origin:this.origin,...this.samples});
     if(!walking)continue;
    }
    if(!npc&&!candidate.itinerary&&(!this.placementCache.has(id)||((candidate.townResident||candidate.trialActor||candidate.spectator)&&!this.placementCache.get(id)))){
     if(probes&&performance.now()-started>=2){unfinished=true;break;}
     probes++;
     const [, ,x,y,z,yaw]=candidate.row;
     const actor=candidate.questActor||candidate.trialActor;
     if(candidate.spectator){
      this.placementCache.set(id,spectatorPlacement(candidate.spectator,{origin:this.origin,...this.samples}));
     }else if(actor){
      const [x,height,z]=actor.point;
      const y=this.samples.floor(x-this.origin.x,z-this.origin.z,height);
      this.placementCache.set(id,Number.isFinite(y)?{x,y,z,heading:actor.heading??Math.PI+yaw}:null);
     }else if(candidate.townResident){
      this.placementCache.set(id,originalSpawnPlacement(candidate.row,{origin:this.origin,...this.samples,outdoors:()=>true},candidate.template));
     }else{
     this.placementCache.set(id,candidate.flightMaster?{x,y,z,heading:Math.PI+yaw}:
       originalSpawnPlacement(candidate.row,{origin:this.origin,...this.samples},candidate.template));
     }
    }
    const home=walking??npc?.motion.home??this.placementCache.get(id);
    if(!home||occupied.some(other=>spawnsOverlap(home,other)))continue;
    occupied.push(home);
    if(npc){wanted.add(id);continue;}
    if(!this.templates.has(npcTemplateKey(candidate))){this.requestTemplate(candidate);continue;}
    if([...this.live.values()].some(other=>wanted.has(other.anchor.id)&&spawnsOverlap(home,other.motion.position)))continue;
    const created=this.create({...candidate,id,seed:candidate.row[0]},home);
    if(created){
     if(candidate.spectator||candidate.trialActor){
      const template=this.templates.get(npcTemplateKey(candidate));
      const names=candidate.trialActor?['EmoteCheer']:Object.values(SPECTATOR_EMOTES);
      created.spectatorEmotes=names.map(key=>template[key]).filter(Boolean);
      created.nextEmote=now;
     }
     if(candidate.itinerary||candidate.townResident||candidate.trialActor||candidate.questActor){
      created.tag=makeNameTag(candidate.template.name,{npc:true});
      created.tag.sprite.visible=false;
      const bounds=this.catalog.renderModels[candidate.appearance.model]?.bounds;
      created.tag.sprite.position.y=bounds?bounds[5]*M+.23:1.9;
      created.root.add(created.tag.sprite);
     }
     this.live.set(id,created);wanted.add(id);
    }
   }
   if(unfinished){
    this.nextRefresh=now;
    for(const candidate of near){
     if(wanted.size>=this.limit)break;
     const id=candidate.trialActor?.id??candidate.spectator?.id??String(candidate.row[0]),npc=this.live.get(id);
     if(!npc||wanted.has(id)||occupied.some(other=>spawnsOverlap(npc.motion.home,other)))continue;
     occupied.push(npc.motion.home);
     wanted.add(id);
    }
   }
   for(const[id,npc]of this.live)if(!wanted.has(id)){this.remove(npc);this.live.delete(id);}const used=new Set([...this.live.values()].map(n=>npcTemplateKey(n.anchor)));for(const[id,template]of this.templates){if(this.templates.size<=24)break;if(!used.has(id)){this.templates.delete(id);this.disposeTemplate(template);}}
  }
  const animate=this.poseClock.shouldRun(now);
  for(const npc of this.live.values()){
   const itinerary=npc.anchor.itinerary,patrol=npc.anchor.patrol;
   const previous=npc.renderState??npc.motion.state,dt=Math.min(.2,Math.max(0,(now-npc.motion.last)/1000));
   if((itinerary||patrol)&&animate){
    const point=groundedTraveler(patrol?patrolPosition(patrol,now/1000,npc.anchor.row[0]):travelPosition(itinerary,worldMinute),{origin:this.origin,...this.samples});
    npc.motion.grounded=Boolean(point);
    if(point){npc.motion.position=point;npc.motion.heading=point.heading;npc.motion.state=patrol||clockRunning?point.state:'idle';if(npc.walk)npc.walk.timeScale=point.speed/npc.nativeWalkSpeed;if(npc.run)npc.run.timeScale=point.speed/npc.nativeRunSpeed;}
    npc.motion.last=now;
   }
   const p=npc.motion.position;
   const distance=Math.hypot(p.x-this.origin.x-rider.x,p.z-this.origin.z-rider.z)*M;
   npc.root.visible=distance<NPC_DISTANCE_METRES&&npc.motion.grounded!==false;
   if(npc.tag)npc.tag.sprite.visible=distance<14;
   const opacity=Math.min(1,Math.max(0,(NPC_DISTANCE_METRES-distance)/15))*fadeProgress(npc.appearedAt===undefined?1.5:(now-npc.appearedAt)/1000);if(npc.loadVisibility)npc.loadVisibility.value=fadeProgress((now-npc.appearedAt)/1000);for(const m of npc.materials){m.opacity=opacity;const fading=opacity<1;if(m.transparent!==fading){m.transparent=fading;m.needsUpdate=true;}}if(!animate||!npc.root.visible)continue;
   let state=itinerary||patrol?npc.motion.state:updateSpawnMotion(npc.motion,now,{origin:this.origin,...this.samples});
   const next=npc.walk?yieldToBike(npc.yieldState??={},npc.motion.position,dt,{rider:{x:rider.x,z:rider.z,...bike},origin:this.origin,...this.samples,seed:npc.anchor.row?.[0]??1}):npc.motion.position;
   if(next.yielding){state='walk';npc.walk.timeScale=1.6/npc.nativeWalkSpeed;}
   else if(npc.walk&&!itinerary&&!patrol)npc.walk.timeScale=npc.motion.speed/npc.nativeWalkSpeed;
   if(npc.anchor.trialActor||npc.spectatorEmotes)npc.motion.heading=Math.atan2(p.x-this.origin.x-rider.x,p.z-this.origin.z-rider.z);
   if(npc.spectatorEmotes)this.updateSpectator(npc,now,rider,distance);
   if(previous!==state){const from=previous==='run'?npc.run:previous==='walk'?npc.walk:npc.idle,to=state==='run'?npc.run:state==='walk'?npc.walk:npc.idle;to?.reset().fadeIn(.2).play();from?.fadeOut(.2);}
   npc.root.position.set(next.x-this.origin.x,next.y+.006,next.z-this.origin.z);npc.root.rotation.y=next.yielding?next.heading:npc.motion.heading;
   npc.renderState=state;
   npc.mixer.update(dt);npc.root.traverse(o=>{if(o.isBone)o.updateMatrix();});npc.root.updateMatrix();npc.root.updateMatrixWorld(true);
  }
 }
 updateSpectator(npc,now,rider,distance){
  if(npc.emote&&now>=npc.emoteEnds){
   npc.emote.fadeOut(.16);
   npc.idle?.reset().fadeIn(.16).play();
   npc.emote=null;
  }
  if(npc.emote||distance>35||now<npc.nextEmote||!npc.spectatorEmotes.length)return;
  const pool=npc.spectatorEmotes.filter(clip=>clip!==npc.lastEmote);
  const clip=pool.length?pool[Math.floor(Math.random()*pool.length)]:npc.spectatorEmotes[0];
  npc.lastEmote=clip;
  npc.emote=npc.mixer.clipAction(clip).reset().setLoop(THREE.LoopOnce,1);
  npc.emote.clampWhenFinished=true;
  npc.emote.fadeIn(.16).play();
  npc.idle?.fadeOut(.16);
  npc.emoteEnds=now+clip.duration*1000;
  npc.nextEmote=npc.emoteEnds+2000+Math.random()*3000;
  const p=npc.motion.position,dx=p.x-this.origin.x-rider.x,dz=p.z-this.origin.z-rider.z;
  const heading=rider.heading??0,pan=distance>0?(-dx*Math.cos(heading)+dz*Math.sin(heading))*M/distance:0;
  this.samples.emoteAudio?.(npc.anchor.voice,clip.name,distance,pan);
 }
 remove(npc){npc.tag?.dispose();npc.root.traverse(o=>o.customDepthMaterial?.dispose());this.scene.remove(npc.root);npc.mixer.stopAllAction();npc.mixer.uncacheRoot(npc.root);for(const material of npc.materials)material.dispose();for(const skeleton of npc.skeletons)skeleton.dispose();}
 clear(){this.placementCache.clear();for(const npc of this.live.values())this.remove(npc);this.live.clear();}
 disposeTemplate({scene}){const geometries=new Set(),materials=new Set(),textures=new Set(),images=new Set(),skeletons=new Set();scene.traverse(o=>{if(o.isMesh){if(o.skeleton)skeletons.add(o.skeleton);geometries.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:[o.material]){materials.add(m);for(const v of Object.values(m))if(v?.isTexture){textures.add(v);if(v.image?.close)images.add(v.image);}}}});for(const g of geometries)g.dispose();for(const m of materials)m.dispose();for(const t of textures)t.dispose();for(const i of images)i.close();for(const s of skeletons)s.dispose();}
 dispose(){this.controller.abort();for(const r of this.requests.values())r.abort();for(const t of this.tiles.values())t.controller.abort();this.clear();for(const template of this.templates.values())this.disposeTemplate(template);this.templates.clear();this.tiles.clear();}
}
