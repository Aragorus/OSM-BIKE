import {materialLab} from './gpu-material-stages.js';
import {installMaterialTrace,materialGroup,traceFrameBegin,traceFrameEnd} from './gpu-material-trace.js';
import {nativeSkyMaterial,updateNativeSky,nativeWaterMaterial,nativeFog} from './gpu-environment.js';
import {gpuWorkStopped} from './gpu-stage-config.js';
import {packNativeWaterGeometry} from './gpu-water-surface.js';
import {asyncPipelineGroups,installAsyncStreamingPipelines} from './gpu-streaming-pipelines.js';
import {stabilizedShadowCenter} from './shadow-stabilization.js';
// Native WebGPU path for the GPU fork. WebGL remains an explicit comparison mode.
export const gpuEnabled=typeof window!=='undefined'&&new URLSearchParams(location.search).get('renderer')!=='webgl';
export const G=gpuEnabled?await import('./vendor/three.webgpu.js'):null;
export const N=gpuEnabled?await import('./vendor/three.tsl.js'):null;
export function haltGpuRendering(renderer,error,source='render'){
  if(renderer.wowbikeGpuFault)return;
  renderer.wowbikeGpuFault=String(error?.message||error||'Unknown GPU failure');
  renderer.wowbikeGpuFaultDetail={source,stack:typeof error?.stack==='string'?error.stack:null,renderContext:renderer.wowbikeGpuRenderContext??null};
  const backend=renderer.isWebGLRenderer?'WebGL2':'WebGPU';
  console.error(backend+' rendering halted: '+renderer.wowbikeGpuFault.slice(0,3500),error);
  const notice=typeof document!=='undefined'?document.getElementById('graphics-context-notice'):null;
  if(notice){notice.hidden=false;notice.textContent=backend+' rendering stopped after a graphics error. Your ride is paused. Reload to try again.';if(new URLSearchParams(location.search).has('gpuDebug'))notice.textContent+=' '+renderer.wowbikeGpuFault.slice(0,1200);}
}
export async function makeGPURenderer(canvas){
  if(!navigator.gpu)throw Error('Native WebGPU is unavailable. Use Chrome with hardware acceleration, or ?renderer=webgl for comparison.');
  const renderer=new G.WebGPURenderer({canvas,antialias:false,powerPreference:'high-performance'});
  await renderer.init();
  if(!renderer.backend.isWebGPUBackend){renderer.dispose();throw Error('Native WebGPU adapter unavailable (WebGL fallback not accepted).');}
  // Capture the failing material/binding without adding per-frame diagnostic work.
  const bindings=renderer._bindings;
  if(bindings?.updateForRender){const update=bindings.updateForRender;bindings.updateForRender=function(renderObject){
    try{return update.call(this,renderObject);}catch(error){
      try{const o=renderObject.object,m=renderObject.material,invalidBindings=[];
        for(const group of renderObject.getBindings())for(const b of group.bindings)if(b.isSampledTexture&&!b.texture?.isTexture)invalidBindings.push({name:b.name,type:typeof b.texture,isNull:b.texture===null,nodeType:b.textureNode?.constructor?.name,nodeValueType:typeof b.textureNode?.value,property:b.textureNode?.referenceNode?.property??b.textureNode?.property??null});
        renderer.wowbikeGpuRenderContext={object:o?.name,objectType:o?.type,material:m?.name,materialType:m?.type,meshId:o?.id,materialId:m?.id,grass:o?.userData?.grassPreset??null,invalidBindings,materialMaps:Object.fromEntries(['map','normalMap','roughnessMap','alphaMap','aoMap','bumpMap','emissiveMap','envMap'].map(k=>[k,m?.[k]?.isTexture?m[k].id:null]))};
      }catch{}throw error;
    }
  };}
  renderer.onDeviceLost=info=>haltGpuRendering(renderer,info?.message||'WebGPU device lost','device lost');
  renderer.backend.device?.addEventListener('uncapturederror',e=>haltGpuRendering(renderer,e.error||'Uncaptured WebGPU error','uncaptured device error'));
  installMaterialTrace(renderer);
  const groups=asyncPipelineGroups(new URLSearchParams(location.search).get('asyncPipelines'));
  if(groups.length){
    const previews=new Map();
    const fallbackMaterial=(object,source,category)=>{
      if(!['terrain','deck','horizon'].includes(category)||!object.geometry)return null;
      const vertexColors=category!=='deck'&&!!object.geometry.attributes.color;
      const key=[category,vertexColors,source.side,source.depthWrite,source.depthTest,source.polygonOffset,source.polygonOffsetFactor,source.polygonOffsetUnits].join('/');
      if(!previews.has(key)){
        const mat=new G.MeshLambertNodeMaterial({color:vertexColors?0xffffff:category==='deck'?0x606060:0x968a6c,vertexColors,side:source.side,depthWrite:source.depthWrite,depthTest:source.depthTest,polygonOffset:source.polygonOffset,polygonOffsetFactor:source.polygonOffsetFactor,polygonOffsetUnits:source.polygonOffsetUnits});
        mat.name='WOW streaming preview '+category;previews.set(key,mat);
      }
      return previews.get(key);
    };
    renderer.wowbikeAsyncPipelines=installAsyncStreamingPipelines(renderer,{groups,fallbackMaterial,onError:error=>haltGpuRendering(renderer,error,'asynchronous scenery pipeline')});
    // Shared previews live with this renderer, never with an individual tile.
    if(renderer.wowbikeAsyncPipelines){const dispose=renderer.dispose;renderer.dispose=function(...args){for(const mat of previews.values())mat.dispose();previews.clear();return dispose.apply(this,args);};}
  }
  renderer.shadowMap.type=G.PCFShadowMap;renderer.shadowMap.autoUpdate=false;
  return renderer;
}
// Transitional bridge for custom GLSL. Explicitly skip unsupported sky/snow/particle
// passes rather than feed them to a WebGPU pipeline; water receives a simple material.
const waterMaterials=new WeakMap();
function waterFallback(material){
  if(!material.uniforms?.uNear?.value?.isColor)return null;
  let result=waterMaterials.get(material);
  if(!result){result=new G.MeshStandardMaterial({roughness:.36,metalness:0,transparent:true,depthWrite:false,side:G.DoubleSide});waterMaterials.set(material,result);material.addEventListener('dispose',()=>result.dispose());}
  result.color.copy(material.uniforms.uNear.value);result.opacity=Math.min(.91,Math.max(.35,material.uniforms.uDeepAlpha?.value??.82));return result;
}
const strideChecked=new WeakSet();
// Legacy decoded geometry can use packed RGB8/16. WebGPU vertex strides must be four-byte aligned.
function alignVertexAttributes(geometry){if(!geometry||strideChecked.has(geometry))return;strideChecked.add(geometry);for(const [name,a] of Object.entries(geometry.attributes)){if(!a.array||a.isInterleavedBufferAttribute||a.isStorageBufferAttribute||a.isStorageInstancedBufferAttribute||a.array.BYTES_PER_ELEMENT*a.itemSize%4===0)continue;const values=new Float32Array(a.count*a.itemSize);for(let i=0;i<a.count;i++)for(let k=0;k<a.itemSize;k++)values[i*a.itemSize+k]=a.getComponent(i,k);const replacement=a.isInstancedBufferAttribute?new G.InstancedBufferAttribute(values,a.itemSize,false,a.meshPerAttribute):new G.BufferAttribute(values,a.itemSize);geometry.setAttribute(name,replacement);}}
let lastReport={backend:'WebGPU',skippedShaderObjects:0,waterFallbacks:0,frames:0};
export function gpuRenderReport(){return {...lastReport};}
export function drawGPUScreen(renderer,scene,camera,sky){
  if(gpuWorkStopped(renderer))return;
  const restored=[];let skipped=0,water=0,skyNative=false;const flags=new URLSearchParams(location.search);if(!flags.has("flatFog")&&materialLab.has(3))nativeFog(scene);
  if(sky?.horizonColor){scene.background??=new G.Color();if(scene.background.isColor)scene.background.copy(sky.horizonColor);}
  // The legacy horizontal-fog shader uses a negative near distance as a flag;
  // the native WebGPU fog uses ordinary positive depth distances in this stage.
  const fog=scene.fog,near=fog?.near;
  scene.traverseVisible(object=>{
    alignVertexAttributes(object.geometry);const source=object.material;if(!source)return;
    if(materialLab.active){const group=materialGroup(object,Array.isArray(source)?source[0]:source);if((group==='grass'&&!materialLab.has(10))||(group==='trees'&&!materialLab.has(11))){restored.push([object,"visible",object.visible]);object.visible=false;return;}}if(flags.has("noGrass")&&object.userData.grassPreset){restored.push([object,"visible",object.visible]);object.visible=false;return;}
    const materials=Array.isArray(source)?source:[source];if(!materials.some(m=>m?.isShaderMaterial))return;
    if(object===sky?.mesh&&source===sky.material&&materialLab.has(2)&&!flags.has("flatSky")){
      const replacement=nativeSkyMaterial(source);updateNativeSky(source);
      restored.push([object,'material',source]);
      object.material=replacement;object.position.copy(camera.position);object.scale.setScalar(camera.far*.75);object.updateMatrix();object.updateMatrixWorld(true);skyNative=true;return;
    }
    const replacements=materials.map(m=>m?.isShaderMaterial?((flags.has("simpleWater")||!materialLab.has(12)?null:nativeWaterMaterial(m))??waterFallback(m)):m);
    if(replacements.some(m=>!m)){restored.push([object,'visible',object.visible]);object.visible=false;skipped++;}
    else{if(replacements.some(m=>m?.userData?.gpuWater))packNativeWaterGeometry(object.geometry);restored.push([object,'material',source]);object.material=Array.isArray(source)?replacements:replacements[0];water++;}
  });
  renderer.wowbikeAsyncPipelines?.beginFrame();
  const sampled=traceFrameBegin(renderer);
  try{renderer.render(scene,camera);traceFrameEnd(renderer,sampled);lastReport={backend:'WebGPU',skippedShaderObjects:skipped,nativeWaterObjects:water,nativeSky:skyNative,frames:lastReport.frames+1};}
  catch(error){haltGpuRendering(renderer,error,'renderer.render');}
  finally{for(const [object,key,value] of restored)object[key]=value;if(fog?.isFog)fog.near=near;}
}
// Retain the application's shadow settings API, use native directional shadows;
// advanced legacy cascaded/custom shader shadow modes are not enabled yet.
export class NativeSunShadows{
  constructor(scene,renderer,light,getTargets){this.scene=scene;this.renderer=renderer;this.light=light;this.getTargets=getTargets;this.settings={intensity:100,resolution:1024,radius:100,distance:600,blur:2};this.enabled=false;this.frequency=30;this.next=0;this.nextSelection=0;this.mode='native';this.casters=new Set();this.receivers=new Set();this.center=new G.Vector3();this.direction=new G.Vector3();this.hasCenter=false;scene.add(light.target);light.shadow.normalBias=.035;light.shadow.bias=-.00015;this.configure();}
  configure(){const {radius,resolution,intensity}=this.settings,shadow=this.light.shadow,r=Math.max(15,Math.min(250,radius))/.9144;Object.assign(shadow.camera,{left:-r,right:r,top:r,bottom:-r,near:1,far:2400});shadow.camera.updateProjectionMatrix();const size=Math.min(2048,Math.max(256,resolution));if(shadow.mapSize.x!==size){shadow.map?.dispose();shadow.map=null;shadow.mapSize.set(size,size);}shadow.intensity=Math.max(0,Math.min(1,intensity/100));shadow.radius=Math.max(0,this.settings.blur??2);shadow.autoUpdate=false;shadow.needsUpdate=true;}
  setMode(mode){this.mode='native';return true;}setSetting(k,v){this.settings[k]=v;this.configure();this.invalidate();}setFrequency(v){this.frequency=Math.max(1,v||30);}setFrameRate(){}setMapMode(){}setRealTime(){}setNearCasterFaces(){}attachHeadlight(){}
  setEnabled(v){this.enabled=!!v;this.renderer.shadowMap.enabled=this.enabled;this.light.castShadow=this.enabled;this.invalidate();}
  invalidate(){this.next=0;this.nextSelection=0;this.hasCenter=false;this.light.shadow.needsUpdate=true;}invalidateScenery(){this.nextSelection=0;}
  describe(){return 'Native WebGPU directional shadows (migration baseline)';}resetStats(){}stats(){return {mode:this.mode,enabled:this.enabled,filter:'PCF',sunMaps:this.enabled?1:0,casters:this.casters.size,receivers:this.receivers.size};}
  update(now,position,direction){if(!this.enabled)return;const light=this.light;if(!direction?.isVector3)return;
    const half=light.shadow.camera.right;
    // Keep the map fixed while the rider remains within its central region.
    // Recenter only on a stable light-space texel boundary.
    const recenter=!this.hasCenter||this.center.distanceToSquared(position)>(half*.2)**2;
    const rotate=!this.hasCenter||this.direction.distanceToSquared(direction)>(.25/light.shadow.mapSize.x)**2;
    if(recenter||rotate){
      if(rotate)this.direction.copy(direction).normalize();
      const anchor=recenter?position:this.center;
      const snapped=stabilizedShadowCenter(anchor,this.direction,half,light.shadow.mapSize.x);
      this.center.set(snapped.x,snapped.y,snapped.z);this.hasCenter=true;
      light.target.position.copy(this.center);light.position.copy(this.center).addScaledVector(this.direction,1000);light.target.updateMatrixWorld();
      light.shadow.needsUpdate=true;this.next=now;
    }
    if(now>=this.nextSelection){const t=this.getTargets?.()??{};for(const m of this.casters)m.castShadow=false;this.casters.clear();this.receivers.clear();for(const m of t.receivers??[]){if(m?.isMesh&&!m.userData.shadowOnly){m.receiveShadow=!m.userData.treeSprite;this.receivers.add(m);}}for(const m of t.casters??[]){if(m?.isMesh&&m.visible&&!m.userData.shadowOnly){m.castShadow=true;this.casters.add(m);}}for(const root of t.dynamicRoots??[])root?.traverseVisible?.(m=>{if(m.isMesh&&!m.userData.shadowOnly){m.castShadow=true;this.casters.add(m);}});this.nextSelection=now+1000;}
    if(now>=this.next){light.shadow.needsUpdate=true;this.next=now+1000/this.frequency;}}
  dispose(){this.setEnabled(false);this.scene.remove(this.light.target);}
}
export function gpuPMREM(renderer){return new G.PMREMGenerator(renderer);}


