import {treeHalf} from './woodland.js?v=regional-landscape1';
import {splitGrass,splitWoW} from './grass-assets.js';
import {configureNativeBlend} from './native-blending.js?v=0.1.0-alpha.3-outland';
import {AnimatedScenery} from './animated-scenery.js?v=ride-balance1';
import {LiftTransports} from './lift-transports.js?v=0.1.0-alpha.3-outland';
import {ShipTransports} from './ship-transports.js?v=0.1.0-alpha.3-outland';
import {InstanceLoadFade,fadeMaterial,textureFadeMaterial,assetFadeClock} from './asset-fade.js?v=0.1.0-alpha.3-outland';
import {accelerateCollider} from './collision-raycast.js?v=0.1.0-alpha.3-outland';
import {GroundDetailJob,GRASS_RADIUS,GRASS_FADE_START,keepPlacedVegetation} from './ground-detail.js?v=0.1.0-alpha.3-outland';
import * as THREE from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {ReferenceCatalog} from './reference-vegetation.js?v=mapcache1';
import {registerRetail,retailURL} from './retail-vegetation.js?v=plants3';
import {fetchAsset} from './assets.js?v=0.1.0-alpha.3-outland';
import {decodeAsset} from './asset-decode.js?v=ride-balance1';
import {largePlacement,classifyObject,isFlightStand,isLighthouseBeam} from './object-formats.js?v=0.1.0-alpha.3-outland';
import {StreetlampLights} from './streetlamp-lights.js?v=0.1.0-alpha.3-outland';
import {bindWaterfallMaterial,updateWaterfallMaterial} from './native-waterfall.js?v=0.1.0-alpha.3-outland';
import {NativeWaterfallSpray,waterfallImpact} from './native-waterfall-spray.js?v=0.1.0-alpha.3-outland';
import {readWaterSettings,waterSettings} from './water-settings.js?v=0.1.0-alpha.3-outland';
import {worldUnits} from './units.js?v=0.1.0-alpha.3-outland';
import {MAX_STEP_HEIGHT_METRES} from './riding.js?v=ride-balance1';
import {structureSoundSurface} from './surface-audio.js?v=0.1.0-alpha.3-outland';
import {insideLocation} from './start-locations.js?v=0.1.0-alpha.3-outland';
import {bridgeDeckGeometry} from './bridge-support.js?v=0.1.0-alpha.3-outland';
import {IRONFORGE_MODEL,IRONFORGE_GATE_GROUPS,IRONFORGE_PORTAL_CAPS,ironforgeEntranceSupports} from './ironforge-entrance.js?v=0.1.0-alpha.3-outland';
import {hyjalPassageSupport} from './hyjal-passage-support.js?v=0.1.0-alpha.3-outland';
import {easternKingdomsPassageSupport} from './eastern-kingdoms-passage-support.js?v=0.1.0-alpha.3-outland';
import {raceMarkerPlacement,RACE_MARKER_FILE} from './race-venue.js?v=0.1.0-alpha.3-outland';
const MAP_BASE=1600/3*32,CELL=64;
const SUPPORT_RADIUS=worldUnits(.12),DIAGONAL=SUPPORT_RADIUS/Math.SQRT2;
const SUPPORT_OFFSETS=[[SUPPORT_RADIUS,0],[-SUPPORT_RADIUS,0],[0,SUPPORT_RADIUS],[0,-SUPPORT_RADIUS],[DIAGONAL,DIAGONAL],[-DIAGONAL,DIAGONAL],[DIAGONAL,-DIAGONAL],[-DIAGONAL,-DIAGONAL]];
// Native unreachable/occluder groups are not normal visible city geometry.
// Loading every interior group had exposed oversized copies high above Stormwind.
export function renderableWMOGroup(group){return !(group.flags&(0x80|0x4000000));}
export function placementMatrix(p,origin={x:0,z:0}){
  if(p.nativeMatrix){
    const matrix=new THREE.Matrix4().fromArray(p.nativeMatrix);
    matrix.elements[12]-=origin.x;matrix.elements[14]-=origin.z;
    return matrix;
  }
  // MODF/MDDF angles are native pitch, yaw, roll, not viewer X/Y/Z.
  // Conjugating Rz(yaw+180)*Ry(pitch)*Rx(roll) into our [x,z,-y]
  // vertex basis gives Ry(yaw+90)*Rz(-pitch)*Rx(roll). Swapping these
  // axes tipped scaled bridges away from their road landings.
  const q=new THREE.Quaternion().setFromEuler(new THREE.Euler(p.r[2]*Math.PI/180,(p.r[1]+90)*Math.PI/180,-p.r[0]*Math.PI/180,'YZX'));
  return new THREE.Matrix4().compose(new THREE.Vector3(),q,new THREE.Vector3(p.s,p.s,p.s)).setPosition(MAP_BASE-p.p[0]-origin.x,p.p[1],MAP_BASE-p.p[2]-origin.z);
}
export function groupWorldBounds(group,placement,origin={x:0,z:0}){const b=group.bounds;return new THREE.Box3(new THREE.Vector3(b[0],b[2],-b[4]),new THREE.Vector3(b[3],b[5],-b[1])).applyMatrix4(placementMatrix(placement,origin));}
function geometry(data,collision=false){const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(collision&&data.collisionPositions?data.collisionPositions:data.positions,3));g.setIndex(new THREE.BufferAttribute(collision?data.collision:data.indices,1));if(!collision){g.setAttribute('normal',new THREE.BufferAttribute(data.normals,3));g.setAttribute('uv',new THREE.BufferAttribute(data.uvs,2));}g.computeBoundingBox();g.computeBoundingSphere();if(collision&&data.collisionTree)g.userData.collisionTree=data.collisionTree;return g;}
function distance(p,x,z){if(p.bounds){const a=MAP_BASE-p.bounds[3],b=MAP_BASE-p.bounds[0],c=MAP_BASE-p.bounds[5],d=MAP_BASE-p.bounds[2];return Math.hypot(x-THREE.MathUtils.clamp(x,a,b),z-THREE.MathUtils.clamp(z,c,d));}return Math.hypot(MAP_BASE-p.p[0]-x,MAP_BASE-p.p[2]-z);}
export class WorldObjects{
  constructor(scene,origin,onStatus=()=>{},assetPack=null){
    this.scene=scene;this.origin=origin;this.onStatus=onStatus;this.tiles=new Map();this.models=new Map();this.textures=new Map();this.bins=new Map();this.pending=[];this.active=0;this.epoch=0;this.clock=0;this.placementRevision=0;this.lastUpdate=-1;this.loading=0;this.controller=new AbortController();this.ray=new THREE.Raycaster();this.vector=new THREE.Vector3();this.normal=new THREE.Vector3();this.normalMatrix=new THREE.Matrix3();this.collisionMaterial=new THREE.MeshBasicMaterial({side:THREE.DoubleSide});
    this.transports=new LiftTransports(origin);this.ships=new ShipTransports(origin);this.streetlamps=new StreetlampLights(scene);this.cityTextureJob=null;this.waterSettings=readWaterSettings();this.nativeSpray=new NativeWaterfallSpray(scene);
    this.referenceCatalog=new ReferenceCatalog(async id=>decodeAsset('m2-info',[await this.asset(id,this.controller.signal,true)],{signal:this.controller.signal}));
    this.detailAmount=100;this.detailRadius=GRASS_RADIUS;this.detailFade={value:new THREE.Vector2(worldUnits(GRASS_FADE_START),worldUnits(GRASS_RADIUS))};this.groupDefinitions=new Map();this.groupBoxes=new Map();this.setAssetPack(assetPack);
  }
  setAssetPack(assetPack){
    if(this.ready&&this.assetPack===assetPack)return;
    this.assetPack=assetPack;
    this.error=false;
    this.manifest=assetPack?.objects??this.classicManifest??null;
    this.ready=this.manifest?Promise.resolve():this.loadManifest();
  }
  async loadManifest(){try{const r=await fetchAsset(new URL('./data/objects-manifest.json',import.meta.url).href,this.controller.signal);if(!r.ok)throw Error('Object manifest HTTP '+r.status);this.classicManifest=registerRetail(await r.json());if(this.controller.signal.aborted||this.assetPack)return;this.manifest=this.classicManifest;this.onStatus();}catch(e){if(e.name!=='AbortError'&&!this.assetPack){this.error=true;console.error('Building/vegetation catalog',e);this.onStatus();}}}
  async asset(id,signal,reference=false){
    signal?.throwIfAborted();const file=reference?(this.referenceCatalog.files.has(Number(id))?{retail:true,maxBytes:32*1024*1024}:null):this.manifest?.files[id];if(!file)throw Error('Object outside manifest');
    const url=file.retail?retailURL(id):this.assetPack?.assetUrl(Number(id))??`/api/object/${id}`;
    await new Promise((resolve,reject)=>{const item={resolve,reject,signal};this.pending.push(item);this.pump();});
    try{signal?.throwIfAborted();const r=await fetchAsset(url,signal);if(!r.ok)throw Error(`Classic object ${id}: HTTP ${r.status}`);const b=await r.arrayBuffer();if(b.byteLength>file.maxBytes)throw Error('Oversized object');return b;}finally{this.active--;this.pump();}
  }
  pump(){while(this.active<3&&this.pending.length){const p=this.pending.shift();if(p.signal?.aborted){p.reject(p.signal.reason);continue;}this.active++;p.resolve();}}
  addTile(file){const key=`${file.mapId??1}/${file.x}/${file.y}`;if(this.tiles.has(key))return;const entry={file,controller:new AbortController(),placements:[]};this.tiles.set(key,entry);
    (async()=>{await this.ready;const id=this.manifest?.tiles[key];if(!id||entry.controller.signal.aborted)return;const raw=await this.asset(id,entry.controller.signal);if(entry.controller.signal.aborted||this.tiles.get(key)!==entry)return;
      entry.placements=(await decodeAsset('placements',[raw],{signal:entry.controller.signal})).filter(p=>{const d=this.manifest.models[p.file];return d?(this.assetPack||classifyObject(d.name,d.type)&&largePlacement(p,d,this.manifest.minimumBuildingSpanMetres)):this.assetPack?.objects.pending?.[p.file]?.type===p.type;});entry.ready=true;this.npcInteriorBins=null;this.placementRevision=(this.placementRevision||0)+1;this.lastUpdate=-1;this.onStatus();
    })().catch(e=>{if(!entry.controller.signal.aborted&&e.name!=='AbortError'){entry.error=true;entry.retryAt=performance.now()+15000;console.error('Classic placements',key,e);this.onStatus();}});
  }
  releaseTile(file){const key=`${file.mapId??1}/${file.x}/${file.y}`,t=this.tiles.get(key);t?.controller.abort();this.tiles.delete(key);this.npcInteriorBins=null;this.placementRevision=(this.placementRevision||0)+1;this.lastUpdate=-1;}
  async texture(id,record){
    if(!id)return null;const key=record.info.reference?'reference/'+id:id;let t=this.textures.get(key);if(!record.textureIDs.has(key)){record.textureIDs.add(key);if(t)t.refs++;else{t={refs:1,controller:new AbortController(),texture:null};this.textures.set(key,t);t.promise=(async()=>{const b=await this.asset(id,t.controller.signal,record.info.reference),image=await decodeAsset('blp',[b,{maxSize:256}],{signal:t.controller.signal});const texture=new THREE.DataTexture(image.data,image.width,image.height,THREE.RGBAFormat);texture.colorSpace=THREE.SRGBColorSpace;texture.wrapS=texture.wrapT=THREE.RepeatWrapping;texture.magFilter=THREE.LinearFilter;texture.minFilter=THREE.LinearMipmapLinearFilter;texture.generateMipmaps=true;texture.needsUpdate=true;t.texture=texture;if(!t.refs)texture.dispose();return texture;})();}}
    try{
      const texture=await t.promise;
      record.controller.signal.throwIfAborted();
      return texture;
    }catch(error){
      this.releaseTexture(record,key);
      throw error;
    }
  }
  releaseTexture(record,id){
    if(!record.textureIDs.delete(id))return;
    const t=this.textures.get(id);
    if(t&&--t.refs===0){t.controller.abort();t.texture?.dispose();this.textures.delete(id);}
  }
  async material(desc,textureID,record,animation){
    const material=record.info.type==='m2'&&(desc.flags&1)?new THREE.MeshBasicMaterial({color:0xffffff,side:THREE.DoubleSide}):new THREE.MeshStandardMaterial({color:0xffffff,roughness:1,metalness:0,side:THREE.DoubleSide});record.materials.push(material);material.map=await this.texture(textureID,record);configureNativeBlend(material,desc,{type:record.info.type,vegetation:record.info.vegetation,waterfall:record.info.waterfall});
    if(isLighthouseBeam(record.info.name)){material.blending=THREE.AdditiveBlending;material.transparent=true;material.depthWrite=false;material.alphaTest=0;material.toneMapped=false;}
    if(animation){const secondary=animation.layers[1]?await this.texture(record.info.textures[animation.layers[1].texture],record):null;bindWaterfallMaterial(material,animation,secondary);updateWaterfallMaterial(material,0,record.info.waterfall?this.waterSettings.waterfallOpacity:1);}
    if(record.info.detail){material.onBeforeCompile=shader=>{shader.uniforms.groundDetailFade=this.detailFade;shader.vertexShader='varying float grassDistance;\n'+shader.vertexShader.replace('#include <project_vertex>','#include <project_vertex>\ngrassDistance=length(mvPosition.xyz);');shader.fragmentShader='uniform vec2 groundDetailFade;\nvarying float grassDistance;\n'+shader.fragmentShader.replace('#include <alphatest_fragment>',`diffuseColor.a*=1.0-smoothstep(groundDetailFade.x,groundDetailFade.y,grassDistance);\n#include <alphatest_fragment>`);};material.customProgramCacheKey=()=> 'native-ground-grass-fade-v2';}
    // Leaves remain cutouts, avoiding transparent sorting across tree instances.

    if(record.info.vegetation&&record.info.type==='m2'&&!record.info.detail){
      const leafCard=desc.blend===1&&(desc.flags&4);
      if(desc.blend===0||leafCard){
        // Bark is matte. Leaf cards also need softer diffuse light on their backs.
        material.onBeforeCompile=shader=>{
          shader.fragmentShader=shader.fragmentShader.replace('#include <lights_fragment_end>',`
            #include <lights_fragment_end>
            reflectedLight.directSpecular=vec3(0.0);
            reflectedLight.indirectSpecular=vec3(0.0);
            ${leafCard?'if(!gl_FrontFacing)reflectedLight.directDiffuse*=0.28;':''}
          `);
        };
        material.customProgramCacheKey=()=>leafCard?'native-leaf-card-lighting-v1':'native-matte-vegetation-v1';
      }
    }
    this.streetlamps?.applyLanternMaterial(material,record.info,record.id,desc.blend);
    if(record.info.entryGroups)textureFadeMaterial(material);
    fadeMaterial(material,{instanced:true});
    if(record.info.hillsideTree){
      const [start,end]=record.info.hillsideFade??[220,250];
      const compile=material.onBeforeCompile,key=material.customProgramCacheKey();
      material.onBeforeCompile=function(shader,renderer){
        compile.call(this,shader,renderer);
        shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',`
          #include <begin_vertex>
          float treeDistance=length((modelMatrix*instanceMatrix[3]).xz-cameraPosition.xz)*.9144;
          vAssetVisibility*=1.-smoothstep(${start.toFixed(1)},${end.toFixed(1)},treeDistance);
        `);
      };
      material.customProgramCacheKey=()=>key+'-hillside-'+start+'-'+end;
    }
    if(record.info.reference&&record.info.name?.startsWith('grass-'))splitGrass(material,splitWoW);
    else if(record.info.osmTree||(record.info.reference&&record.info.name?.startsWith('palm-')))splitGrass(material,treeHalf.legacy);
    return material;
  }
  async loadModel(id,info){
    const record={id,info,controller:new AbortController(),textureIDs:new Set(),materials:[],geometries:[],parts:[],meshes:[],placements:[],colliders:[],capacity:0};this.models.set(id,record);this.loading++;
    try{
      if(info.type==='wmo'){
        const groups=info.groups.filter(renderableWMOGroup),materials=new Array(info.materials.length),used=new Set();
        for(const group of groups){const data=await decodeAsset('wmo',[await this.asset(group.file,record.controller.signal),info.ironforgeEntrance?IRONFORGE_PORTAL_CAPS.get(group.file):undefined ],{signal:record.controller.signal});const g=geometry(data);record.geometries.push(g);for(const batch of data.batches){if(!info.materials[batch.material])throw Error('Missing WMO material');used.add(batch.material);g.addGroup(batch.first,batch.count,batch.material);}if(data.batches.length)record.parts.push({geometry:g,material:materials});
          if(data.collision.length){const collision=geometry(data,true);collision.userData.groupId=data.groupId;collision.userData.groupFile=group.file;record.geometries.push(collision);record.colliders.push(collision);}
        }
        if(info.entryGroups){
          record.cityTextureMaps=new Map();
          for(const i of used){
            const desc=info.materials[i];
            materials[i]=await this.material(desc,0,record);
            if(desc.texture){
              if(desc.blend!==0)materials[i].visible=false;
              record.cityTextureMaps.set(materials[i],desc.texture);
            }
          }
        }else await Promise.all([...used].map(async i=>{materials[i]=await this.material(info.materials[i],info.materials[i].texture,record);}));
      }else{
        const [raw,skin]=await Promise.all([this.asset(info.sourceFile||id,record.controller.signal,info.reference),this.asset(info.skin,record.controller.signal,info.reference)]),data=await decodeAsset(isFlightStand(info.name)?'flight-stand':isLighthouseBeam(info.name)?'lighthouse':'m2',[raw,skin,{waterfall:!!info.waterfall}],{signal:record.controller.signal}),g=data.animation?null:geometry(data);if(g)record.geometries.push(g);const materials=[];
        if(info.waterfall)record.sprayImpact=waterfallImpact(data.positions);
        if(data.secondaryUvs&&g)g.setAttribute('nativeFallUv2',new THREE.BufferAttribute(data.secondaryUvs,2));
        for(const [i,batch] of data.batches.entries()){const desc=info.materials[batch.material];if(!desc)throw Error('Missing static model material');const material=await this.material(desc,info.textures[batch.texture],record,data.materialAnimations?.[i]);if(g)g.addGroup(batch.first,batch.count,materials.length);materials.push(material);}if(data.materialAnimations&&data.materialAnimationLoop!==false)record.materialTime=0;if(data.animation){data.animation.parts.forEach((p,i)=>p.materialSlot=i);record.animation=new AnimatedScenery(this.scene,data.animation,materials);record.geometries.push(record.animation.geometry);for(const m of materials)m.userData.receiveMovingShadow=true;}else record.parts.push({geometry:g,material:materials});
        if(data.collision.length&&!info.detail&&!info.hillsideTree){const collision=geometry(data,true);record.geometries.push(collision);record.colliders.push(collision);}
      }
      if(info.ironforgeEntrance)for(const data of ironforgeEntranceSupports()){
        const support=geometry(data,true);
        record.geometries.push(support);record.colliders.push(support);
      }
      if(info.bridgeDeck){const support=geometry(bridgeDeckGeometry(info.bridgeDeck),true);record.geometries.push(support);record.colliders.push(support);}
      if(info.passage){
        const supports=[...hyjalPassageSupport(Number(id)),...easternKingdomsPassageSupport(Number(id))];
        record.passageColliders=new Map();
        for(const [placementId,data] of supports){
          const support=geometry(data,true);
          record.geometries.push(support);
          record.passageColliders.set(placementId,[...record.colliders,support]);
        }
      }
      record.controller.signal.throwIfAborted();record.loaded=true;this.lastUpdate=-1;
    }catch(e){if(!record.controller.signal.aborted&&e.name!=='AbortError'){console.error('Classic model',info.name,e);record.error=true;}this.disposeModel(record);if(record.error&&!record.controller.signal.aborted){record.disposed=false;record.retryAt=performance.now()+15000;this.models.set(id,record);}}
    finally{this.loading--;this.onStatus();}
  }
  updateCityTextures(){
    if(this.cityTextureJob)return;
    const now=performance.now();
    const record=this.cityTextureOrder?.find(r=>r.loaded&&!r.disposed&&r.cityTextureMaps?.size&&!(r.textureRetryAt>now));
    if(!record)return;
    const [material,id]=record.cityTextureMaps.entries().next().value;
    const job=this.texture(id,record).then(map=>{
      if(record.disposed)return;
      material.map=map;
      if(material.userData.assetTextureStart)material.userData.assetTextureStart.value=assetFadeClock.value;
      if(!material.visible)material.userData.assetMaterialStart.value=assetFadeClock.value;
      material.visible=true;
      material.needsUpdate=true;
      record.cityTextureMaps.delete(material);
    }).catch(()=>{
      if(record.disposed)return;
      record.textureRetryAt=performance.now()+15000;
      record.cityTextureMaps.delete(material);
      record.cityTextureMaps.set(material,id);
    }).finally(()=>{
      if(this.cityTextureJob===job)this.cityTextureJob=null;
    });
    this.cityTextureJob=job;
  }
  setWaterSettings(settings){this.waterSettings=waterSettings({...this.waterSettings,...settings});this.nativeSpray.update(0,this.waterSettings);for(const record of this.models.values())if(record.info.waterfall&&record.materialTime!==undefined)for(const material of record.materials)updateWaterfallMaterial(material,record.materialTime,this.waterSettings.waterfallOpacity);}
  setWaterEnvironment(uniforms){this.nativeSpray.update(0,this.waterSettings,uniforms);}
  update(position,dt,vegetation=null){
    this.clock+=dt;this.nativeSpray?.update(dt,this.waterSettings);for(const record of this.models.values()){record.animation?.update(position,dt);if(record.materialTime!==undefined){record.materialTime+=dt*(record.info.waterfall?this.waterSettings.waterfallSpeed:1);for(const material of record.materials)updateWaterfallMaterial(material,record.materialTime,record.info.waterfall?this.waterSettings.waterfallOpacity:1);}}if(!this.manifest)return;this.updateDetail(position);this.updateCityTextures();if(this.clock-this.lastUpdate<.25)return;this.lastUpdate=this.clock;for(const entry of [...this.tiles.values()])if(entry.error&&performance.now()>=entry.retryAt){this.releaseTile(entry.file);this.addTile(entry.file);}
    const x=position.x+this.origin.x,z=position.z+this.origin.z,wanted=new Map(),ids=new Set(),priority=new Map();
    const plan=(id,p,score)=>{const a=wanted.get(id)||[];a.push(p);wanted.set(id,a);priority.set(id,Math.min(priority.get(id)??Infinity,score));};
    const placements=[...this.tiles.values()].flatMap(t=>t.placements).filter(p=>
      !this.groundAvailable||this.groundAvailable(MAP_BASE-p.p[0],MAP_BASE-p.p[2]));
    const sceneryRadius=this.streamRadius;
    const assetPack=this.assetPack;
    if(assetPack?.lazyModels&&!assetPack.lazyModels.jobs.size){
      const candidates=[...placements,...this.detailPlacements??[]].filter(p=>!this.manifest.models[p.file]&&distance(p,x,z)<=(sceneryRadius??this.manifest.buildingDistance??650))
        .sort((a,b)=>distance(a,x,z)-distance(b,x,z));
      for(const p of candidates){
        const job=assetPack.lazyModels.request(p.file,p.type);if(!job)continue;
        job.then(()=>{if(this.assetPack===assetPack){this.lastUpdate=-1;this.placementRevision=(this.placementRevision||0)+1;this.onStatus();}})
          .catch(error=>console.error('Nearby scenery definition',p.file,error));
        break;
      }
    }
    // Piers can extend into ocean tiles absent from the terrain window. Native
    // harbor placements stay available independently, with normal range culling.
    placements.push(...(this.manifest.harborPlacements??[]).filter(p=>p.mapId===this.location?.mapId));placements.push(...this.transports?.placements(this.location?.mapId)??[]);placements.push(...this.ships?.placements(this.location?.mapId)??[]);if(this.location?.cityPlacement)placements.unshift(this.location.cityPlacement);if(this.marker)placements.unshift(this.marker);if(this.coursePlacements)placements.push(...this.coursePlacements);if(this.trialMarkers)placements.push(...this.trialMarkers);
    const embeddedScenery=this.manifest.embeddedScenery??this.manifest.embeddedStatues;
    const propsSeen=new Set(),furnishingRadius=worldUnits(85);
    if(embeddedScenery)for(const parent of [...placements]){
      const props=embeddedScenery[parent.file];
      if(!props||propsSeen.has(parent.id)||distance(parent,x,z)>(sceneryRadius??this.manifest.buildingDistance))continue;
      propsSeen.add(parent.id);
      const parentMatrix=placementMatrix(parent);
      for(const prop of props){
        if(!prop.sets.includes(0)&&!prop.sets.includes(parent.doodadSet))continue;
        if(prop.furnishing){
          const point=this.vector.fromArray(prop.matrix,12).applyMatrix4(parentMatrix);
          if(Math.hypot(point.x-x,point.z-z)>furnishingRadius)continue;
        }
        const matrix=parentMatrix.clone().multiply(new THREE.Matrix4().fromArray(prop.matrix));
        const [sx,sy,sz]=matrix.elements.slice(12,15);
        placements.push({type:'m2',file:prop.file,id:parent.id+'/prop/'+prop.index,
          p:[MAP_BASE-sx,sy,MAP_BASE-sz],nativeMatrix:matrix.elements,furnishing:prop.furnishing,...parent.transport?{transport:parent.transport,transportLocal:prop.matrix}:{} });
      }
    }
    for(const p of placements){const info=this.manifest.models[p.file],key=`${p.type}/${p.id}`;if(!info||ids.has(key)||this.location?.cityModel&&!info.vegetation&&!info.scenery&&!info.marker&&!info.bridge&&!info.dock&&!info.transport&&!info.shipPart&&!info.course&&p.file!==this.location.cityModel||this.location?.bounds&&info.vegetation&&!insideLocation(this.location,MAP_BASE-p.p[0],MAP_BASE-p.p[2]))continue;
      if(info.vegetation&&!keepPlacedVegetation(p.id,this.detailAmount))continue;
      const d=distance(p,x,z);const range=info.vegetation?worldUnits(this.detailRadius):(sceneryRadius??(info.scenery&&!info.waterfall?(this.manifest.sceneryDistance||220):this.manifest.buildingDistance));if(d>range)continue;ids.add(key);
      // Capitals encode streets and whole districts as portal/interior groups.
      // Stream those groups individually by distance instead of discarding them
      // or waiting for the entire 306-group city before showing its first street.
      if(info.type==='wmo'&&(info.groups.length>32||info.streamGroups)){
        const gate=p.file===IRONFORGE_MODEL?info.groups.filter(group=>IRONFORGE_GATE_GROUPS.includes(group.file)):[];
        for(const group of info.groups){
          if(!renderableWMOGroup(group))continue;
          const entrance=gate.length===IRONFORGE_GATE_GROUPS.length&&gate.includes(group);
          if(entrance&&group!==gate[0])continue;
          const id=p.file+'/'+group.file,boxKey=p.id+'/'+group.file;
          let box=this.groupBoxes.get(boxKey);
          if(!box){
            box=groupWorldBounds(group,p,this.origin);
            if(entrance)for(const section of gate.slice(1))box.union(groupWorldBounds(section,p,this.origin));
            this.groupBoxes.set(boxKey,box);
          }
          const closest=box.clampPoint(position,this.vector);
          const horizontal=Math.hypot(position.x-closest.x,position.z-closest.z);
          if(horizontal>(sceneryRadius??500))continue;
          if(!this.groupDefinitions.has(id))this.groupDefinitions.set(id,{
            ...info,groups:entrance?gate:[group],allGroups:true,ironforgeEntrance:entrance
          });
          const priority=horizontal<worldUnits(200)&&info.entryGroups?.includes(group.file)?worldUnits(120):0;
          plan(id,p,box.distanceToPoint(position)-priority);
        }
      }
      else plan(String(p.file),p,info.landmark?-1e6:info.ship?-1e5:d+(info.shipPart?worldUnits(50):p.furnishing?worldUnits(125):0));
    }
    // Optional OSM sites already have a camera-centred range and stable IDs.
    vegetation?.planTrees(this.manifest.models,plan,(id,band)=>{
      const model=this.referenceCatalog.models.get(id);
      if(!model){const job=this.referenceCatalog.request(id);if(job)job.then(()=>{this.lastUpdate=-1;this.onStatus();}).catch(error=>console.warn('Vegetation reference unavailable',id,error));return null;}
      const key='reference/'+id;
      if(!this.groupDefinitions.has(key))this.groupDefinitions.set(key,{...model,hillsideFade:band});
      return model;
    });
    if(this.detailDefinitions&&this.detailSample&&!this.location?.requiresCityFloor){
      for(const p of this.detailPlacements||[]){if(!this.manifest.models[p.file])continue;const id='detail/'+p.file;if(!this.groupDefinitions.has(id))this.groupDefinitions.set(id,{...this.manifest.models[p.file],detail:true,sourceFile:p.file});plan(id,p,worldUnits(30));}
    }
    for(const[id,r]of this.models)if(!wanted.has(id)){this.models.delete(id);r.controller.abort();this.disposeModel(r);}
    const commitDeadline=performance.now()+3;let commits=0;
    for(const[id,placements]of [...wanted].sort(([a],[b])=>priority.get(a)-priority.get(b))){let r=this.models.get(id);if(r?.error&&performance.now()>=r.retryAt&&this.loading<2){this.models.delete(id);r=null;}if(!r){if(this.loading<2)this.loadModel(id,this.groupDefinitions.get(id)??(vegetation&&placements[0]?.id?.toString().startsWith('osm-')?
          {...this.manifest.models[id],hillsideTree:true,osmTree:!String(placements[0].id).startsWith("osm-rock-"),hillsideFade:placements[0].hillsideFade}:this.manifest.models[id]));continue;}if(!r.loaded||r.disposed)continue;
      const signature=placements.map(p=>p.id).join(',');if(r.signature===signature)continue;if(commits&&performance.now()>=commitDeadline)continue;commits++;r.signature=signature;r.placements=placements;if(r.colliders.length)this.collisionDirty=true;
      if(r.animation){r.animation.sync(placements,this.origin,placementMatrix);r.meshes=r.animation.meshes;continue;}
      if(placements.length>r.capacity){for(const mesh of r.meshes){this.scene.remove(mesh);mesh.dispose();}r.capacity=2**Math.ceil(Math.log2(Math.max(1,placements.length)));r.meshes=r.parts.map(part=>{const mesh=new THREE.InstancedMesh(part.geometry,part.material,r.capacity);mesh.name=infoName(r.info);mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);this.scene.add(mesh);return mesh;});}
      (r.loadFade??=new InstanceLoadFade()).sync(r.meshes,placements,r.capacity);
      // Tree catalog bounds can include buried roots and empty space. Scale
      // the decoded canopy top relative to the tree's ground-level pivot.
      const top=r.info.hillsideTree?r.parts[0]?.geometry.boundingBox?.max.y:0;
      const matrices=placements.map(p=>placementMatrix(
        top>0&&p.crownHeight?{...p,s:p.crownHeight/top}:p,this.origin));
      const tint=new THREE.Color();
      for(const mesh of r.meshes){mesh.count=placements.length;const tinted=mesh.instanceColor||placements.some(p=>p.tint);for(let i=0;i<placements.length;i++){mesh.setMatrixAt(i,matrices[i]);if(tinted)mesh.setColorAt(i,placements[i].tint?tint.fromArray(placements[i].tint):tint.setRGB(1,1,1));}if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;mesh.instanceMatrix.needsUpdate=true;mesh.computeBoundingSphere();}
    }
    vegetation?.syncTrees(this.models);
    this.nativeSpray?.sync(this.models.values(),this.origin,placementMatrix);
    this.streetlamps?.update(this.models.values(),position,p=>placementMatrix(p,this.origin));
    this.cityTextureOrder=[...this.models.values()].filter(r=>r.cityTextureMaps?.size).sort((a,b)=>priority.get(a.id)-priority.get(b.id));
    const nearby=[...wanted.keys()].filter(id=>priority.get(id)<=worldUnits(120));
    const unresolved=this.assetPack?.lazyModels?new Set(placements.filter(p=>!this.manifest.models[p.file]&&this.manifest.pending?.[p.file]&&distance(p,x,z)<=worldUnits(120)).map(p=>p.file)).size:0;
    this.startup={total:nearby.length+unresolved,ready:nearby.filter(id=>{const record=this.models.get(id);return record?.loaded&&record.meshes.length;}).length};
    if(this.collisionDirty){this.rebuildCollisions();this.invalidateDetail();this.collisionDirty=false;}this.onStatus();
  }
  updateDetail(position){
    if(!this.detailDefinitions||!this.detailSample||this.location?.requiresCityFloor)return;
    const x=position.x+this.origin.x,z=position.z+this.origin.z;
    if(!this.detailJob&&this.clock>=(this.nextDetail||0)&&(this.detailDirty||!Number.isFinite(this.detailX)||Math.hypot(x-this.detailX,z-this.detailZ)>=worldUnits(4))){this.detailX=x;this.detailZ=z;this.detailDirty=false;this.detailCache??=new Map();this.detailJob=new GroundDetailJob(position,this.origin,this.detailSample,this.detailDefinitions,this.detailCache,this.detailRadius,this.detailAmount);}
    if(this.detailJob?.step()){this.detailPlacements=this.detailJob.placements;this.detailReady=true;this.detailJob=null;this.nextDetail=this.detailDirty?this.clock:this.clock+1;this.lastUpdate=-1;}
  }
  // Decorative plants only need a conservative occupied-volume check. They do
  // not need the rider's triangle rays, seam probes or step-height tests.
  detailBlockedAt(x,z,height){const clearance=worldUnits(MAX_STEP_HEIGHT_METRES+.02);for(const mesh of this.nearby(x,z)){const b=mesh.userData.bounds;if(mesh.userData.support!==false&&b&&x>=b.min.x&&x<=b.max.x&&z>=b.min.z&&z<=b.max.z&&height+clearance>=b.min.y&&height<=b.max.y)return true;}return false;}
  setDetailAmount(amount){if(![25,50,75,100].includes(amount))return false;if(this.detailAmount!==amount){this.detailAmount=amount;this.lastUpdate=-1;this.invalidateDetail(true);}return true;}
  setDetailRadius(metres){if(![100,200,250,500].includes(metres))return false;if(this.detailRadius!==metres){this.detailRadius=metres;this.detailFade.value.set(worldUnits(metres*.9),worldUnits(metres));this.invalidateDetail(true);}return true;}
  invalidateDetail(cancel=false){if(cancel)this.detailJob=null;this.detailDirty=true;this.nextDetail=0;this.detailCache?.clear();}
  rebuildCollisions(){
    this.placementRevision=(this.placementRevision||0)+1;
    this.floorCache?.clear();
    this.surfaceMeshes=[];this.transportMeshes=[];this.bins.clear();
    for(const r of this.models.values()){
      if(!r.loaded||r.disposed)continue;
      // Reuse unchanged colliders; streaming one new tree must not allocate every
      // building and tree collider again, invalidating all acceleration state.
      if(r.collisionPlacements!==r.placements||r.collisionGeometry!==r.colliders){
        const previous=r.collisionGeometry===r.colliders?r.colliderCache:null,next=new Map();
        r.collisionMeshes=[];r.collisionPlacements=r.placements;r.collisionGeometry=r.colliders;
        for(const p of r.placements){
          if(p.noCollision)continue;
          const cached=previous?.get(p.id);
          if(cached?.source===p){r.collisionMeshes.push(...cached.meshes);next.set(p.id,cached);continue;}
          const created=[],matrix=placementMatrix(p,this.origin);
          for(const geometry of r.passageColliders?.get(p.id)??r.colliders){
            const mesh=accelerateCollider(new THREE.Mesh(geometry,this.collisionMaterial));mesh.matrixAutoUpdate=false;
            mesh.userData.modelFile=p.file;mesh.userData.modelName=r.info.name;mesh.userData.groupFile=geometry.userData.groupFile;mesh.userData.placementId=p.id;mesh.userData.transport=p.transport||null;mesh.userData.passage=Boolean(r.info.passage||p.file===IRONFORGE_MODEL);mesh.userData.road=Boolean(r.info.type==='wmo'||r.info.bridge||r.info.dock||r.info.transport);mesh.userData.soundSurface=structureSoundSurface(r.info.name);
            mesh.userData.support=!String(p.transport??'').startsWith('ship-')&&!r.info.vegetation&&!r.info.course&&(!r.info.scenery||/rock|boulder/.test(r.info.name));
            if(r.info.type==='wmo'&&geometry.userData.groupId!==undefined)mesh.userData.areaAudio={root:p.file,nameSet:p.nameSet||0,group:geometry.userData.groupId};
            mesh.matrixWorld.copy(matrix);mesh.userData.bounds=geometry.boundingBox.clone().applyMatrix4(matrix);r.collisionMeshes.push(mesh);created.push(mesh);
          }
          next.set(p.id,{source:p,meshes:created});
        }
        r.colliderCache=next;
      }
      for(const mesh of r.collisionMeshes){
        if(!r.info.course&&!r.info.vegetation)this.surfaceMeshes.push(mesh);
        const box=mesh.userData.bounds;if(mesh.userData.transport){this.transportMeshes.push(mesh);continue;}
        for(let x=Math.floor(box.min.x/CELL);x<=Math.floor(box.max.x/CELL);x++)for(let z=Math.floor(box.min.z/CELL);z<=Math.floor(box.max.z/CELL);z++){
          const key=x+'/'+z,a=this.bins.get(key)||[];a.push(mesh);this.bins.set(key,a);
        }
      }
    }
  }

  nearby(x,z){const bx=Math.floor(x/CELL),bz=Math.floor(z/CELL);return [...this.bins.get(`${bx}/${bz}`)??[],...(this.transportMeshes??[]).filter(m=>{const b=m.userData.bounds;return b.min.x<(bx+1)*CELL&&b.max.x>=bx*CELL&&b.min.z<(bz+1)*CELL&&b.max.z>=bz*CELL;})];}
  cameraColliders(bounds){
    const {min,max}=bounds,meshes=new Set((this.transportMeshes??[]).filter(m=>bounds.intersectsBox(m.userData.bounds)));
    for(let x=Math.floor(min.x/CELL);x<=Math.floor(max.x/CELL);x++){
      for(let z=Math.floor(min.z/CELL);z<=Math.floor(max.z/CELL);z++){
        for(const mesh of this.bins.get(x+'/'+z)||[]){
          if(bounds.intersectsBox(mesh.userData.bounds))meshes.add(mesh);
        }
      }
    }
    return [...meshes];
  }
  npcOutdoorsAt(x,y,z,requirePlacements=true){
    if(!this.manifest)return false;const wx=x+this.origin.x,wz=z+this.origin.z,tx=Math.floor(32-wx/(1600/3)),tz=Math.floor(32-wz/(1600/3)),key=`${this.location?.mapId??1}/${tx}/${tz}`,tile=this.tiles.get(key);
    // Wait for placement metadata before classifying an outdoor spawn.
    if(!tile?.ready&&(requirePlacements||this.manifest.tiles?.[key]))return false;
    if(!this.npcInteriorBins){const bins=new Map(),seen=new Set();for(const p of [...this.tiles.values()].flatMap(t=>t.placements)){const info=this.manifest.models[p.file];if(p.type!=='wmo'||!info||seen.has(p.id))continue;seen.add(p.id);for(const group of info.groups){if(!(group.flags&0x2000)||(group.flags&8)||!renderableWMOGroup(group))continue;const box=groupWorldBounds(group,p,this.origin);for(let bx=Math.floor(box.min.x/CELL);bx<=Math.floor(box.max.x/CELL);bx++)for(let bz=Math.floor(box.min.z/CELL);bz<=Math.floor(box.max.z/CELL);bz++){const key=bx+'/'+bz,list=bins.get(key)||[];list.push(box);bins.set(key,list);}}}this.npcInteriorBins=bins;}
    const point=new THREE.Vector3(x,y+worldUnits(.75),z);for(const box of this.npcInteriorBins.get(Math.floor(x/CELL)+'/'+Math.floor(z/CELL))||[])if(box.containsPoint(point))return false;
    return true;
  }
  transportMotionAt(x,z,height){
    for(const mesh of this.nearby(x,z)){
      const b=mesh.userData.bounds;if(!mesh.userData.transport||x<b.min.x||x>b.max.x||z<b.min.z||z>b.max.z)continue;
      this.ray.set(this.vector.set(x,height+worldUnits(.04),z),new THREE.Vector3(0,-1,0));this.ray.near=0;this.ray.far=worldUnits(.08);
      if(this.ray.intersectObject(mesh,false).some(h=>h.face.normal.y>.35&&Math.abs(h.point.y-height)<worldUnits(.04)))return {id:mesh.userData.transport,dy:mesh.userData.transportDeltaY||0,verticalSpeed:mesh.userData.transportVerticalSpeed||0};
    }
    return null;
  }
  dockAt(x,z,feet,docks){
    const candidates=docks.filter(d=>d.mapId===this.location?.mapId&&Math.hypot(x+this.origin.x-d.quay[0],z+this.origin.z-d.quay[2])<=worldUnits(d.radius));
    if(!candidates.length)return null;
    const meshes=this.nearby(x,z).filter(m=>!m.userData.transport&&m.userData.support!==false&&candidates.some(d=>d.placements.includes(m.userData.placementId)));
    this.ray.set(new THREE.Vector3(x,feet+worldUnits(.25),z),new THREE.Vector3(0,-1,0));this.ray.near=0;this.ray.far=worldUnits(.5);
    for(const hit of this.ray.intersectObjects(meshes,false)){this.normal.copy(hit.face.normal).applyNormalMatrix(this.normalMatrix.getNormalMatrix(hit.object.matrixWorld));if(this.normal.y<.35)continue;return candidates.find(d=>d.placements.includes(hit.object.userData.placementId))??null;}return null;
  }
  staticHeightAt(x,z,reference){return this.heightAt(x,z,reference,'land');}
  groundAt(x,z,reference,terrain,drop){
    if(this.nearby(x,z).some(mesh=>mesh.userData.transport)){const floor=this.heightAt(x,z,reference,'transport',drop);if(floor!==null&&(Math.abs(reference-floor)<=worldUnits(.2)||terrain===null||terrain>reference+worldUnits(MAX_STEP_HEIGHT_METRES)))return floor;}
    // ADT holes expose the entrances, but the mountain still has terrain over
    // the interior. A supported passage floor must win over that upper surface.
    if(this.nearby(x,z).some(mesh=>mesh.userData.passage)){const floor=this.heightAt(x,z,reference,true,drop);if(floor!==null)return floor;}
    const floor=this.heightAt(x,z,reference,false,drop);return floor===null?terrain:terrain===null?floor:Math.max(terrain,floor);
  }
  heightAt(x,z,reference,passageOnly=false,drop){
    let height=this.floorAt(x,z,reference,passageOnly,drop);
    // A point can briefly lose a floor at a mesh seam or bevel. Retain nearby
    // wheel support until the bike clears the edge, instead of stopping in the
    // seam or snapping down into the departing step's vertical face.
    if(height!==null&&reference-height<=worldUnits(.08))return height;
    for(const[dx,dz]of SUPPORT_OFFSETS){const candidate=this.floorAt(x+dx,z+dz,reference,passageOnly,drop);if(candidate!==null&&candidate-reference<=worldUnits(MAX_STEP_HEIGHT_METRES)+1e-6&&(height===null||candidate>height))height=candidate;}
    return height;
  }
  floorAt(x,z,reference,passageOnly=false,drop=worldUnits(3+MAX_STEP_HEIGHT_METRES+.02)){
    const objects=this.nearby(x,z).filter(mesh=>mesh.userData.support!==false&&(passageOnly==='transport'?mesh.userData.transport:passageOnly==='land'?!mesh.userData.transport:!passageOnly||mesh.userData.passage));if(!objects.length)return null;
    // Manager-owned static snapshots are replaced on every collider rebuild.
    // Dynamic meshes still raycast, so moving a platform never uses old heights.
    const cache=this.floorCache??=new Map(),key=[x,z,reference,passageOnly,drop].join('/'),cacheable=objects.every(mesh=>mesh.matrixAutoUpdate===false);if(cacheable&&cache.has(key))return cache.get(key);
    // A little clearance above the step limit avoids missing a floor at
    // the step limit because its surface coincides with the ray origin.
    this.ray.set(this.vector.set(x,reference+worldUnits(MAX_STEP_HEIGHT_METRES+.02),z),new THREE.Vector3(0,-1,0));this.ray.near=0;this.ray.far=drop;let height=null;
    for(const hit of this.ray.intersectObjects(objects,false)){this.normal.copy(hit.face.normal).applyNormalMatrix(this.normalMatrix.getNormalMatrix(hit.object.matrixWorld));if(this.normal.y<.35)continue;if(height===null||hit.point.y>height)height=hit.point.y;}if(cacheable){if(cache.size>=2048)cache.delete(cache.keys().next().value);cache.set(key,height);}return height;
  }
  roadAt(x,z,reference){return this.surfaceAt(x,z,reference)!==null;}
  surfaceAt(x,z,reference){
    const objects=this.nearby(x,z).filter(mesh=>mesh.userData.road);if(!objects.length)return null;
    this.ray.set(this.vector.set(x,reference+worldUnits(.15),z),new THREE.Vector3(0,-1,0));this.ray.near=0;this.ray.far=worldUnits(.45);
    for(const hit of this.ray.intersectObjects(objects,false)){this.normal.copy(hit.face.normal).applyNormalMatrix(this.normalMatrix.getNormalMatrix(hit.object.matrixWorld));if(this.normal.y>=.35)return hit.object.userData.soundSurface||'stone';}return null;
  }
  audioAt(x,z,reference){
    const objects=this.nearby(x,z);if(!objects.length)return null;
    this.ray.set(this.vector.set(x,reference+worldUnits(.55),z),new THREE.Vector3(0,-1,0));this.ray.near=0;this.ray.far=worldUnits(2);
    for(const hit of this.ray.intersectObjects(objects,false)){this.normal.copy(hit.face.normal).applyNormalMatrix(this.normalMatrix.getNormalMatrix(hit.object.matrixWorld));if(this.normal.y>=.35&&hit.object.userData.areaAudio)return hit.object.userData.areaAudio;}return null;
  }
  blocked(x,y,z,nx,ny,nz){
    const dx=nx-x,dz=nz-z,distance=Math.hypot(dx,dz);if(distance<1e-8)return false;const objects=[...new Set([...this.nearby(x,z),...this.nearby(nx,nz)])];if(!objects.length)return false;
    // The body ray looks farther ahead than the wheel support probes. A low
    // curb can therefore be hit while both wheel samples still lie below it.
    // Check for a supported top just beyond that face before calling it a wall.
    const hits=[];for(const h of[.3,.8]){this.ray.near=0;this.ray.far=distance+worldUnits(.22);this.ray.set(this.vector.set(x,Math.max(y,ny)+worldUnits(h),z),new THREE.Vector3(dx/distance,0,dz/distance));for(const hit of this.ray.intersectObjects(objects,false)){this.normal.copy(hit.face.normal).applyNormalMatrix(this.normalMatrix.getNormalMatrix(hit.object.matrixWorld));if(Math.abs(this.normal.y)<.65)hits.push(hit);}}
    for(const hit of hits){const floor=this.heightAt(hit.point.x+dx/distance*worldUnits(.03),hit.point.z+dz/distance*worldUnits(.03),Math.max(y,ny));if(floor===null||floor<hit.point.y-worldUnits(.02)||floor-Math.max(y,ny)>worldUnits(MAX_STEP_HEIGHT_METRES)+1e-6){this.lastBlock={time:Date.now(),mapId:this.location?.mapId,file:hit.object.userData.modelFile,name:hit.object.userData.modelName,groupFile:hit.object.userData.groupFile,placementId:hit.object.userData.placementId,faceIndex:hit.faceIndex,point:[hit.point.x+(this.origin?.x||0),hit.point.y,hit.point.z+(this.origin?.z||0)]};return true;}}return false;
  }
  disposeModel(r){if(r.animation){r.animation.dispose();r.animation=null;r.meshes=[];}if(r.colliders?.length)this.collisionDirty=true;r.disposed=true;r.loaded=false;for(const mesh of r.meshes){this.scene.remove(mesh);mesh.dispose();}r.meshes=[];for(const g of r.geometries)g.dispose();r.geometries=[];for(const m of r.materials)m.dispose();r.materials=[];for(const id of r.textureIDs)this.releaseTexture(r,id);r.cityTextureMaps?.clear();r.colliders=[];r.passageColliders?.clear();r.parts=[];r.placements=[];r.collisionMeshes=[];r.collisionPlacements=null;r.collisionGeometry=null;r.colliderCache=null;r.loadFade=null;}
  get bytes(){const arrays=new Set();for(const r of this.models.values())for(const g of r.geometries){for(const a of Object.values(g.attributes))arrays.add(a.array.buffer);if(g.index)arrays.add(g.index.array.buffer);const tree=g.userData.collisionTree;if(tree){arrays.add(tree.indices.buffer);arrays.add(tree.triangles.buffer);}}for(const r of this.models.values())for(const mesh of r.meshes)arrays.add(mesh.instanceMatrix.array.buffer);return[...arrays].reduce((n,a)=>n+a.byteLength,0)+[...this.textures.values()].reduce((n,t)=>n+(t.texture?.image?.data?.byteLength||0),0)+[...this.tiles.values()].reduce((n,t)=>n+t.placements.length*128,0);}
  get status(){const buildings=new Set(),plants=new Set();let cityGroups=0;for(const r of this.models.values())if(r.loaded&&!r.disposed){if(!r.info.marker)for(const p of r.placements)(r.info.vegetation?plants:buildings).add(`${p.type}/${p.id}`);if(r.info.allGroups)cityGroups++;}return{buildings:buildings.size,plants:plants.size,cityGroups,loading:this.loading,error:this.error||[...this.tiles.values()].some(t=>t.error)||[...this.models.values()].some(r=>r.error)};}
  setStreetlamps(enabled,distance=100){this.streetlamps.setDistance(distance/100);this.streetlamps.setEnabled(enabled);this.lastUpdate=-1;}
  setCourse(placements=[]){this.coursePlacements=placements;for(const r of this.models.values())if(r.info.course)r.signature=null;this.lastUpdate=-1;}
  setTrialMarkers(placements){this.trialMarkers=placements;this.lastUpdate=-1;}
  setLocation(location,{preservePassenger=false,assetPack=null}={}){this.reset({preservePassenger});this.setAssetPack(assetPack);this.location=location;this.marker=null;this.trialMarkers=[];this.coursePlacements=[];this.groupDefinitions.clear();this.groupBoxes.clear();if(location.room)this.ready.then(()=>{if(this.location===location&&this.manifest?.models[RACE_MARKER_FILE]){this.marker=raceMarkerPlacement(location,this.manifest.models[RACE_MARKER_FILE]);this.lastUpdate=-1;}});}
  alignMarker(height){if(!this.location?.room||!this.manifest?.models[RACE_MARKER_FILE])return;this.marker=raceMarkerPlacement(this.location,this.manifest.models[RACE_MARKER_FILE],height);const record=this.models.get(String(RACE_MARKER_FILE));if(record)record.signature=null;this.lastUpdate=-1;}
  retry(){for(const[id,r]of this.models)if(r.error){this.models.delete(id);this.disposeModel(r);}for(const[key,t]of this.tiles)if(t.error){this.releaseTile(t.file);this.addTile(t.file);}if(this.error){this.error=false;this.ready=this.loadManifest();}this.lastUpdate=-1;}
  reset({preservePassenger=false}={}){this.nativeSpray?.reset();if(!preservePassenger)this.ships?.reset();this.transportMeshes=[];this.streetlamps?.reset();this.detailReady=false;this.startup=null;this.cityTextureOrder=[];this.invalidateDetail(true);this.detailX=NaN;this.npcInteriorBins=null;this.placementRevision=(this.placementRevision||0)+1;this.nextDetail=0;this.detailPlacements=[];this.floorCache?.clear();for(const t of this.tiles.values())t.controller.abort();this.tiles.clear();for(const r of this.models.values()){r.controller.abort();this.disposeModel(r);}this.models.clear();this.bins.clear();this.surfaceMeshes=[];this.lastUpdate=-1;}
  dispose(){this.controller.abort();this.reset();this.nativeSpray?.dispose();this.streetlamps?.dispose();this.collisionMaterial.dispose();}
}
function infoName(info){return`Classic_${info.vegetation?'vegetation':'building'}_${info.name.split('/').at(-1)}`;}
