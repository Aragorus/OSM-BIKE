// Fade visible terrain coverage rather than painting an opaque fog silhouette.
// Collision and picking keep the whole mesh while the visible batches fade.
import {LOAD_FADE_SECONDS} from './asset-fade.js?v=0.1.0-alpha.3-outland';
export class TerrainFade{
  constructor(base,duration=LOAD_FADE_SECONDS){
    this.duration=duration;this.elapsed=0;this.uniform={value:0};
    this.useFallback(base);
  }
  useFallback(base){
    if(!this.fallback){this.fallback=base.clone();this.fallback.onBeforeCompile=base.onBeforeCompile;
      const key=base.customProgramCacheKey();this.fallback.customProgramCacheKey=()=>key;this.attach(this.fallback);}
    return this.fallback;
  }
  attach(material){material.userData.terrainVisibility=this.uniform;}
  useSurface(material){this.attach(material);this.fallback?.dispose();this.fallback=null;}
  update(dt){
    if(this.uniform.value===1)return;
    this.elapsed=Math.min(this.duration,this.elapsed+Math.max(0,dt));
    const t=this.elapsed/this.duration;this.uniform.value=t*t*(3-2*t);
  }
  dispose(){this.fallback?.dispose();this.fallback=null;}
}
