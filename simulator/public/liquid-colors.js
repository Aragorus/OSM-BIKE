import {LIQUID_TYPES} from './liquid-types.js?v=0.1.0-alpha.3-outland';
const linear=v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4;
const unpack=c=>[linear((c>>>16&255)/255),linear((c>>>8&255)/255),linear((c&255)/255)];
// Adapt native PBR color parameters to this renderer's two depth tints. This
// approximates the native scattering shader; Color_0 remains transmission data.
const colors=new Map(Object.entries(LIQUID_TYPES).filter(([,v])=>v.colors).map(([id,v])=>[Number(id),{near:unpack(v.colors[1]),far:unpack(v.colors[2])}]));
// Older bright Fel entries share the magma sound bank. Use the authored Fel
// water palette from the newer lake and puddle entries for their appearance.
export const isFelWater=type=>/\bfel\b/i.test(LIQUID_TYPES[type]?.name||'');
export function liquidSurfaceColors(type){
  return colors.get(type)||(isFelWater(type)?colors.get(/puddle/i.test(LIQUID_TYPES[type].name)?1345:1341):null);
}
export const defaultLiquidColors=kind=>liquidSurfaceColors({ocean:1250,lake:1240,river:1288}[kind]);
export const hasWaterColor=value=>Array.isArray(value)&&value.length===3&&value.every(Number.isFinite)&&value.some(c=>c>0);
