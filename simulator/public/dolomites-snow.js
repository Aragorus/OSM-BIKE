import * as T from './vendor/three.module.js?v=0.1.0-alpha.3-outland';

// The fine relief is available for the prepared Vigo map only.
export async function loadSnowRelief(read){
  const bytes=await read(new URL('./data/dolomites/snow-relief.bin',import.meta.url));
  if(bytes.byteLength!==1536*1536*4)throw Error('Invalid Vigo relief map');
  const map=new T.DataTexture(new Uint8Array(bytes),1536,1536);
  map.generateMipmaps=true;map.magFilter=T.LinearFilter;
  map.minFilter=T.LinearMipmapLinearFilter;map.needsUpdate=true;
  return map;
}

export const alpineSnowGLSL=`
float alpineHash(vec2 q){
  vec3 p=fract(q.xyx*vec3(.1031,.1030,.0973));
  p+=dot(p,p.yzx+33.33);
  return fract((p.x+p.y)*p.z);
}
float alpineNoise(vec2 p){
  vec2 i=floor(p),f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(alpineHash(i),alpineHash(i+vec2(1.,0.)),f.x),
             mix(alpineHash(i+vec2(0.,1.)),alpineHash(i+1.),f.x),f.y)-.5;
}
// Evidence locates snow; procedural detail only shapes/shades that snow.
// No height threshold or procedural noise may create it independently.
vec4 alpineSample(vec3 p,vec3 normalM,float distanceM,float evidence){
  if(evidence<=.001)return vec4(0.,0.,0.,1.);
  float grain=alpineNoise(p.xz/7.5)*(1.-smoothstep(180.,850.,distanceM));
  float drift=alpineNoise(p.xz/57.);
  float cover=clamp(evidence*(1.12+.32*grain+.20*drift),0.,1.);
  float light=clamp(dot(normalM,normalize(vec3(-.57,.70,-.43))),0.,1.);
  vec3 snow=mix(vec3(.60,.73,.85),vec3(.97,.982,.965),smoothstep(.03,.89,light));
  snow*=clamp(.97+.08*grain+.045*drift,.85,1.06);
  return vec4(snow*cover,1.-cover);
}
vec3 alpineCover(vec3 base,vec3 p,vec3 normalM,float distanceM,float evidence){
  vec4 snowSample=alpineSample(p,normalM,distanceM,evidence);
  return base*snowSample.a+snowSample.rgb;
}
`;
