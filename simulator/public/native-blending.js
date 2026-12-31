import * as THREE from './vendor/three.module.js?v=0.1.0-alpha.3-outland';

// M2 stores M2BLEND values; WMO stores EGxBlend values. They diverge after Alpha.
// Reference: wow.export M2RendererGL.js and 3D/gl/GLContext.js.
const M2_TO_GX=[0,1,2,10,3,4,5,13];
export function nativeBlendMode(desc,type='m2'){
 return type==='wmo'?(desc.blend??0):(M2_TO_GX[desc.blend??0]??0);
}
export function configureNativeBlend(material,desc,{type='m2',vegetation=false,waterfall=false}={}){
 const mode=nativeBlendMode(desc,type);
 // M2 flag 0x4 explicitly requests two-sided rendering. Snow branch shells
 // authored as one-sided surfaces must not expose their overlapping backs.
 if(type==='m2')material.side=(desc.flags&4)?THREE.DoubleSide:THREE.FrontSide;
 material.userData.nativeBlendMode=mode;
 material.transparent=mode>=2;
 material.depthTest=true;
 material.depthWrite=mode<2;
 material.alphaTest=mode===1?.45:mode===2&&!waterfall?.02:0;
 material.blending=THREE.NormalBlending;
 material.premultipliedAlpha=false;
 delete material.userData.nativeBlendNeutral;
 // Only ordinary alpha foliage becomes a depth-writing cutout. Glow/darkening
 // cards in vegetation models must retain their authored blend operation.
 if(vegetation&&(mode===1||mode===2)){
  material.transparent=false;material.depthWrite=true;material.alphaTest=.4;
 }
 const factors={
  3:[THREE.SrcAlphaFactor,THREE.OneFactor,0],
  10:[THREE.OneFactor,THREE.OneFactor,0],
  4:[THREE.DstColorFactor,THREE.ZeroFactor,1],
  5:[THREE.DstColorFactor,THREE.SrcColorFactor,.5],
  6:[THREE.DstColorFactor,THREE.OneFactor,0],
  7:[THREE.OneMinusSrcAlphaFactor,THREE.OneFactor,0],
  8:[THREE.OneMinusSrcAlphaFactor,THREE.ZeroFactor,null],
  9:[THREE.SrcAlphaFactor,THREE.ZeroFactor,null],
  12:[THREE.OneFactor,THREE.OneMinusSrcColorFactor,0],
  13:[THREE.OneFactor,THREE.OneMinusSrcAlphaFactor,0]
 }[mode];
 if(factors){
  material.blending=THREE.CustomBlending;material.blendEquation=THREE.AddEquation;
  [material.blendSrc,material.blendDst]=factors;
  material.blendEquationAlpha=THREE.AddEquation;
  material.blendSrcAlpha=mode===13?THREE.OneFactor:THREE.ZeroFactor;
  material.blendDstAlpha=mode===13?THREE.OneMinusSrcAlphaFactor:THREE.OneFactor;
  if(factors[2]!==null)material.userData.nativeBlendNeutral=factors[2];
  if(mode===8||mode===9)material.depthWrite=true;
 }
 return material;
}
