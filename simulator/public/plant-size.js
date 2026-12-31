import {woodyMetadata} from './proctree-species-metadata.js';

// All distances are real metres. Prebaked cards have names but not full
// recipes; recover native dimensions and keep late-baked aspect ratios safe.
const floralFamilies=new Set(['flower','desertflower','oasisflower','gardenflower','flowerbush','ornamental','berry']);
const groundcover=/rock rose|rockrose|sowbread|wood anemone|crown anemone|autumn daffodil|creeping thyme|creeping phlox|snowdrop|crocus/i;
const upright=/foxglove|hollyhock|delphinium|lupin|larkspur|gladiol|snapdragon|mullein/i;
const large=/sunflower|heliconia|bird of paradise|hibiscus|hydrangea|rhododendron|bougainvillea|tree peony|oleander/i;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export function flowerSizeLimits(asset,family){
 const name=asset?.spec?.name??asset?.name??'';
 const meta=woodyMetadata[name];
 if(asset?.solid)return null;
 if(!floralFamilies.has(family)&&!['flower','ornamental'].includes(asset?.spec?.kind)&&!groundcover.test(name))return null;
 const native=Number(asset?.spec?.height??meta?.height);
 const actual=Number.isFinite(native)&&native>0;
 if(family==='berry')return {height:actual?Math.min(.85,native*1.08):.5,width:1.0,native:actual?native:null};
 if(groundcover.test(name))return {height:actual?Math.min(.38,native*1.08):.28,width:.50,native:actual?native:null};
 if(large.test(name))return {height:actual?Math.min(3,native*1.08):1.2,width:1.15,native:actual?native:null};
 if(upright.test(name))return {height:actual?Math.min(2.2,native*1.08):1.2,width:.48,native:actual?native:null};
 return {height:actual?Math.min(1.15,native*1.08):family==='flowerbush'?.48:.40,width:actual?.62:.40,native:actual?native:null};
}
export function boundedPlantHeight(asset,family,requested,{natural=false}={}){
 const max=flowerSizeLimits(asset,family);
 return max?clamp(requested,.04,natural?Math.min(max.height,family==='flowerbush'?.7:.65):max.height):requested;
}
export function plantWidth(asset,family,height,aspect=asset?.aspect??1){
 const max=flowerSizeLimits(asset,family);
 return Math.min(max?.width??Infinity,clamp(height*aspect,.08,height*3.1));
}
// These small species sometimes take the woody rendering path instead of
// the flora-card path; use the same physical bounds for either geometry.
export function compactWoodySize(name,nativeHeight){
 if(/brittlebush/i.test(name??''))return {height:.85,width:1.3};
 if(!groundcover.test(name??''))return null;
 return {height:Number.isFinite(nativeHeight)&&nativeHeight>0?Math.min(.38,nativeHeight*1.08):.28,width:.50};
}
