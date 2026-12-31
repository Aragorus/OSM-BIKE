import {assetFadeClock} from './asset-fade.js?v=0.1.0-alpha.3-outland';
import {SceneryShadows} from './scenery-shadows.js?v=perf-budget1';
import * as THREE from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {SUN_POSITION} from './sky.js?v=ride-balance1';
import {worldUnits} from './units.js?v=0.1.0-alpha.3-outland';
import {DEFAULT_SHADOW_RADIUS,FrameLimiter,SHADOW_FREQUENCIES} from './render-settings.js?v=motionblur1';
export const SHADOW_SIZE=2048,SHADOW_INTENSITY=1,SHADOW_RADIUS_METRES=DEFAULT_SHADOW_RADIUS,SHADOW_DISTANCE_METRES=600,SHADOW_REFRESH_MS=1000/30,SHADOW_SCENERY_REFRESH_MS=1000,SHADOW_MAX_CASTERS=8,SHADOW_TRIANGLE_BUDGET=20000;
const FAR_MOVING_REFRESH_MS=100;
// Cache the expensive caster selection, not the sun transform. Near shadows
// move on a short cadence; the low-resolution far map needs fewer redraws.
export const NEAR_SUN_SHADOW_HZ=15,FAR_SUN_SHADOW_HZ=6;
// Real sunlight moves only 15 degrees/hour. Keep a minimum interval even
// at low angles, where a tiny rotation moves a long shadow considerably.
export const REAL_NEAR_SUN_MS=1000,REAL_FAR_SUN_MS=3000;
export const SCENERY_IDLE_REFRESH_MS=4000;
export function sunProjectionDue(now,next,direction,previous,pixelMetres=.1){
 if(now+1e-3<next)return false;
 // At low solar angles a small rotation moves a long tree shadow much
 // further than at noon. Skip subpixel redraws where the projected motion
 // is invisible. This avoids paying for 15 static passes/sec at midday.
 const elevation=Math.max(.07,Math.min(direction.y,previous.y));
 const movement=direction.distanceTo(previous)*12/(elevation*elevation);
 return movement>Math.max(.008,Math.min(.15,pixelMetres*.18));
}
export function slopeBiasedShadowDepth(source){
 if(source.includes('shadowCasterBiasRadius'))return source;
 return 'uniform float shadowCasterBiasRadius;\nuniform float shadowCasterBiasLimit;\n'+source.replace(
  'void main() {','void main() {\n float casterDepthSlope=fwidth(gl_FragCoord.z);'
 ).replace(
  'gl_FragColor = packDepthToRGBA( fragCoordZ );',`
  float casterBias=min(casterDepthSlope*shadowCasterBiasRadius,shadowCasterBiasLimit);
  #ifdef USE_REVERSED_DEPTH_BUFFER
   casterBias=-casterBias;
  #endif
  gl_FragColor=packDepthToRGBA(clamp(fragCoordZ+casterBias,0.0,1.0));`);
}
export function shadowEdgeFade(source){
 if(source.includes('cascadeShadowCoverage'))return source;
 return source+`
 #if defined( USE_SHADOWMAP ) && (NUM_DIR_LIGHT_SHADOWS > 0 || NUM_SPOT_LIGHT_SHADOWS > 0)
 float shadowTexel(sampler2D tex, vec2 size, float intensity, float bias, vec3 point, vec2 gradient, vec2 texel) {
  vec2 center=(clamp(texel,vec2(0.0),size-1.0)+0.5)/size;
  // Compare against the receiver plane at the sampled texel. At grazing
  // angles this depth change can be much larger than the constant bias.
  float correction=dot(gradient,center-point.xy);
  return getShadow(tex,size,intensity,bias,0.0,vec4(center,point.z+correction,1.0));
 }
 float basicFilteredShadow(sampler2D tex, vec2 size, float intensity, float bias, float blur, vec4 coord) {
  if(intensity<=0.0)return 1.0;
  #ifdef SHADOWMAP_TYPE_PCF
   return getShadow(tex,size,intensity,bias,blur,coord);
  #else
  vec3 point=coord.xyz/coord.w;
  vec3 dx=dFdx(point),dy=dFdy(point);
  float determinant=dx.x*dy.y-dx.y*dy.x;
  vec2 gradient=vec2(0.0);
  if(abs(determinant)>1e-5*length(dx.xy)*length(dy.xy))
   gradient=vec2(dx.z*dy.y-dx.y*dy.z,dx.x*dy.z-dx.z*dy.x)/determinant;
  if(any(lessThan(point.xy,vec2(0.0)))||any(greaterThan(point.xy,vec2(1.0))))return 1.0;
  vec2 texel=floor(point.xy*size);
  if(blur<=0.0)return shadowTexel(tex,size,intensity,bias,point,gradient,texel);
  // Use contiguous texels with distance weights. Sparse taps several texels
  // apart can cross curb or deck geometry and stamp multiple shadow edges.
  float radius=0.5+0.25*clamp(blur,0.0,4.0);
  vec2 relative=point.xy*size-texel-0.5;
  float shade=0.0,totalWeight=0.0;
  for(int y=-1;y<=1;y++){
   for(int x=-1;x<=1;x++){
    vec2 offset=vec2(float(x),float(y));
    vec2 weights=max(vec2(0.0),radius-abs(offset-relative));
    float weight=weights.x*weights.y;
    if(weight>0.0){
     shade+=weight*shadowTexel(tex,size,intensity,bias,point,gradient,texel+offset);
     totalWeight+=weight;
    }
   }
  }
  return totalWeight>0.0?shade/totalWeight:shadowTexel(tex,size,intensity,bias,point,gradient,texel);
  #endif
 }
 #endif
 #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
 float cascadeShadowCoverage(vec4 coord){
  vec3 p=coord.xyz/coord.w;
  if(p.z<0.0||p.z>1.0)return 0.0;
  vec2 basicShadowEdge=min(p.xy,vec2(1.0)-p.xy);
  float basicShadowFade=smoothstep(0.0,0.12,min(basicShadowEdge.x,basicShadowEdge.y));
  return basicShadowFade;
 }
 float basicCombinedSunShadow(){
  DirectionalLightShadow a=directionalLightShadows[0];
  float nearShade=basicFilteredShadow(directionalShadowMap[0],a.shadowMapSize,a.shadowIntensity,a.shadowBias,a.shadowRadius,vDirectionalShadowCoord[0]);
  #if NUM_DIR_LIGHT_SHADOWS > 1 && !defined( SKIP_MOVING_SELF_SHADOW )
   DirectionalLightShadow b=directionalLightShadows[1];
   nearShade=min(nearShade,basicFilteredShadow(directionalShadowMap[1],b.shadowMapSize,b.shadowIntensity,b.shadowBias,b.shadowRadius,vDirectionalShadowCoord[1]));
  #endif
  float farShade=1.0;
  #if NUM_DIR_LIGHT_SHADOWS > 2
   DirectionalLightShadow c=directionalLightShadows[2];
   farShade=basicFilteredShadow(directionalShadowMap[2],c.shadowMapSize,c.shadowIntensity,c.shadowBias,c.shadowRadius,vDirectionalShadowCoord[2]);
   #if NUM_DIR_LIGHT_SHADOWS > 3 && !defined( SKIP_FAR_MOVING_SELF_SHADOW )
    DirectionalLightShadow d=directionalLightShadows[3];
    farShade=min(farShade,basicFilteredShadow(directionalShadowMap[3],d.shadowMapSize,d.shadowIntensity,d.shadowBias,d.shadowRadius,vDirectionalShadowCoord[3]));
   #endif
   farShade=mix(1.0,farShade,cascadeShadowCoverage(vDirectionalShadowCoord[2]));
  #endif
  // Prefer the detailed near maps; the coarse map never darkens their interior.
  return mix(farShade,nearShade,cascadeShadowCoverage(vDirectionalShadowCoord[0])*step(0.00001,a.shadowIntensity));
 }
 #endif
 `;
}
export function shadowVolume(radius,range,position,direction){
 const half=worldUnits(radius),camera=new THREE.OrthographicCamera(-half,half,half,-half,1,worldUnits(300+2*range));
 camera.up.set(0,0,1);camera.position.copy(position).addScaledVector(direction,worldUnits(Math.max(250,range+100)));camera.lookAt(position);camera.updateMatrixWorld(true);
 return new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
}
function visible(object,includeShadowRider=false){
 for(let o=object;o;o=o.parent)if(!o.visible&&!(includeShadowRider&&o.userData.castWhenHidden))return false;
 return true;
}
export function selectStaticCasters(candidates,position,radius=SHADOW_RADIUS_METRES){
 const ranked=[];for(const mesh of new Set(candidates)){
  if(!mesh?.isMesh||mesh.isSkinnedMesh||!visible(mesh)||!mesh.geometry)continue;
  const materials=(Array.isArray(mesh.material)?mesh.material:[mesh.material]).filter(Boolean);if(!materials.some(m=>m.visible!==false&&(!m.transparent||m.alphaTest>=.1)))continue;
  const geometry=mesh.geometry,triangles=(geometry.index?.count??geometry.attributes.position?.count??0)/3*(mesh.isInstancedMesh?mesh.count:1);if(!triangles||triangles>SHADOW_TRIANGLE_BUDGET)continue;
  if(!geometry.boundingBox)geometry.computeBoundingBox();if(geometry.boundingBox.max.y-geometry.boundingBox.min.y<worldUnits(.4))continue;
  mesh.updateWorldMatrix(true,false);if(!mesh.boundingSphere){if(mesh.isInstancedMesh)mesh.computeBoundingSphere();else if(!geometry.boundingSphere)geometry.computeBoundingSphere();}
  const sphere=(mesh.boundingSphere||geometry.boundingSphere).clone().applyMatrix4(mesh.matrixWorld),distance=Math.max(0,sphere.distanceToPoint(position));if(distance>worldUnits(radius))continue;ranked.push({mesh,triangles,distance});
 }
 ranked.sort((a,b)=>a.distance-b.distance);const selected=[];let triangles=0;for(const item of ranked){if(selected.length>=SHADOW_MAX_CASTERS)break;if(triangles+item.triangles>SHADOW_TRIANGLE_BUDGET)continue;triangles+=item.triangles;selected.push(item.mesh);}return selected;
}
export function selectDynamicCasters(roots,position,radius=SHADOW_RADIUS_METRES){
 const out=[],seen=new Set(),point=new THREE.Vector3(),limit=worldUnits(radius)**2;
 for(const root of roots||[])root?.traverse(mesh=>{
  if(!mesh.isMesh||seen.has(mesh)||!visible(mesh,true)||!mesh.geometry)return;
  seen.add(mesh);
  if(mesh.getWorldPosition(point).distanceToSquared(position)>limit)return;
  const materials=(Array.isArray(mesh.material)?mesh.material:[mesh.material]).filter(Boolean);
  if(materials.some(m=>m.visible!==false&&m.opacity!==0))out.push(mesh);
 });
 return out;
}
export function configureMovingShadowReceiver(material,synchronised){
 const current=material.defines;
 const skip=!synchronised;
 if(current?.SKIP_FAR_MOVING_SELF_SHADOW&&Boolean(current.SKIP_MOVING_SELF_SHADOW)===skip)return;
 material.defines={...current,SKIP_FAR_MOVING_SELF_SHADOW:1};
 if(skip)material.defines.SKIP_MOVING_SELF_SHADOW=1;
 else delete material.defines.SKIP_MOVING_SELF_SHADOW;
 material.needsUpdate=true;
}
function markMovingShadowReceivers(roots,synchronised){
 for(const root of roots||[])root?.traverse(mesh=>{
  if(!mesh.isMesh)return;
  for(const material of (Array.isArray(mesh.material)?mesh.material:[mesh.material]).filter(Boolean)){
   configureMovingShadowReceiver(material,synchronised);
  }
 });
}
export class SunShadows{
 constructor(scene,renderer,light,getTargets=()=>({casters:[],receivers:[],dynamicRoots:[]})){
  Object.assign(this,{scene,renderer,light,getTargets});
  this.settings={intensity:100,resolution:SHADOW_SIZE,radius:SHADOW_RADIUS_METRES,distance:SHADOW_DISTANCE_METRES,blur:2};this.enabled=true;this.refreshHz=30;this.frameRate=null;this.clock=new FrameLimiter(this.refreshHz);
  this.mode='classic';this.mapMode='both';this.realTime=false;this.sceneryDirty=true;this.lastSelection=-Infinity;this.selectionPosition=new THREE.Vector3();
  this.scenery=new SceneryShadows(scene,{includeGrass:true});this.farScenery=new SceneryShadows(scene);
  this.casters=new Set();this.farCasters=new Set();this.dynamicCasters=new Set();this.farDynamic=new Set();this.receivers=new Set();this.casterVersions=new Map();this.farVersions=new Map();
  this.direction=new THREE.Vector3();this.mapDirection=new THREE.Vector3();this.farDirection=new THREE.Vector3();this.center=new THREE.Vector3();this.farCenter=new THREE.Vector3();this.nextMap=0;this.nextNearSun=0;this.nextFarSun=0;this.nextFarMoving=0;this.dirty=true;
  this.hiddenRiders=new Set();this.passCounts=[0,0,0,0,0];
  this.headlightCasters=new Set();
  this.originalShadowRender=renderer.shadowMap.render;
  if(this.originalShadowRender){const owner=this;renderer.shadowMap.render=function(...args){try{return owner.originalShadowRender.apply(this,args);}finally{owner.restoreRiders();owner.scenery.hide();owner.farScenery.hide();owner.headlightScenery?.hide();}};}
  THREE.ShaderLib.depth.fragmentShader=slopeBiasedShadowDepth(THREE.ShaderLib.depth.fragmentShader);
  THREE.ShaderChunk.shadowmap_pars_fragment=shadowEdgeFade(THREE.ShaderChunk.shadowmap_pars_fragment);
  THREE.ShaderChunk.lights_fragment_begin=THREE.ShaderChunk.lights_fragment_begin.replace('getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] )','basicCombinedSunShadow()').replace('( directLight.visible && receiveShadow ) ? basicCombinedSunShadow()', '( directLight.visible && receiveShadow && any( greaterThan( directLight.color, vec3( 0.0 ) ) ) ) ? basicCombinedSunShadow()');
  THREE.ShaderChunk.lights_fragment_begin=THREE.ShaderChunk.lights_fragment_begin.replace('getShadow( spotShadowMap[ i ], spotLightShadow.shadowMapSize, spotLightShadow.shadowIntensity, spotLightShadow.shadowBias, spotLightShadow.shadowRadius, vSpotLightCoord[ i ] )','basicFilteredShadow( spotShadowMap[ i ], spotLightShadow.shadowMapSize, spotLightShadow.shadowIntensity, spotLightShadow.shadowBias, spotLightShadow.shadowRadius, vSpotLightCoord[ i ] )');
  renderer.shadowMap.type=THREE.BasicShadowMap;renderer.shadowMap.autoUpdate=false;renderer.shadowMap.enabled=true;renderer.shadowMap.needsUpdate=false;
  // The fragment shader reads these slots in the same order.
  this.dynamicLight=new THREE.DirectionalLight(0xffffff,0);
  this.farLight=new THREE.DirectionalLight(0xffffff,0);
  this.farMovingLight=new THREE.DirectionalLight(0xffffff,0);
  this.lights=[light,this.dynamicLight,this.farLight,this.farMovingLight];
  scene.add(light.target,...this.lights.slice(1).flatMap(source=>[source,source.target]));
  // Near opaque scenery uses back faces to keep lit surfaces out of their own shadow.
  light.shadow.camera.userData.nearSceneryShadowSide=THREE.BackSide;
  this.originalUpdates=this.lights.map(source=>source.shadow.updateMatrices);
  for(const [i,source]of this.lights.entries()){
   source.castShadow=true;source.shadow.intensity=SHADOW_INTENSITY;source.shadow.camera.up.set(0,0,1);source.shadow.normalBias=worldUnits(.04);source.shadow.radius=this.settings.blur;source.shadow.autoUpdate=false;source.shadow.needsUpdate=false;
   source.shadow.updateMatrices=(...args)=>{this.selectPass(i);return this.originalUpdates[i].apply(source.shadow,args);};
  }
  this.resizeMaps();this.configureCamera();this.resetStats();
 }
 get farRadius(){return Math.max(this.settings.radius,this.settings.distance);}
 isFarLight(source){return source===this.farLight||source===this.farMovingLight;}
 restoreRiders(){
  for(const root of this.hiddenRiders)root.visible=false;
  this.hiddenRiders.clear();
 }
 selectPass(pass){
  this.passCounts[pass]++;
  this.restoreRiders();
  for(const mesh of new Set([...this.casters,...this.farCasters,...this.dynamicCasters,...this.farDynamic,...this.headlightCasters])){mesh.castShadow=false;if(mesh.userData.shadowOnly)mesh.visible=false;}
  const selected=this.mode==='treegen'&&pass===0?new Set([...this.casters,...this.dynamicCasters]):[this.casters,this.dynamicCasters,this.farCasters,this.farDynamic,this.headlightCasters][pass];
  for(const mesh of selected)this.enableCaster(mesh);
 }
 enableCaster(mesh){
  mesh.castShadow=true;
  if(mesh.userData.shadowOnly)mesh.visible=true;
  for(let root=mesh;root;root=root.parent){
   if(!root.visible&&root.userData.castWhenHidden){
    this.hiddenRiders.add(root);
    root.visible=true;
   }
  }
 }
 attachHeadlight(light,getBike){
  this.headlight=light;
  this.headlightScenery=new SceneryShadows(this.scene,{includeGrass:true});
  this.headlightSources=[];
  this.nextHeadlightSelection=0;
  const shadow=light.shadow;
  this.originalHeadlightUpdate=shadow.updateMatrices;
  shadow.autoUpdate=false;
  shadow.mapSize.set(512,512);
  shadow.camera.near=worldUnits(.15);
  shadow.normalBias=worldUnits(.025);
  shadow.bias=-.00015;
  shadow.radius=1.15;
  light.castShadow=true;shadow.intensity=this.enabled?1:0;
  shadow.updateMatrices=(...args)=>{
   this.selectPass(4);
   const bike=getBike();
   for(const mesh of this.dynamicCasters){
    let node=mesh;
    while(node&&node!==bike)node=node.parent;
    if(!node)this.enableCaster(mesh);
   }
   return this.originalHeadlightUpdate.apply(shadow,args);
  };
 }
 clearFlags(){
  this.restoreRiders();
  for(const mesh of new Set([...this.casters,...this.farCasters,...this.dynamicCasters,...this.farDynamic,...this.headlightCasters]))mesh.castShadow=false;
  for(const mesh of this.receivers)mesh.receiveShadow=false;this.scenery.hide();this.farScenery.hide();this.headlightScenery?.hide();
  for(const set of[this.casters,this.farCasters,this.dynamicCasters,this.farDynamic,this.headlightCasters,this.receivers])set.clear();this.casterVersions.clear();this.farVersions.clear();
 }
 setEnabled(enabled){
  enabled=Boolean(enabled);if(this.enabled===enabled)return;
  this.enabled=enabled;
  if(this.headlight){this.headlight.shadow.intensity=enabled?1:0;if(!enabled)this.headlight.shadow.needsUpdate=false;}
  if(enabled)this.invalidate();
  else{
   // Keep receiver flags/light slots and cached depth maps intact. Disabling
   // is a uniform + scheduling change, not a scenery/material rebuild.
   this.restoreRiders();this.scenery.hide();this.farScenery.hide();this.headlightScenery?.hide();
   for(const set of [this.casters,this.farCasters,this.dynamicCasters,this.farDynamic,this.headlightCasters])for(const mesh of set)mesh.castShadow=false;
   this.renderer.shadowMap.needsUpdate=false;for(const source of this.lights)source.shadow.needsUpdate=false;
  }
  this.updateMapIntensities();
 }
 // Only change the shadow pipeline. Streamed scenery, geometry and bake caches
 // are untouched; shadow-only proxies are recreated to select the depth shader.
 setMode(mode){
  if(!['classic','treegen'].includes(mode))return false;
  if(this.mode===mode)return true;
  this.clearFlags();this.scenery.dispose();this.farScenery.dispose();
  this.mode=mode;this.resetStats();const treegen=mode==='treegen';
  this.scenery=new SceneryShadows(this.scene,{includeGrass:!treegen,depthAware:treegen});
  this.farScenery=new SceneryShadows(this.scene);
  this.renderer.shadowMap.type=treegen?THREE.PCFShadowMap:THREE.BasicShadowMap;
  for(const source of this.lights.slice(1)){
   source.castShadow=!treegen;source.shadow.needsUpdate=false;
   if(treegen){this.scene.remove(source,source.target);source.shadow.map?.dispose();source.shadow.map=null;source.shadow.mapPass?.dispose();source.shadow.mapPass=null;}
   else this.scene.add(source,source.target);
  }
  this.light.shadow.camera.userData.nearSceneryShadowSide=treegen?THREE.DoubleSide:THREE.BackSide;
  this.mapMode='both';this.treegenPoses=new Map();this.configureCamera();this.invalidate();this.nextTreegenMoving=0;
  this.updateMapIntensities();return true;
 }
 setMapMode(mode){
  this.mapMode=mode;
  this.updateMapIntensities();
 }
 setNearCasterFaces(mode){
  const {shadow}=this.light;
  const faces={front:THREE.FrontSide,back:THREE.BackSide,both:THREE.DoubleSide};
  if(mode==='default')shadow.camera.userData.nearSceneryShadowSide=this.mode==='treegen'?THREE.DoubleSide:THREE.BackSide;
  else shadow.camera.userData.nearSceneryShadowSide=faces[mode];
  if(this.enabled){
   shadow.needsUpdate=true;
   this.renderer.shadowMap.needsUpdate=true;
  }
 }
 updateMapIntensities(){
  for(const source of this.lights){
   const far=this.isFarLight(source);
   const selected=this.mode==='treegen'?source===this.light:this.mapMode==='both'||this.mapMode===(far?'far':'near');
   const direction=far?this.farDirection:this.mapDirection;
   const active=this.enabled&&selected&&(this.dirty||direction.y>0)&&(source!==this.farMovingLight||this.farDynamic.size);
   source.shadow.intensity=active?this.settings.intensity/100:0;
  }
 }
 configureCamera(){
  for(const source of this.lights){
   const radius=this.isFarLight(source)?this.farRadius:this.settings.radius,half=worldUnits(radius);
   const treegen=this.mode==='treegen';
   const {camera,mapSize}=source.shadow;
   Object.assign(camera,{left:-half,right:half,top:half,bottom:-half,near:1,far:worldUnits(300+2*(treegen?radius:this.farRadius))});
   camera.updateProjectionMatrix();
   camera.userData.shadowCasterBiasRadius=treegen?0:.5+.25*this.settings.blur;
   // Bound the offset in world space so steep faces retain contact shadows.
   camera.userData.shadowCasterBiasLimit=worldUnits(.2)/(camera.far-camera.near);
   const texel=2*half/mapSize.x;
   source.shadow.bias=treegen?-.0003:-Math.max(worldUnits(.015),texel*.08)/(camera.far-camera.near);
   source.shadow.normalBias=worldUnits(treegen?.05:.04);
  }
 }
 resizeMaps(){for(const source of this.lights){source.shadow.map?.dispose();source.shadow.map=null;source.shadow.mapPass?.dispose();source.shadow.mapPass=null;const size=this.isFarLight(source)?Math.min(512,this.settings.resolution):this.settings.resolution;source.shadow.mapSize.set(size,size);}}
 setSetting(setting,value){
  const valid=Number.isFinite(value)&&(setting==='intensity'?value>=0&&value<=100:setting==='resolution'?Number.isInteger(value)&&value>=64&&value<=2048:setting==='radius'||setting==='distance'?value>=40&&value<=1000:setting==='blur'?value>=0&&value<=4:false);if(!valid)return false;if(this.settings[setting]===value)return true;this.settings[setting]=value;
  if(setting==='intensity')this.updateMapIntensities();
  else if(setting==='blur'){
   for(const source of this.lights)source.shadow.radius=value;
   this.configureCamera();this.invalidate();
  }
  else{if(setting==='resolution')this.resizeMaps();this.configureCamera();this.invalidate();}return true;
 }
 resetStats(){this.passCounts.fill(0);this.statsStarted=performance.now();}
 stats(){return {mode:this.mode,enabled:this.enabled,sunMaps:this.enabled?(this.mode==='treegen'?1:4):0,
  sunPasses:this.passCounts.slice(0,4).reduce((a,b)=>a+b,0),headlightPasses:this.passCounts[4],
  passCounts:[...this.passCounts],staticBatches:this.casters.size,dynamicCasters:this.dynamicCasters.size,
  elapsedMs:this.statsStarted===undefined?null:performance.now()-this.statsStarted,
  resolution:this.settings.resolution,radius:this.settings.radius,shadowHz:this.mode==='treegen'?Math.min(10,this.refreshHz):this.refreshHz};}
 describe(){const s=this.settings;if(this.mode==='treegen')return `TreeGen PCF shadows ${this.enabled?'enabled':'disabled'} · ${s.resolution}² / ${s.radius} m · up to ${Math.min(10,this.refreshHz)} Hz moving`;return `Shadows ${this.enabled?'enabled':'disabled'} · ${s.intensity}% · near ${s.resolution}×${s.resolution} / ${s.radius} m frustum · distance ${s.distance} m · far ${this.farLight.shadow.mapSize.x}×${this.farLight.shadow.mapSize.y} · blur ${s.blur}`;}
 setFrameRate(fps){if(![25,30,60].includes(fps))return false;if(this.frameRate!==fps){this.frameRate=fps;this.clock.reset();}return true;}
 setFrequency(hz){if(!SHADOW_FREQUENCIES.includes(hz))return false;if(this.refreshHz!==hz){this.refreshHz=hz;this.clock.setRate(hz);}return true;}
 setRealTime(value){this.realTime=Boolean(value);}
 sunInterval(far){return Math.max(this.realTime?(far?REAL_FAR_SUN_MS:REAL_NEAR_SUN_MS):0,1000/Math.min(this.refreshHz,far?FAR_SUN_SHADOW_HZ:NEAR_SUN_SHADOW_HZ));}
 // Late-arriving data is coalesced at the next normal selection window;
 // never invalidate the current maps or reset the dynamic shadow clock.
 invalidateScenery(){this.sceneryDirty=true;}
 invalidate(){this.dirty=true;this.sceneryDirty=true;this.nextMap=0;this.nextNearSun=0;this.nextFarSun=0;this.nextFarMoving=0;this.nextHeadlightSelection=0;this.nextTreegenMoving=0;this.clock.reset();}
 placeLight(source,position,direction){source.target.position.copy(position);source.position.copy(position).addScaledVector(direction,worldUnits(Math.max(250,(this.mode==='treegen'?this.settings.radius:this.farRadius)+100)));source.target.updateMatrixWorld();source.shadow.needsUpdate=true;this.renderer.shadowMap.needsUpdate=true;}
 changed(selected,current,versions){return selected.length!==current.size||selected.some(mesh=>!current.has(mesh)||versions.get(mesh)!==`${mesh.count||1}:${mesh.instanceMatrix?.version||0}:${Math.min(assetFadeClock.value,mesh.userData.assetFadeUntil||0)}`);}
 versions(selected){return new Map(selected.map(mesh=>[mesh,`${mesh.count||1}:${mesh.instanceMatrix?.version||0}:${Math.min(assetFadeClock.value,mesh.userData.assetFadeUntil||0)}`]));}
 updateTreegen(now,position){
  const radius=this.settings.radius;
  let targets,redraw=false,reproject=false;
  const moved=this.selectionPosition.distanceToSquared(position)>worldUnits(5)**2;
  const recenter=this.center.distanceToSquared(position)>worldUnits(radius/4)**2;
  if(this.dirty||recenter||now>=this.nextMap&&(this.sceneryDirty||moved||now-this.lastSelection>=SCENERY_IDLE_REFRESH_MS)){
   targets=this.getTargets(false)||{};const sources=targets.casters||[];
   this.headlightSources=targets.headlightCasters??sources;this.nextHeadlightSelection=0;
   const volume=shadowVolume(radius,radius,position,this.direction);
   const unclassified=selectStaticCasters(sources.filter(mesh=>!mesh.userData?.shadowCategory),position,radius);
   const tagged=sources.filter(mesh=>mesh.userData?.shadowCategory);
   const selected=[...this.scenery.select(tagged,position,radius,volume),...unclassified];
   this.receivers=new Set((targets.receivers||[]).filter(mesh=>mesh?.isMesh));
   // As in the Studio default, avoid self-shadowing on flat visual cards;
   // reconstructed shadow depth belongs to the light-facing shadow proxy.
   for(const mesh of this.receivers)mesh.receiveShadow=!mesh.userData.treeSprite;
   redraw=this.dirty||recenter||this.changed(selected,this.casters,this.casterVersions);
   if(redraw){for(const mesh of this.casters)mesh.castShadow=false;this.casters=new Set(selected);this.casterVersions=this.versions(selected);this.center.copy(position);this.mapDirection.copy(this.direction);reproject=true;}
   this.nextMap=now+SHADOW_SCENERY_REFRESH_MS;this.lastSelection=now;this.selectionPosition.copy(position);this.sceneryDirty=false;this.dirty=false;
  }
  if(sunProjectionDue(now,this.nextNearSun,this.direction,this.mapDirection,2*radius/this.light.shadow.mapSize.x)){
   this.mapDirection.copy(this.direction);redraw=true;reproject=true;
  }
  // One shared scene depth map. Animated riders still need periodic refresh,
  // capped at 10 Hz so a dense forest is not redrawn on every frame.
  if(redraw||now>=this.nextTreegenMoving){
   targets??=this.getTargets(true)||{};
   const selected=selectDynamicCasters(targets.dynamicRoots,position,radius);
   for(const mesh of this.dynamicCasters)mesh.castShadow=false;
   // Compare actual poses at the capped cadence, including skeletal motion.
   // A stationary rider or scenery-only preview need not refresh the map.
   const poses=new Map();let changed=selected.length!==this.dynamicCasters.size;
   for(const mesh of selected){
    const values=[...mesh.matrixWorld.elements,...(mesh.morphTargetInfluences??[])];
    for(const bone of mesh.skeleton?.bones??[])values.push(bone.position.x,bone.position.y,bone.position.z,bone.quaternion.x,bone.quaternion.y,bone.quaternion.z,bone.quaternion.w,bone.scale.x,bone.scale.y,bone.scale.z);
    const previous=this.treegenPoses?.get(mesh);if(!previous||values.length!==previous.length||values.some((v,i)=>Math.abs(v-previous[i])>1e-5))changed=true;
    poses.set(mesh,values);
   }
   this.treegenPoses=poses;redraw=redraw||changed;
   this.dynamicCasters=new Set(selected);
   for(const mesh of selected){mesh.receiveShadow=true;this.receivers.add(mesh);}
   this.nextTreegenMoving=now+1000/Math.min(10,this.refreshHz);
  }
  if(redraw){this.placeLight(this.light,this.center,this.mapDirection);if(reproject)this.nextNearSun=now+this.sunInterval(false);}
  // Headlights remain independent from the sunlight option.
  if(this.headlight?.intensity>0){
   if(now>=this.nextHeadlightSelection){const meters=this.headlight.distance>0?this.headlight.distance/worldUnits(1):30;this.headlightCasters=new Set(this.headlightScenery.select(this.headlightSources.filter(mesh=>mesh.parent),this.headlight.position,meters+12));this.nextHeadlightSelection=now+250;}
   this.headlight.shadow.needsUpdate=true;this.renderer.shadowMap.needsUpdate=true;
  }
  this.updateMapIntensities();
 }
 update(now,position,sunDirection){
  const synchronised=this.frameRate!==null&&this.refreshHz>=this.frameRate;
  if(!this.enabled||(!synchronised&&!this.clock.shouldRun(now)))return;this.direction.copy(sunDirection||new THREE.Vector3(...SUN_POSITION)).normalize();if(this.mode==='treegen'){this.updateTreegen(now,position);return;}let targets;
  let farMoved=false;
  const moved=this.selectionPosition.distanceToSquared(position)>worldUnits(5)**2;
  const selectionDue=now>=this.nextMap&&(!this.realTime||this.sceneryDirty||moved||now-this.lastSelection>=SCENERY_IDLE_REFRESH_MS);
  if(this.dirty||selectionDue){
   targets=this.getTargets(false)||{};const sources=targets.casters||[],volume=shadowVolume(this.settings.radius,this.farRadius,position,this.direction);
   this.headlightSources=targets.headlightCasters??sources;
   this.nextHeadlightSelection=0;
   const unclassified=selectStaticCasters(sources.filter(mesh=>!mesh.userData?.shadowCategory),position,this.settings.distance),tagged=sources.filter(mesh=>mesh.userData?.shadowCategory);
   const selected=[...this.scenery.select(tagged,position,this.settings.distance,volume),...unclassified];
   const farSelected=[...this.farScenery.select(tagged,position,this.settings.distance),...unclassified];
   const receivers=new Set((targets.receivers||[]).filter(mesh=>mesh?.isMesh));
   for(const mesh of receivers)if(!mesh.receiveShadow)mesh.receiveShadow=true;
   // Removed objects are already disposed/hidden by their owning tile.
   this.receivers=receivers;
   if(this.dirty||this.changed(selected,this.casters,this.casterVersions)||this.center.distanceToSquared(position)>worldUnits(this.settings.radius/4)**2){
    for(const mesh of this.casters)mesh.castShadow=false;this.casters=new Set(selected);this.casterVersions=this.versions(selected);this.center.copy(position);this.mapDirection.copy(this.direction);this.placeLight(this.light,position,this.direction);this.nextNearSun=now+this.sunInterval(false);
   }
   farMoved=this.dirty||this.farCenter.distanceToSquared(position)>worldUnits(this.farRadius/4)**2;
   if(farMoved||this.changed(farSelected,this.farCasters,this.farVersions)){
    for(const mesh of this.farCasters)mesh.castShadow=false;this.farCasters=new Set(farSelected);this.farVersions=this.versions(farSelected);this.farCenter.copy(position);this.farDirection.copy(this.direction);this.placeLight(this.farLight,position,this.direction);this.nextFarSun=now+this.sunInterval(true);
    farMoved=true;
   }
   this.nextMap=now+SHADOW_SCENERY_REFRESH_MS;this.lastSelection=now;this.selectionPosition.copy(position);this.dirty=false;this.sceneryDirty=false;
  }
  // Reproject cached static proxies as the sun moves, without repeating
  // visibility searches and rebuilding thousands of instance matrices.
  // Keep the near/dynamic and far/dynamic cascades in the same projection.
  if(sunProjectionDue(now,this.nextNearSun,this.direction,this.mapDirection,2*this.settings.radius/this.light.shadow.mapSize.x)){
   this.mapDirection.copy(this.direction);this.placeLight(this.light,this.center,this.mapDirection);
   this.nextNearSun=now+this.sunInterval(false);
  }
  if(sunProjectionDue(now,this.nextFarSun,this.direction,this.farDirection,2*this.farRadius/this.farLight.shadow.mapSize.x)){
   this.farDirection.copy(this.direction);this.placeLight(this.farLight,this.farCenter,this.farDirection);
   this.nextFarSun=now+this.sunInterval(true);farMoved=true;
  }
  {
   targets??=this.getTargets(true)||{};for(const mesh of this.dynamicCasters)mesh.castShadow=false;
   if(farMoved||now>=this.nextFarMoving){
    const point=new THREE.Vector3(),nearLimit=worldUnits(this.settings.radius*.8)**2;
    for(const mesh of this.farDynamic)mesh.castShadow=false;
    this.farDynamic=new Set(selectDynamicCasters(targets.dynamicRoots,position,this.settings.distance)
     .filter(mesh=>mesh.getWorldPosition(point).distanceToSquared(position)>nearLimit));
    if(this.farDynamic.size)this.placeLight(this.farMovingLight,this.farCenter,this.farDirection);
    this.nextFarMoving=now+FAR_MOVING_REFRESH_MS;
   }
   markMovingShadowReceivers(targets.dynamicRoots,synchronised);
   this.dynamicCasters=new Set(selectDynamicCasters(targets.dynamicRoots,position,Math.min(this.settings.radius*1.5,this.settings.distance)));for(const mesh of this.dynamicCasters){mesh.receiveShadow=true;this.receivers.add(mesh);}
   // Keep the projection aligned with cached scenery at the selected frequency.
   this.placeLight(this.dynamicLight,this.center,this.mapDirection);
   if(this.headlight?.intensity>0){
    if(now>=this.nextHeadlightSelection){
     const meters=this.headlight.distance>0?this.headlight.distance/worldUnits(1):30;
     this.headlightCasters=new Set(this.headlightScenery.select(this.headlightSources.filter(mesh=>mesh.parent),this.headlight.position,meters+12));
     this.nextHeadlightSelection=now+250;
    }
    this.headlight.shadow.needsUpdate=true;
    this.renderer.shadowMap.needsUpdate=true;
   }
  }
  this.updateMapIntensities();
 }
 dispose(){
  this.setEnabled(false);
  this.scenery.dispose();this.farScenery.dispose();this.headlightScenery?.dispose();
  if(this.originalShadowRender)this.renderer.shadowMap.render=this.originalShadowRender;
  for(const [i,source]of this.lights.entries()){
   source.shadow.updateMatrices=this.originalUpdates[i];
   source.shadow.dispose();source.shadow.map=null;source.shadow.mapPass=null;
  }
  if(this.headlight)this.headlight.shadow.updateMatrices=this.originalHeadlightUpdate;
  this.scene.remove(this.light.target,...this.lights.slice(1).flatMap(source=>[source,source.target]));
 }
}
export function renderWithShadows(renderer,scene,camera,shadows,now,position,direction,onError=()=>{}){
 const renderTarget=renderer.getRenderTarget?.()??null;
 const disable=error=>{try{shadows?.setEnabled(false);}catch{}renderer.resetState?.();renderer.setRenderTarget?.(renderTarget);onError(error);};
 try{shadows?.update(now,position,direction);}catch(error){disable(error);}
 try{renderer.render(scene,camera);}catch(error){if(!shadows?.enabled)throw error;disable(error);renderer.render(scene,camera);}
}
