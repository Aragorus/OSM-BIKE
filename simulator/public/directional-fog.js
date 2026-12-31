import {bindRenderRangeFade} from './render-range-fade.js';
import {twilightShader} from './sky-twilight.js?v=0.1.0-alpha.3-outland';
import {HeightFog,heightFogShader} from './height-fog.js?v=0.1.0-alpha.3-outland';
import {HORIZON_HAZE_GLSL} from './horizon-haze.js?v=0.1.0-alpha.3-outland';
const originals=new WeakMap();
export function originalMaterialHooks(material){return originals.get(material)||{compile:material.onBeforeCompile,key:material.customProgramCacheKey()};}

// The stock fog blend runs after output color conversion. Shade the same linear
// fog color as the sky, then convert it for the active screen/HDR render target.
export class DirectionalFog{
  constructor(renderer,camera,scene,skyUniforms){
    this.renderer=renderer;this.camera=camera;this.materials=new WeakSet();
    this.heightFog=new HeightFog();
    this.uniforms={uStreamFogFar:{value:camera.far},...this.heightFog.uniforms,uTwilightStrength:skyUniforms.uTwilightStrength,uTwilightDirection:skyUniforms.uTwilightDirection,uHazeHorizon:skyUniforms.uHazeHorizon,uHazeBands:skyUniforms.uHazeBands};
    this.original=renderer.renderBufferDirect;
    const owner=this;renderer.renderBufferDirect=function(view,world,geometry,material,object,group){
      if(view===camera){
        for(let parent=object;parent;parent=parent.parent){
          if(parent.userData.renderRangeFade){bindRenderRangeFade(material,parent.userData.renderRangeFade);break;}
        }
      }
      if(view===camera&&material.fog){owner.uniforms.uStreamFogFar.value=scene.fog.streamFar??camera.far;owner.bind(material);}
      return owner.original.call(this,view,world,geometry,material,object,group);
    };
  }
  bind(material){
    if(this.materials.has(material))return;this.materials.add(material);
    const compile=material.onBeforeCompile,key=material.customProgramCacheKey(),uniforms=this.uniforms,visibility=material.userData.terrainVisibility,neutral=material.userData.nativeBlendNeutral;
    originals.set(material,{compile,key});
    material.onBeforeCompile=function(shader,renderer){
      compile.call(this,shader,renderer);
      if(!shader.fragmentShader.includes('#include <fog_fragment>'))return;
      Object.assign(shader.uniforms,uniforms);
      if(visibility)shader.uniforms.uTerrainVisibility=visibility;
      shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vDirectionalFog;').replace(
        '#include <fog_vertex>','#include <fog_vertex>\nvDirectionalFog=(vec4(mvPosition.xyz,0.0)*viewMatrix).xyz;');
      shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 vDirectionalFog;\nuniform float uStreamFogFar;\n'+(visibility?'uniform float uTerrainVisibility;\n':'')+twilightShader+HORIZON_HAZE_GLSL+heightFogShader).replace(
        '#include <fog_fragment>',`
          #ifdef USE_FOG
            ${visibility?`float terrainNoise=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(0.06711056,0.00583715))));
            if(uTerrainVisibility<=terrainNoise)discard;`:''}
            float streamFog=0.0;
            #ifdef FOG_EXP2
              float fogFactor=1.0-exp(-fogDensity*fogDensity*vFogDepth*vFogDepth);
            #else
              float distanceToFog=fogNear<0.0?length(vDirectionalFog.xz):vFogDepth;
              float fogFactor=smoothstep(abs(fogNear),fogFar,distanceToFog);
              streamFog=smoothstep(uStreamFogFar*0.84,uStreamFogFar,distanceToFog);
            #endif
            float edgeFog=fogFactor;
            fogFactor=max(streamFog,applyHeightFog(vDirectionalFog,edgeFog));
            if(fogFactor>0.0){
              vec3 directionalFogColor=${neutral===undefined?'linearToOutputTexel(vec4(surfaceFogColor(vDirectionalFog,streamFog),1.0)).rgb':'vec3('+Number(neutral).toFixed(1)+')'};
              gl_FragColor.rgb=mix(gl_FragColor.rgb,directionalFogColor,fogFactor);
            }
            if(${neutral===undefined?'true':'false'}&&edgeFog<1.0)gl_FragColor.rgb+=linearToOutputTexel(vec4(1.0,0.82,0.58,1.0)).rgb*headlightMist(vDirectionalFog)*(1.0-edgeFog);
          #endif
        `);
    };
    material.customProgramCacheKey=()=>key+':directional-fog-v8-opaque-distance'+(visibility?':terrain-fade':'')+(neutral===undefined?'':':native-neutral-'+neutral);material.needsUpdate=true;
  }
  dispose(){this.renderer.renderBufferDirect=this.original;}
}
