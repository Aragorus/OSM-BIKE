import {loadRoadHeightMaps,GROUND_PBR_BYTES} from './parallax-lab-pbr.js?v=1';
export const PBR_PARAMETERS=Object.freeze({
  pbrNormalStrength:{id:'pbr-normal-strength',min:0,max:300,defaultValue:100,unit:'%'},
  pbrGrassStrength:{id:'pbr-grass-strength',min:0,max:400,defaultValue:100,unit:'%'},
  pbrRoughness:{id:'pbr-roughness',min:0,max:200,defaultValue:100,unit:'%'},
  pbrParallaxStrength:{id:'pbr-parallax-strength',min:0,max:200,defaultValue:0,unit:'%'},
  pbrRange:{id:'pbr-range',min:20,max:200,defaultValue:100,unit:' m'}
});
export const PBR_DEFAULTS=Object.freeze({pbrEnabled:true,...Object.fromEntries(Object.entries(PBR_PARAMETERS).map(([key,p])=>[key,p.defaultValue]))});
export function pbrSettings(settings={}){
  return {pbrEnabled:settings?.pbrEnabled!==false,...Object.fromEntries(Object.entries(PBR_PARAMETERS).map(([key,p])=>[key,Number.isFinite(settings?.[key])?Math.round(Math.max(p.min,Math.min(p.max,settings[key]))):p.defaultValue]))};
}
// All tiles and bridge decks using the same texture set share these uniform
// references. Strength changes remain live and do not recompile materials.
export function groundPbrUniforms(textures){
  return textures.pbrControls??={uPbrLiveEnabled:{value:1},uPbrNormalStrength:{value:1},uPbrGrassStrength:{value:1},uPbrRoughness:{value:1},uPbrRange:{value:100},uPbrParallaxStrength:{value:0}};
}
export function groundPbrTextureUniform(textures){
  return textures.pbrTextureUniform??={value:textures.pbr};
}
export function registerGroundPbrMaterial(textures,material){
  if(!textures.pbr)return;
  const materials=textures.pbrMaterials??=new Set();materials.add(material);
  material.addEventListener('dispose',()=>materials.delete(material));
}
// The legacy road-only fallback loads its two dedicated slices lazily. The
// full packed mode uses the original normal/roughness array instead.
export function roadHeightUniform(textures){
  return textures.roadHeightUniform??={value:textures.roadHeight??null};
}
export function disposeGroundParallax(textures){
  textures.parallaxController?.abort();textures.parallaxController=null;textures.parallaxJob=null;
  textures.roadHeight?.dispose();textures.roadHeight=null;
  roadHeightUniform(textures).value=null;
}
function selectParallax(textures,wanted){
  if(!wanted||textures.disposed||textures.pbr?.image?.data?.length!==GROUND_PBR_BYTES){
    disposeGroundParallax(textures);return Promise.resolve(false);
  }
  // Full terrain pack already carries heights in its original 33 layers.
  // Strength is just a live uniform. No allocation, recompile or new pass.
  if(textures.pbr?.userData?.packedHeight)return Promise.resolve(true);
  if(textures.roadHeight)return Promise.resolve(true);
  if(textures.parallaxJob)return textures.parallaxJob;
  const controller=new AbortController();textures.parallaxController=controller;
  const job=loadRoadHeightMaps(controller.signal).then(height=>{
    if(controller.signal.aborted||textures.disposed||textures.parallaxController!==controller){height.dispose();return false;}
    textures.roadHeight=height;roadHeightUniform(textures).value=height;return true;
  }).catch(error=>{
    if(!controller.signal.aborted)console.warn('Road parallax unavailable; original ground renderer retained',error);
    return false;
  }).finally(()=>{if(textures.parallaxController===controller){textures.parallaxController=null;textures.parallaxJob=null;}});
  textures.parallaxJob=job;
  return job;
}
export function setGroundPbrSettings(textures,settings){
  if(!textures)return Promise.resolve(false);
  const p=pbrSettings(settings),u=groundPbrUniforms(textures);
  u.uPbrLiveEnabled.value=Number(p.pbrEnabled);
  u.uPbrNormalStrength.value=p.pbrNormalStrength/100;
  u.uPbrGrassStrength.value=p.pbrGrassStrength/100;
  u.uPbrRoughness.value=p.pbrRoughness/100;
  u.uPbrRange.value=p.pbrRange;
  u.uPbrParallaxStrength.value=p.pbrParallaxStrength/100;
  return selectParallax(textures,p.pbrEnabled&&p.pbrParallaxStrength>0);
}
