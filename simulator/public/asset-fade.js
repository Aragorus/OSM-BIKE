import * as THREE from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {originalMaterialHooks} from './directional-fog.js?v=0.1.0-alpha.3-outland';
export const LOAD_FADE_SECONDS=1.5;
export const assetFadeClock={value:0};
export function fadeProgress(seconds){const t=Math.max(0,Math.min(1,seconds/LOAD_FADE_SECONDS));return t*t*(3-2*t);}
const hooks=new WeakMap();
export function fadeMaterial(material,{instanced=false,visibility={value:1}}={}){
  const base=hooks.get(material)||originalMaterialHooks(material);hooks.set(material,base);
  // Keep the native node-graph key, not the shared GLSL program key.
  // Native load/discard fades are implemented separately by GPU materials.
  if(material.isNodeMaterial)return material;
  const materialStart={value:-1e6};material.userData.assetMaterialStart=materialStart;
  material.onBeforeCompile=function(shader,renderer){
    shader.uniforms??={};shader.vertexShader??='';
    base.compile.call(this,shader,renderer);
    shader.uniforms.uAssetMaterialStart=materialStart;shader.uniforms.uAssetFadeClock=assetFadeClock;shader.uniforms.uAssetVisibility=visibility;
    shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying float vAssetVisibility;\n'+(instanced?'attribute float assetFadeStart;uniform float uAssetFadeClock;uniform float uAssetMaterialStart;':'uniform float uAssetVisibility;'));
    shader.vertexShader=shader.vertexShader.replace('void main() {','void main() {\n'+(instanced?`float loadT=clamp((uAssetFadeClock-max(assetFadeStart,uAssetMaterialStart))/${LOAD_FADE_SECONDS.toFixed(1)},0.0,1.0);vAssetVisibility=loadT*loadT*(3.0-2.0*loadT);`:'vAssetVisibility=uAssetVisibility;'));
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying float vAssetVisibility;');
    shader.fragmentShader=shader.fragmentShader.replace('#include <alphatest_fragment>',`#include <alphatest_fragment>
      if(vAssetVisibility<1.0){
        float loadNoise=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(0.06711056,0.00583715))));
        if(vAssetVisibility<=loadNoise)discard;
      }`);
  };
  material.customProgramCacheKey=()=>base.key+':asset-load-fade-v1:'+(instanced?'instances':'model');material.needsUpdate=true;return material;
}
export function assetMaterialHooks(source){return hooks.get(source)||originalMaterialHooks(source);}
function cloneMaterial(source){const material=source.clone();if(source.isNodeMaterial)return material;const base=assetMaterialHooks(source);material.onBeforeCompile=base.compile;material.customProgramCacheKey=()=>base.key;return material;}
export class InstanceLoadFade{
  constructor(){this.starts=new Map();this.attribute=null;this.until=0;}
  sync(meshes,placements,capacity,now=assetFadeClock.value){
    const next=new Map();
    if(!this.attribute||this.attribute.count!==capacity){if(this.attribute)for(const g of new Set(meshes.map(m=>m.geometry)))g.dispose();this.attribute=new THREE.InstancedBufferAttribute(new Float32Array(capacity),1);}
    const values=this.attribute.array;values.fill(-1e6);let until=0;
    for(let i=0;i<placements.length;i++){const id=placements[i].type+'/'+placements[i].id,start=this.starts.get(id)??now;next.set(id,start);values[i]=start;until=Math.max(until,start+LOAD_FADE_SECONDS);}
    this.starts=next;this.until=until;this.attribute.needsUpdate=true;
    for(const mesh of meshes){mesh.geometry.setAttribute('assetFadeStart',this.attribute);mesh.userData.assetFadeUntil=until;}
  }
}
export class GroupLoadFade{
  constructor(root){this.root=root;this.bindings=new Map();this.materials=new Set();this.depths=new Set();this.active=[];this.attach();}
  attach(){
    const visibility={value:0},batch={visibility,elapsed:0},cache=new Map();let changed=false;
    this.root.traverse(mesh=>{
      if(!mesh.isMesh||mesh.isInstancedMesh||mesh.geometry?.isInstancedBufferGeometry||[mesh.material].flat().every(m=>m.isShaderMaterial))return;const current=mesh.material,previous=this.bindings.get(mesh);
      if(previous&&current===previous.applied)return;
      const meshVisibility=previous?.visibility||visibility;let shared=cache.get(meshVisibility);if(!shared)cache.set(meshVisibility,shared=new Map());
      const bind=source=>{if(source.isShaderMaterial)return source;if(shared.has(source))return shared.get(source);const material=fadeMaterial(cloneMaterial(source),{visibility:meshVisibility});shared.set(source,material);this.materials.add(material);return material;};
      const applied=Array.isArray(current)?current.map(bind):bind(current);
      const oldDepth=previous?previous.originalDepth:mesh.customDepthMaterial;
      const depth=fadeMaterial(oldDepth?cloneMaterial(oldDepth):new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking}),{visibility:meshVisibility});
      this.depths.add(depth);mesh.material=applied;mesh.customDepthMaterial=depth;
      this.bindings.set(mesh,{original:current,applied,originalDepth:oldDepth,depth,visibility:meshVisibility});if(!previous)changed=true;
    });
    if(changed)this.active.push(batch);
    const used=new Set(),depths=new Set();for(const b of this.bindings.values()){for(const m of [b.applied].flat())used.add(m);depths.add(b.depth);}
    for(const material of this.materials)if(!used.has(material)){material.dispose();this.materials.delete(material);}
    for(const material of this.depths)if(!depths.has(material)){material.dispose();this.depths.delete(material);}
  }
  detach(mesh){
    const b=this.bindings.get(mesh);if(!b)return;
    if(mesh.material===b.applied)mesh.material=b.original;
    if(mesh.customDepthMaterial===b.depth)mesh.customDepthMaterial=b.originalDepth;
    this.bindings.delete(mesh);
    // Fade materials may be shared by other meshes in the same group.
    // The next attach or dispose releases any now-unused copies.
  }
  update(dt){for(const batch of this.active){batch.elapsed+=Math.max(0,dt);batch.visibility.value=fadeProgress(batch.elapsed);}this.active=this.active.filter(b=>b.visibility.value<1);}
  dispose(){
    for(const [mesh,b]of this.bindings){if(mesh.material===b.applied)mesh.material=b.original;if(mesh.customDepthMaterial===b.depth)mesh.customDepthMaterial=b.originalDepth;}
    for(const m of [...this.materials,...this.depths])m.dispose();this.materials.clear();this.depths.clear();this.bindings.clear();this.active=[];
  }
}

