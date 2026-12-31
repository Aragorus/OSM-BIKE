export const PBR_PARAMETERS=Object.freeze({
  pbrNormalStrength:{id:'pbr-normal-strength',min:0,max:300,defaultValue:100,unit:'%'},
  pbrGrassStrength:{id:'pbr-grass-strength',min:0,max:400,defaultValue:100,unit:'%'},
  pbrRoughness:{id:'pbr-roughness',min:0,max:200,defaultValue:100,unit:'%'},
  pbrRange:{id:'pbr-range',min:20,max:200,defaultValue:100,unit:' m'}
});
export const PBR_DEFAULTS=Object.freeze({pbrEnabled:true,...Object.fromEntries(Object.entries(PBR_PARAMETERS).map(([key,p])=>[key,p.defaultValue]))});
export function pbrSettings(settings={}){
  return {pbrEnabled:settings?.pbrEnabled!==false,...Object.fromEntries(Object.entries(PBR_PARAMETERS).map(([key,p])=>[key,Number.isFinite(settings?.[key])?Math.round(Math.max(p.min,Math.min(p.max,settings[key]))):p.defaultValue]))};
}
// All tiles and bridge decks using the same texture set share these uniform
// references. Strength changes remain live and do not recompile materials.
export function groundPbrUniforms(textures){
  return textures.pbrControls??={uPbrLiveEnabled:{value:1},uPbrNormalStrength:{value:1},uPbrGrassStrength:{value:1},uPbrRoughness:{value:1},uPbrRange:{value:100}};
}
export function groundPbrTextureUniform(textures){
  return textures.pbrTextureUniform??={value:textures.pbr};
}
export function registerGroundPbrMaterial(textures,material){
  if(!textures.pbr)return;
  const materials=textures.pbrMaterials??=new Set();materials.add(material);
  material.addEventListener('dispose',()=>materials.delete(material));
}
export function setGroundPbrSettings(textures,settings){
  if(!textures)return false;
  const p=pbrSettings(settings),u=groundPbrUniforms(textures);
  u.uPbrLiveEnabled.value=Number(p.pbrEnabled);
  u.uPbrNormalStrength.value=p.pbrNormalStrength/100;
  u.uPbrGrassStrength.value=p.pbrGrassStrength/100;
  u.uPbrRoughness.value=p.pbrRoughness/100;
  u.uPbrRange.value=p.pbrRange;
  return true;
}
