import {Color} from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {bikePaintFinishes as finishes,validBikePaint} from './bike-paint-options.js?v=0.1.0-alpha.3-outland';

const storageKey='wow-bike-forever-paint';
const original='original';
export function readBikePaint(){
  try{
    const choice=localStorage.getItem(storageKey);
    if(validBikePaint(choice))return choice;
  }catch{}
  return original;
}
export function saveBikePaint(choice){
  const valid=validBikePaint(choice)?choice:original;
  try{localStorage.setItem(storageKey,valid);}catch{}
  return valid;
}

// The existing texture uses Pinarello's original decal UVs over this baked
// base color. Use the baked decals as a mask for the black graphics.
const basePigment=new Color('#183936');
export function bikePaintMaterial(source,choice){
  if(!Object.hasOwn(finishes,choice))return source;
  const finish=finishes[choice];
  const material=source.clone();
  material.metalness=.52;
  material.roughness=.29;
  material.envMapIntensity=.46;
  material.onBeforeCompile=shader=>{
    shader.uniforms.bikeBasePigment={value:basePigment};
    shader.uniforms.bikePaintBase={value:new Color(finish.base)};
    shader.uniforms.bikePaintMid={value:new Color(finish.mid)};
    shader.uniforms.bikePaintEdge={value:new Color(finish.edge)};
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <common>',`#include <common>
        uniform vec3 bikeBasePigment;
        uniform vec3 bikePaintBase;
        uniform vec3 bikePaintMid;
        uniform vec3 bikePaintEdge;`)
      .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
        float decal=smoothstep(0.004,0.048,length(diffuseColor.rgb-bikeBasePigment));
        float grazing=1.0-clamp(abs(dot(normal,normalize(vViewPosition))),0.0,1.0);
        vec3 paint=mix(bikePaintBase,bikePaintMid,smoothstep(0.04,0.48,grazing));
        paint=mix(paint,bikePaintEdge,smoothstep(0.40,0.88,grazing));
        diffuseColor.rgb=mix(paint,vec3(0.0),decal);`);
  };
  material.customProgramCacheKey=()=> 'bike-borealis-paint-v3';
  return material;
}
