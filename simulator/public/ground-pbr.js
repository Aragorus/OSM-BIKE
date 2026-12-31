import * as T from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
export const GROUND_PBR_SIZE=512;
export const GROUND_PBR_LAYERS=33;
export const GROUND_PBR_BYTES=GROUND_PBR_SIZE**2*4*GROUND_PBR_LAYERS;
async function readPack(name,signal){
  const response=await fetch(new URL('./assets/ground/'+name,import.meta.url),{signal});
  if(!response.ok)throw Error('Ground pack HTTP '+response.status);
  return new Uint8Array(await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}

// This is a gzip-compressed, raw RGBA array rather than a canvas atlas.
// Roughness stays in the alpha channel without RGB premultiplication or sRGB
// conversion. All 33 layers have exactly the same IDs as local-ground.js.
function makePbrTexture(bytes,depth){
  const texture=new T.DataArrayTexture(bytes,GROUND_PBR_SIZE,GROUND_PBR_SIZE,depth);
  texture.name='512px terrain normal/roughness array';
  texture.colorSpace=T.NoColorSpace;texture.wrapS=texture.wrapT=T.RepeatWrapping;
  texture.magFilter=T.LinearFilter;texture.minFilter=T.LinearMipmapLinearFilter;
  texture.anisotropy=4;texture.generateMipmaps=true;texture.needsUpdate=true;
  return texture;
}
export async function loadGroundPbr(signal){
  if(typeof DecompressionStream==='undefined')throw Error('Ground PBR decompression unsupported');
  const bytes=await readPack('pbr-512-v1.bin',signal);
  signal?.throwIfAborted();
  if(bytes.length!==GROUND_PBR_BYTES)throw Error('Invalid ground PBR byte count');
  return makePbrTexture(bytes,GROUND_PBR_LAYERS);
}
// XY are the encoded tangent-plane deviation, Z restores the relative
// normal height; A is linear dielectric roughness. Convert to world-space
// offsets so differently oriented/triplanar projections can be blended.
export const groundPbrGLSL=`
#ifdef DOLO_PBR
uniform highp sampler2DArray uGroundPbr;
uniform float uPbrLiveEnabled,uPbrNormalStrength,uPbrGrassStrength,uPbrRoughness,uPbrRange;
float groundPbrFade(float distanceM){return 1.-smoothstep(.3*uPbrRange,uPbrRange,distanceM);}
vec4 pbrPlane(vec2 uv,vec2 dx,vec2 dy,float layer,vec3 uAxis,vec3 vAxis){
  vec4 p=textureGrad(uGroundPbr,vec3(uv,layer),dx,dy);
  vec2 xy=(p.rg*255.-128.)/127.;
  float nz=p.b*2.-1.;
  vec2 slope=xy/max(.45,nz);
  // Grass, meadow, forest grass, dry/alpine/lawn grass and forest floor.
  bool grass=layer<2.5||(layer>7.5&&layer<11.5);
  float strength=uPbrNormalStrength*(grass?uPbrGrassStrength:1.);
  slope*=min(1.,.55/max(.0001,length(slope)))*strength;
  return vec4(slope.x*uAxis+slope.y*vAxis,p.a);
}
vec4 pbrXZ(vec2 uv,vec2 dx,vec2 dy,float layer,float direction){
  return pbrPlane(uv,dx,dy,layer,vec3(direction,0.,0.),vec3(0.,0.,direction));
}
// Match all gravel albedo rotations and seam weights exactly.
vec4 gravelPbrProjection(int variant,vec2 xz,vec2 dx,vec2 dy,float period,float layer){
  vec2 uv,du,dv;vec3 uAxis,vAxis;gravelCoordinates(variant,xz,dx,dy,period,uv,du,dv,uAxis,vAxis);
  return pbrPlane(uv,du,dv,layer,uAxis,vAxis);
}
vec4 gravelPbr(vec2 xz,vec2 dx,vec2 dy,float period,float layer){
  vec3 w=gravelWeights(xz,period);vec4 result=vec4(0.);
  if(w.x>.001)result+=gravelPbrProjection(0,xz,dx,dy,period,layer)*w.x;
  if(w.y>.001)result+=gravelPbrProjection(1,xz,dx,dy,period,layer)*w.y;
  if(w.z>.001)result+=gravelPbrProjection(2,xz,dx,dy,period,layer)*w.z;
  return result;
}
vec4 pbrTriplanar(vec3 p,vec3 gx,vec3 gy,vec3 axis,float period,float layer){
  vec4 result=vec4(0.);
  if(axis.x>.002)result+=axis.x*pbrPlane(p.zy/period,gx.zy/period,gy.zy/period,layer,vec3(0.,0.,1.),vec3(0.,1.,0.));
  if(axis.y>.002)result+=axis.y*pbrXZ(p.xz/period,gx.xz/period,gy.xz/period,layer,1.);
  if(axis.z>.002)result+=axis.z*pbrPlane(p.xy/period,gx.xy/period,gy.xy/period,layer,vec3(1.,0.,0.),vec3(0.,1.,0.));
  return result;
}
vec3 applyGroundPbr(vec3 normal,vec3 worldOffset,float strength){
  vec3 offset=(viewMatrix*vec4(worldOffset,0.)).xyz;
  offset-=normal*dot(offset,normal);
  offset*=min(1.,1.15/max(.0001,length(offset)));
  return normalize(normal+offset*strength);
}
#endif
`;
