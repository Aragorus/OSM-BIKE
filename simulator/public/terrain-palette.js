import * as T from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
const forest=new T.Color('#4f673a'),grass=new T.Color('#a19b66'),stone=new T.Color('#958f88'),dry=new T.Color('#ab9c69');
const smooth=T.MathUtils.smoothstep;
export function reliefColour(height,slope,island,out=new T.Color()){
  if(island)return out.copy(dry).lerp(stone,smooth(slope,.025,.36));
  return out.copy(forest).lerp(grass,smooth(height,1490,2090))
    .lerp(stone,Math.max(smooth(height,2400,3050),smooth(slope,.055,.43)));
}
const vec=c=>'vec3('+c.toArray().map(v=>v.toFixed(7)).join(',')+')';
export const reliefPaletteGLSL=`
vec3 reliefPalette(float h,float grade,bool island){
  vec3 forest=${vec(forest)}, grassland=${vec(grass)}, stone=${vec(stone)};
  vec3 base=mix(forest,grassland,smoothstep(1490.,2090.,h));
  base=mix(base,stone,max(smoothstep(2400.,3050.,h),smoothstep(.055,.43,grade)));
  if(island)base=mix(${vec(dry)},stone,smoothstep(.025,.36,grade));
  return base;
}
`;
// Details reveal with the same screen-space noise threshold as tree models.
export const CHUNK_DETAIL_SECONDS=10;
export class ChunkDetailFade{
  constructor(duration=CHUNK_DETAIL_SECONDS){this.duration=duration;this.elapsed=0;this.uniform={value:duration<=0?1:0};}
  update(dt){
    if(this.uniform.value===1)return;
    this.elapsed=Math.min(this.duration,this.elapsed+Math.max(0,dt));
    const t=this.elapsed/this.duration;this.uniform.value=t*t*(3-2*t);
  }
}
