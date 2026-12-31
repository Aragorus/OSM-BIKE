import * as T from './vendor/three.module.js?v=0.1.0-alpha.3-outland';

// Coverage is linear, georeferenced to the same bounds as the distant DEM.
// Mipmaps soften small stands into the valley colours at the horizon.
export async function loadCanopy(revision,dir=new URL('./data/dolomites/',import.meta.url)){
  const [meta,r]=await Promise.all([
    fetch(new URL('horizon.json',dir)).then(r=>r.json()),
    fetch(new URL(revision+'/scenery/canopy.bin',dir))
  ]);
  const width=2*(meta.cols-1),height=2*(meta.rows-1);
  if(!r.ok||meta.revision!==revision)throw Error('Rebuild forest coverage for this terrain');
  const bytes=new Uint8Array(await r.arrayBuffer());
  if(bytes.length!==width*height)throw Error('Invalid forest coverage dimensions');
  const texture=new T.DataTexture(bytes,width,height,T.RedFormat);
  texture.generateMipmaps=true;texture.magFilter=T.LinearFilter;
  texture.minFilter=T.LinearMipmapLinearFilter;texture.needsUpdate=true;
  const bounds=new T.Vector4(meta.x,meta.z,width*meta.step/2,height*meta.step/2);
  return {texture,bounds};
}
export function canopyUniforms(textures){
  return {uCanopyMask:{value:textures?.canopy?.texture??null},
    uCanopyBounds:{value:textures?.canopy?.bounds??new T.Vector4(0,0,1,1)}};
}

// Reuse the snow shader's spatial noise. Anchor both the forest boundary
// and the crown shading in metres so the appearance survives tile changes.
export const canopyGLSL=`
#ifndef OMIT_CANOPY_MASK
uniform sampler2D uCanopyMask;
uniform vec4 uCanopyBounds;
#endif
vec4 woodlandSample(vec3 point, vec3 n, float rangeM) {
  vec2 p=point.xz;
  #ifdef OMIT_CANOPY_MASK
  float mapped=0.;
  #else
  vec2 st=(p-uCanopyBounds.xy)/uCanopyBounds.zw;
  float mapped=texture2D(uCanopyMask,st).r;
  #endif
  float stand=alpineNoise(p/230.)+.55*alpineNoise(p/76.);
  float grain=alpineNoise(p/23.);
  float grade=1.-abs(n.y);
  float limit=(1.-smoothstep(1910.,2190.,point.y-stand*185.))
             *(1.-smoothstep(.19,.36,grade));
  // Outside the OSM corridor infer woods only on moderate slopes.
  float inferred=smoothstep(.018,.064,grade)*smoothstep(-.28,.17,stand+grain*.23);
  float density=max(smoothstep(.05,.70,mapped+grain*.17),inferred*.82)*limit;
  float distanceBlend=smoothstep(220.,635.,rangeM);
  float crown=alpineNoise(p/6.4)+.48*alpineNoise(p/3.3);
  float fine=1.-smoothstep(1700.,5450.,rangeM);
  vec3 pine=mix(vec3(.021,.055,.034),vec3(.081,.158,.061),clamp(.45+stand*.66+grain*.36,0.,1.));
  pine*=clamp(1.+fine*(.95*crown+.37*grain),.42,1.56);
  return vec4(pine,density*(.28+.67*distanceBlend));
}
vec3 woodedSlope(vec3 base,vec3 point,vec3 n,float rangeM){
  vec4 sampleValue=woodlandSample(point,n,rangeM);
  return mix(base,sampleValue.rgb,sampleValue.a);
}
`;
