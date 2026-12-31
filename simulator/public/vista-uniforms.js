import {renderRangeUniforms} from './render-range-fade.js';
import * as T from './vendor/three.module.js?v=0.1.0-alpha.3-outland';

// Tiles and rolling relief share one texture. Moving the DEM window doesn't
// move the photo or reset its fade while the next atlas is being assembled.
const views=new WeakMap();
export function vistaUniforms(textures){
  if(!views.has(textures))views.set(textures,{
    ...renderRangeUniforms(textures),
    uLowPhotoBlend:{value:1},uHighPhotoBlend:{value:1},
    uLocalMap:{value:null},uLocalRect:{value:new T.Vector4()},uLocalAmount:{value:0},uLocalNAIP:{value:false},
    uVistaMap:{value:null},uVistaRect:{value:new T.Vector4()},uVistaAmount:{value:0},
    uDistantMap:{value:null},uDistantMask:{value:null},uDistantRect:{value:new T.Vector4()},
    uDistantTiles:{value:new T.Vector2(1,1)},uDistantRange:{value:0},uDistantStart:{value:0},uDistantClock:{value:0}
  });
  return views.get(textures);
}


// Live scalar controls shared by every tile, bridge, and horizon material.
export function setSatelliteBlend(textures,low=100,high=100){
  const u=vistaUniforms(textures);
  const fraction=n=>Number.isFinite(n)?Math.min(100,Math.max(0,n))/100:1;
  u.uLowPhotoBlend.value=fraction(low);
  u.uHighPhotoBlend.value=fraction(high);
}
export const satelliteBlendGLSL=`
uniform float uLowPhotoBlend,uHighPhotoBlend;
float satelliteSampleValid(vec4 samplePhoto){return smoothstep(0.,1./255.,samplePhoto.a);}
// Standard sRGB transfer; tile DataTextures contain display RGB, while the
// rolling horizon CanvasTextures already sample in linear light.
vec3 satelliteTileLinear(vec3 rgb){
  rgb=clamp(rgb,0.,1.);
  return mix(rgb/12.92,pow((rgb+.055)/1.055,vec3(2.4)),step(vec3(.04045),rgb));
}
// Keep coarse colour underneath fine imagery without another sampler.
vec4 blendedTilePhoto(sampler2D source,vec2 uv,vec4 fine,float side,out float strength){
  strength=uLowPhotoBlend;
  if(side<=100.)return fine;
  float high=uHighPhotoBlend,low=uLowPhotoBlend*(1.-high);
  strength=low+high;
  if(low<.0001)return fine;
  vec4 coarse=textureLod(source,uv,log2(max(1.,side/66.)));
  return mix(coarse,fine,high/max(.0001,strength));
}
`;
