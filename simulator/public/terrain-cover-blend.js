// Visual-only ecology information packed under the existing class/metadata
// texture. No additional sampler, and no change to physical class bytes.
import {Cover as C} from './earth-cover.js?v=naturalblend1';
export const ECOLOGY_SIDE=66,FINE_COVER_SIDE=258,ECOLOGY_LEVELS=7;
export const naturalEcologyKind=k=>k===C.wood||k===C.scrub||k===C.meadow||k===C.grass||k===C.heath||k===C.soil;
export function visualCoverByte(grid,i,code){
  const level=naturalEcologyKind(code)?(grid.ecologyBlend?.[i]??0):0;
  return code+32*level;
}
export function packEcologyMaterials(grid,base,size,stride){
  const coarse=grid.ecologyCoarse;
  if(size!==FINE_COVER_SIDE||!coarse||!grid.ecologyBlend)return {pixels:base,height:size};
  const height=size+Math.ceil(coarse.length/size),pixels=new Uint8Array(size*height*stride);
  pixels.set(base);
  for(let i=0;i<size*size;i++)pixels[i*stride]=visualCoverByte(grid,i,base[i*stride]);
  for(let i=0;i<coarse.length;i++)pixels[(size*size+i)*stride]=coarse[i];
  return {pixels,height};
}
