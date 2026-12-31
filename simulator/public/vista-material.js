import * as T from './vendor/three.module.js?v=0.1.0-alpha.3-outland';

import {satelliteBlendGLSL} from './vista-uniforms.js?v=imageryblend1';
export {vistaUniforms} from './vista-uniforms.js?v=imageryblend1';

import {rangeFadeGLSL} from './render-range-fade.js';
import {imageryHarmonyGLSL} from './imagery-harmonize.js';
function vistaShader(distant){return imageryHarmonyGLSL+satelliteBlendGLSL+rangeFadeGLSL+`
uniform sampler2D uLocalMap;
uniform vec4 uLocalRect;
uniform float uLocalAmount;
uniform bool uLocalNAIP;
uniform sampler2D uVistaMap;
uniform vec4 uVistaRect;
uniform float uVistaAmount;
${distant?`uniform sampler2D uDistantMap;
uniform sampler2D uDistantMask;
uniform vec4 uDistantRect;
uniform vec2 uDistantTiles;
uniform float uDistantRange;
uniform float uDistantStart;
uniform float uDistantClock;
// Each tile fades on its own arrival time rather than waiting for its neighbours.
float distantTileFade(vec2 tile){
  if(any(lessThan(tile,vec2(0.)))||any(greaterThanEqual(tile,uDistantTiles)))return 0.;
  vec4 arrival=texture2D(uDistantMask,(tile+.5)/uDistantTiles);
  return arrival.a*smoothstep(0.,4.,uDistantClock-uDistantStart-arrival.r*102.);
}
`:``}
vec3 vistaColour(vec3 localColor,vec2 xz,float meters,float slope){
  float edge=renderRangeBlend(meters);
  if(edge<=0.0)return localColor;
  // Share the regional and coarse imagery across both terrain meshes.
  // Leave the procedural palette intact where either provider has gaps.
  vec3 base=localColor;
  vec2 uv=(uVistaRect.xy-xz)*uVistaRect.zw;
  vec2 border=min(uv,1.0-uv);
  float mask=smoothstep(0.0,0.025,min(border.x,border.y));
  // Retain city-block contrast at grazing angles without extra samples.
  vec4 photo=texture2D(uVistaMap,uv,-0.65);
  // Only extent/arrival/mesh transition fades remain, never a slope-based cap.
  float amount=mask*photo.a*uVistaAmount*uLowPhotoBlend*edge;
  base=mix(base,photo.rgb,amount);
  ${distant?`if(uDistantRange>0. && meters>max(1900.,uRenderMetres+700.) && meters<uDistantRange){
    vec2 highUV=(uDistantRect.xy-xz)*uDistantRect.zw;
    vec2 p=highUV*uDistantTiles,tile=floor(p),f=fract(p);
    float fresh=distantTileFade(tile),fade=fresh;
    // Feather only an unavailable or still-fading neighbour. Once both
    // tiles are loaded there is no visible rectangular seam.
    if(f.x<.065)fade=min(fade,mix(min(fresh,distantTileFade(tile-vec2(1.,0.))),fresh,smoothstep(0.,.065,f.x)));
    if(f.x>.935)fade=min(fade,mix(min(fresh,distantTileFade(tile+vec2(1.,0.))),fresh,smoothstep(0.,.065,1.-f.x)));
    if(f.y<.065)fade=min(fade,mix(min(fresh,distantTileFade(tile-vec2(0.,1.))),fresh,smoothstep(0.,.065,f.y)));
    if(f.y>.935)fade=min(fade,mix(min(fresh,distantTileFade(tile+vec2(0.,1.))),fresh,smoothstep(0.,.065,1.-f.y)));
    if(fade>.001){
      vec4 sharper=texture2D(uDistantMap,highUV,-.45);
      float strength=smoothstep(max(1900.,uRenderMetres+700.),max(3600.,uRenderMetres+1400.),meters)*(1.-smoothstep(uDistantRange*.82,uDistantRange,meters));
      // Distant detail comes from the same worldwide source as the coarse
      // backdrop, not the disabled regional aerial-photo layer.
      base=mix(base,sharper.rgb,fade*sharper.a*strength*uLowPhotoBlend);
    }
  }
  `:``}
  if(uLocalAmount>0.0 && meters<8500.){
    vec2 localUV=(uLocalRect.xy-xz)*uLocalRect.zw;
    vec2 rim=min(localUV,1.-localUV);
    vec4 detail=texture2D(uLocalMap,localUV,.65);
    float valid=detail.a*uLocalAmount*smoothstep(0.,.062,min(rim.x,rim.y));
    float strength=edge*(1.-smoothstep(5300.,8500.,meters));
    float blend=valid*strength*uHighPhotoBlend;
    if(uLocalNAIP){
      // The target is a full calibrated orthophoto colour, not merely a
      // contrast delta added to a partly procedural base. Keep seam protection.
      float reference=mask*photo.a*uVistaAmount;
      float metresPerPixel=1./max(.000001,uLocalRect.z*float(textureSize(uLocalMap,0).x));
      float lod=clamp(log2(80./metresPerPixel),1.5,4.);
      vec4 low=textureLod(uLocalMap,localUV,lod);
      vec3 harmonized=clamp(photo.rgb+naipContrast(detail.rgb,low.rgb,photo.rgb)*smoothstep(.80,.98,low.a),0.,1.);
      base=mix(base,mix(detail.rgb,harmonized,reference),blend);
    }else base=mix(base,detail.rgb,blend);
  }
  return base;
}
`;}
// The detailed terrain has a tight sampler budget (four sun shadow maps
// plus the headlight). Only the relief mesh samples the distant photo atlas.
export const vistaGLSL=vistaShader(true),rideVistaGLSL=vistaShader(false);

// These meshes are in a per-tile batch. A single uniform serves the colour
// and depth passes, including the temporary cloned materials used on load.
export function buildingFade(material,eye){
  if(material.isNodeMaterial)return material;
  const before=material.onBeforeCompile,key=material.customProgramCacheKey();
  material.onBeforeCompile=function(shader,renderer){
    before.call(this,shader,renderer);
    shader.uniforms.uHouseEye=eye;
    shader.vertexShader='uniform vec3 uHouseEye; varying vec2 vHouseDelta;\n'+shader.vertexShader.replace('#include <project_vertex>',`
      #include <project_vertex>
      vHouseDelta=(modelMatrix*vec4(transformed,1.)).xz-uHouseEye.xy;
    `);
    shader.fragmentShader='uniform vec3 uHouseEye; varying vec2 vHouseDelta;\n'+shader.fragmentShader.replace('#include <alphatest_fragment>',`
      #include <alphatest_fragment>
      float houseRange=length(vHouseDelta);
      float vHouseFade=1.0-smoothstep(.67*uHouseEye.z,uHouseEye.z,houseRange);
      if(vHouseFade<1.){
        float houseNoise=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
        if(vHouseFade<=houseNoise)discard;
      }`);
  };
  material.customProgramCacheKey=()=>key+':house-range-circle-v2';
  return material;
}
export function attachHouseFade(mesh,eye){
  buildingFade(mesh.material,eye);
  mesh.customDepthMaterial=buildingFade(new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking}),eye);
  mesh.material.addEventListener('dispose',()=>mesh.customDepthMaterial?.dispose());
}