// Cover newly added procedural world props as well as explicitly streamed models.
// Instanced scenery, terrain, water, sky and actors manage their own fades.
export class SceneLoadFades{
  constructor(scene){
    this.scene=scene;this.controllers=new Map();this.active=new Set();
    this.add=event=>{
      const root=event.child;if(root.userData.loadFadeManaged||root.isInstancedMesh)return;
      let eligible=false;root.traverse(mesh=>{if(!mesh.isMesh||mesh.isInstancedMesh)return;
        for(const m of [mesh.material].flat())if(m&&!m.isShaderMaterial&&m.visible!==false&&!m.userData.terrainVisibility&&!hooks.has(m))eligible=true;});
      if(!eligible)return;const fade=new GroupLoadFade(root);this.controllers.set(root,fade);this.active.add(fade);
    };
    this.remove=event=>{const fade=this.controllers.get(event.child);if(!fade)return;fade.dispose();this.active.delete(fade);this.controllers.delete(event.child);};
    scene.addEventListener('childadded',this.add);scene.addEventListener('childremoved',this.remove);
  }
  update(dt){for(const fade of this.active){fade.update(dt);if(!fade.active.length)this.active.delete(fade);}}
  dispose(){this.scene.removeEventListener('childadded',this.add);this.scene.removeEventListener('childremoved',this.remove);for(const fade of this.controllers.values())fade.dispose();this.controllers.clear();this.active.clear();}
}

// Deferred city textures blend their color onto the existing solid surface.
export function textureFadeMaterial(material){
 if(material.isNodeMaterial)return material;
 const base=originalMaterialHooks(material),start={value:-1e6};material.userData.assetTextureStart=start;
 material.onBeforeCompile=function(shader,renderer){base.compile.call(this,shader,renderer);shader.uniforms.uAssetTextureClock=assetFadeClock;shader.uniforms.uAssetTextureStart=start;
  shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nuniform float uAssetTextureClock;uniform float uAssetTextureStart;').replace('#include <map_fragment>',`vec3 unloadedAlbedo=diffuseColor.rgb;
   #include <map_fragment>
   float textureT=clamp((uAssetTextureClock-uAssetTextureStart)/1.5,0.0,1.0);textureT=textureT*textureT*(3.0-2.0*textureT);
   diffuseColor.rgb=mix(unloadedAlbedo,diffuseColor.rgb,textureT);`);
 };
 material.customProgramCacheKey=()=>base.key+':texture-load-fade-v1';return material;
}
