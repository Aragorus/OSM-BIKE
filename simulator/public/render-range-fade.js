import * as T from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {METRES_PER_WORLD_UNIT as M} from './units.js';

// The outer ring of the rider-centred streaming disc fades into the relief.
// All distances in this interface are metres, including the absolute centre.
export const RANGE_FADE_START=.70;
export function rangeFade(distance,range){
  const t=Math.max(0,Math.min(1,(distance/range-RANGE_FADE_START)/(1-RANGE_FADE_START)));
  return t*t*(3-2*t);
}
const ranges=new WeakMap();
export function renderRangeUniforms(textures){
  if(!ranges.has(textures))ranges.set(textures,{
    uRenderMetres:(textures.renderMetres??={value:1950}),
    uRangeCentre:{value:new T.Vector2()},uRangeOrigin:{value:new T.Vector2()}
  });
  return ranges.get(textures);
}
export function setRenderRangeCentre(textures,rider,origin){
  const u=renderRangeUniforms(textures);
  u.uRangeOrigin.value.set(origin.x*M,origin.z*M);
  u.uRangeCentre.value.set((rider.x+origin.x)*M,(rider.z+origin.z)*M);
}
// CPU-side conservative rejection of whole scenery draw calls. A bounding
// sphere overlapping the circle must remain drawable; the pixel mask will
// fade its visible portion. Use the same rider and metre units as the shader.
export function rangeSphereOutside(sphere,uniforms,padding=2){
  if(!uniforms?.uRangeCentre||!uniforms.uRangeOrigin||!uniforms.uRenderMetres)return false;
  const centre=uniforms.uRangeCentre.value,origin=uniforms.uRangeOrigin.value;
  const dx=sphere.center.x*M+origin.x-centre.x,dz=sphere.center.z*M+origin.y-centre.y;
  return Math.hypot(dx,dz)-sphere.radius*M>uniforms.uRenderMetres.value+padding;
}
export const rangeFadeGLSL=`
  uniform float uRenderMetres;
  uniform vec2 uRangeCentre,uRangeOrigin;
  float renderRangeDistance(vec2 absoluteXZ){return length(absoluteXZ-uRangeCentre);}
  float renderRangeBlend(float metres){return smoothstep(${RANGE_FADE_START.toFixed(2)}*uRenderMetres,uRenderMetres,metres);}
`;

// Keep opaque draw order/depth writes and the existing 3D/impostor shaders.
// The independent screen-door mask gradually removes scenery at the disc edge.
const bound=new WeakSet();
export function bindRenderRangeFade(material,uniforms){
  if(bound.has(material)||material.isShaderMaterial)return;
  bound.add(material);
  const before=material.onBeforeCompile,key=material.customProgramCacheKey();
  material.onBeforeCompile=function(shader,renderer){
    before.call(this,shader,renderer);
    Object.assign(shader.uniforms,uniforms);
    if(shader.vertexShader.includes('vRenderRangePoint')||!shader.vertexShader.includes('#include <project_vertex>')||!shader.fragmentShader.includes('#include <alphatest_fragment>'))return;
    shader.vertexShader='varying vec2 vRenderRangePoint;\n'+shader.vertexShader.replace('#include <project_vertex>',`
      #include <project_vertex>
      vec4 rangePosition=vec4(transformed,1.);
      #ifdef USE_BATCHING
      rangePosition=batchingMatrix*rangePosition;
      #endif
      #ifdef USE_INSTANCING
      rangePosition=instanceMatrix*rangePosition;
      #endif
      vRenderRangePoint=(modelMatrix*rangePosition).xz*${M};
    `);
    shader.fragmentShader=rangeFadeGLSL+'varying vec2 vRenderRangePoint;\n'+shader.fragmentShader.replace('#include <alphatest_fragment>',`
      #include <alphatest_fragment>
      float outerFade=renderRangeBlend(renderRangeDistance(vRenderRangePoint+uRangeOrigin));
      if(outerFade>=1.)discard;
      if(outerFade>0.){
        float rangeNoise=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.00583715,.06711056))));
        if(rangeNoise<outerFade)discard;
      }
    `);
  };
  material.customProgramCacheKey=()=>key+':render-range-fade-v1';
  material.needsUpdate=true;
}
