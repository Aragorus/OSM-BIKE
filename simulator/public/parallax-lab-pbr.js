import * as T from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
export const GROUND_PBR_SIZE=512;
export const GROUND_PBR_LAYERS=33;
export const GROUND_PBR_BYTES=GROUND_PBR_SIZE**2*4*GROUND_PBR_LAYERS;
export const GROUND_HEIGHT_LAYERS=2;
export const GROUND_HEIGHT_BYTES=GROUND_PBR_SIZE**2*4*GROUND_HEIGHT_LAYERS;
// Legacy height-pack slot order is immutable (the seven channels in two slices).
export const PARALLAX_MATERIALS=Object.freeze([17,18,19,20,23,24,25]);
export const PARALLAX_FULL_METRES=4,PARALLAX_END_METRES=8;
// Material-specific virtual depth in metres, all stable 33 texture IDs.
export const PACKED_HEIGHT_SAFE_KEY='wow-bike-packed-height-safe-v2';
export function packedHeightAllowed(){
  try{return globalThis.sessionStorage?.getItem(PACKED_HEIGHT_SAFE_KEY)!=='1';}catch{return true;}
}
export function flagPackedHeightFallback(){
  try{globalThis.sessionStorage?.setItem(PACKED_HEIGHT_SAFE_KEY,'1');}catch{}
}
// Only visibly chunky substrates benefit enough to justify the extra lookup.
// Zero depth means bypass the height sample, not merely multiply by zero.
export const GROUND_PARALLAX_DEPTH=Object.freeze([0,0,0,0,.14,.12,0,0,0,0,0,0,.14,0,0,0,0,0,.022,.016,.026,0,0,.027,.022,.025,0,0,0,0,.008,0,0]);
export const CHUNKY_PARALLAX_MATERIALS=Object.freeze(GROUND_PARALLAX_DEPTH.flatMap((depth,id)=>depth>0?[id]:[]));
export const ROAD_PARALLAX_MATERIALS=Object.freeze(PARALLAX_MATERIALS.filter(id=>CHUNKY_PARALLAX_MATERIALS.includes(id)));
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
  texture.name=depth===GROUND_PBR_LAYERS?'512px terrain normal/roughness array':'512px terrain normal/roughness + packed height array';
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
// New production pack: XY normal, B normalized height, A roughness.
export async function loadPackedGroundPbr(signal){
  const bytes=await readPack('pbr-512-height-v2.bin',signal);
  signal?.throwIfAborted();
  if(bytes.length!==GROUND_PBR_BYTES)throw Error('Invalid packed terrain height byte count');
  const texture=makePbrTexture(bytes,GROUND_PBR_LAYERS);
  texture.userData.packedHeight=true;
  texture.name='512px terrain normal XY / height / roughness array';
  return texture;
}
// Production roads load just the two packed height slices, independently of
// the 33-layer normal/roughness array already used by every terrain tile.
export async function loadRoadHeightMaps(signal){
  const bytes=await readPack('height-512-v1.bin',signal);
  signal?.throwIfAborted();
  if(bytes.length!==GROUND_HEIGHT_BYTES)throw Error('Invalid heightmap pack byte count');
  const texture=makePbrTexture(bytes,GROUND_HEIGHT_LAYERS);
  texture.name='512px road height array';
  return texture;
}
// Do not fetch, allocate or upload extra height data until the experiment is
// explicitly enabled. Preserve the original 33-layer texture for rollback.
export async function loadGroundParallax(base,signal){
  const normalBytes=base?.image?.data;
  if(normalBytes?.length!==GROUND_PBR_BYTES)throw Error('Ground normals unavailable');
  const heightBytes=await readPack('height-512-v1.bin',signal);
  signal?.throwIfAborted();
  if(heightBytes.length!==GROUND_HEIGHT_BYTES)throw Error('Invalid heightmap pack byte count');
  const bytes=new Uint8Array(GROUND_PBR_BYTES+GROUND_HEIGHT_BYTES);
  bytes.set(normalBytes);bytes.set(heightBytes,GROUND_PBR_BYTES);
  return makePbrTexture(bytes,GROUND_PBR_LAYERS+GROUND_HEIGHT_LAYERS);
}

// XY are the encoded tangent-plane deviation, Z restores the relative
// normal height; A is linear dielectric roughness. Convert to world-space
// offsets so differently oriented/triplanar projections can be blended.
export const groundPbrGLSL=`
#ifdef DOLO_PBR
uniform highp sampler2DArray uGroundPbr;
uniform float uPbrLiveEnabled,uPbrNormalStrength,uPbrGrassStrength,uPbrRoughness,uPbrRange;
#if defined(DOLO_PARALLAX) || defined(DOLO_PACKED_HEIGHT)
uniform float uPbrParallaxStrength;
const float parallaxFullDistance=${PARALLAX_FULL_METRES.toFixed(1)},parallaxEndDistance=${PARALLAX_END_METRES.toFixed(1)};
float parallaxDistanceFade(float distanceM){return 1.-smoothstep(parallaxFullDistance,parallaxEndDistance,distanceM);}
bool chunkyParallaxMaterial(int id){return ${CHUNKY_PARALLAX_MATERIALS.map(id=>`id==${id}`).join('||')};}
bool chunkyRoadHeightMaterial(int id){return ${ROAD_PARALLAX_MATERIALS.map(id=>`id==${id}`).join('||')};}
bool parallaxVisibleAngle(vec3 viewWorld,vec3 n){float facing=dot(viewWorld,n);return facing>.06&&facing<.9999;}
#ifdef DOLO_ROAD_HEIGHTS
uniform highp sampler2DArray uRoadHeights;
#endif
#endif
float groundPbrFade(float distanceM){return 1.-smoothstep(.3*uPbrRange,uPbrRange,distanceM);}
vec4 pbrPlane(vec2 uv,vec2 dx,vec2 dy,float layer,vec3 uAxis,vec3 vAxis){
  vec4 p=textureGrad(uGroundPbr,vec3(uv,layer),dx,dy);
  vec2 xy=(p.rg*255.-128.)/127.;
  #ifdef DOLO_PACKED_HEIGHT
    float nz=sqrt(max(.0,1.-dot(xy,xy)));
  #else
    float nz=p.b*2.-1.;
  #endif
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
#ifdef DOLO_PACKED_HEIGHT
// Compact near-only parallax: one virtual offset for the visible substrate.
// Every subsequent material/normal sample shares the offset; no per-layer
// raymarch, extra sampler, additional full-resolution texture or geometry.
const float packedDepth[33]=float[33](${GROUND_PARALLAX_DEPTH.map(v=>v.toFixed(3)).join(',')});
float surfaceParallaxWeight(float distanceM){
  return uPbrLiveEnabled*uPbrParallaxStrength*parallaxDistanceFade(distanceM)*groundPbrFade(distanceM);
}
float surfacePackedHeight(vec2 uv,vec2 dx,vec2 dy,int id){
  return textureGrad(uGroundPbr,vec3(uv,float(id)),dx,dy).b;
}
float surfaceGravelHeight(vec2 xz,vec2 dx,vec2 dy,float period,int id){
  vec3 w=gravelWeights(xz,period);
  float h=0.;
  vec2 uv,du,dv;vec3 uAxis,vAxis;
  if(w.x>.001){gravelCoordinates(0,xz,dx,dy,period,uv,du,dv,uAxis,vAxis);h+=w.x*surfacePackedHeight(uv,du,dv,id);}
  if(w.y>.001){gravelCoordinates(1,xz,dx,dy,period,uv,du,dv,uAxis,vAxis);h+=w.y*surfacePackedHeight(uv,du,dv,id);}
  if(w.z>.001){gravelCoordinates(2,xz,dx,dy,period,uv,du,dv,uAxis,vAxis);h+=w.z*surfacePackedHeight(uv,du,dv,id);}
  return h;
}
vec3 surfaceParallaxOffset(vec3 viewWorld,vec3 n,float height,int id,float weight){
  float facing=dot(viewWorld,n);
  vec3 ray=(viewWorld-n*facing)/max(.30,facing);
  return -ray*min(1.,2.8/max(length(ray),.001))*smoothstep(.06,.23,facing)
    *(1.-height)*packedDepth[id]*weight;
}
#endif
#ifdef DOLO_PARALLAX
// Only the explicitly selected loose aggregate and stone-paving materials.
// Depth is in metres for a normalized height map, not a UV-space constant.
float parallaxDepth(int id){
  if(id==18)return .022;
  if(id==19)return .016;
  if(id==20)return .026;
  if(id==23)return .027;
  if(id==24)return .022;
  if(id==25)return .025;
  return 0.;
}
float parallaxWeight(float distanceM){
  if(uPbrParallaxStrength<=.001||distanceM>=parallaxEndDistance)return 0.;
  #ifdef DOLO_ROAD_HEIGHTS
  if(textureSize(uRoadHeights,0).z<2)return 0.;
  #else
  if(textureSize(uGroundPbr,0).z<35)return 0.;
  #endif
  return uPbrParallaxStrength*parallaxDistanceFade(distanceM);
}
vec2 parallaxRay(vec3 viewWorld,vec3 n){
  float facing=dot(viewWorld,n);
  vec3 tangent=viewWorld-n*facing;
  vec2 ray=tangent.xz/max(.30,facing);
  // No extreme UV smearing when the eye grazes the surface.
  return ray*min(1.,2.8/max(length(ray),.001))*smoothstep(.06,.23,facing);
}
float packedHeight(vec2 uv,vec2 du,vec2 dv,int id){
  int slot=id<=20?id-17:id-19;
  #ifdef DOLO_ROAD_HEIGHTS
  vec4 heights=textureGrad(uRoadHeights,vec3(uv,float(slot/4)),du,dv);
  #else
  vec4 heights=textureGrad(uGroundPbr,vec3(uv,33.+float(slot/4)),du,dv);
  #endif
  return heights[slot%4];
}
vec2 parallaxUV(vec2 uv,vec2 du,vec2 dv,int id,vec2 shift){
  // Two height lookups, no ray-marching loop. Shift towards the virtual
  // recessed surface. Keep both colour and normal samples at the same UV.
  if(dot(shift,shift)<1e-10)return uv;
  float d0=1.-packedHeight(uv,du,dv,id);
  float d1=1.-packedHeight(uv-shift*d0,du,dv,id);
  return uv-shift*mix(d0,d1,.5);
}
vec3 parallaxAlbedo(highp sampler2DArray layers,vec2 uv,vec2 du,vec2 dv,float layer){
  float filterScale=max(1.,1.8/(float(textureSize(layers,0).x)*max(1e-6,max(length(du),length(dv)))));
  return textureGrad(layers,vec3(uv,layer),du*filterScale,dv*filterScale).rgb;
}
vec3 parallaxGravelProjection(highp sampler2DArray layers,int variant,vec2 xz,vec2 dx,vec2 dy,float period,int id,vec2 ray,float weight,out vec4 info){
  vec2 uv,du,dv;vec3 uAxis,vAxis;gravelCoordinates(variant,xz,dx,dy,period,uv,du,dv,uAxis,vAxis);
  vec3 ray3=vec3(ray.x,0.,ray.y);
  vec2 shift=vec2(dot(ray3,uAxis),dot(ray3,vAxis))*parallaxDepth(id)*weight/period;
  // Prevent a height lookup from crossing the source tile edge. The seam
  // fade hands off to another projection before any wrapping is visible.
  vec2 f=fract(uv),edge=max(vec2(0.),min(f,1.-f)-vec2(.006));
  shift*=min(1.,min(edge.x/max(.00001,abs(shift.x)),edge.y/max(.00001,abs(shift.y))));
  uv=parallaxUV(uv,du,dv,id,shift);
  info=pbrPlane(uv,du,dv,float(id),uAxis,vAxis);
  return parallaxAlbedo(layers,uv,du,dv,float(id));
}
vec3 parallaxRoadSurface(highp sampler2DArray layers,vec2 xz,vec2 dx,vec2 dy,float period,int id,vec2 ray,float weight,out vec4 info){
  if(id>=17&&id<=20){
    vec3 w=gravelWeights(xz,period),colour=vec3(0.);vec4 a;
    info=vec4(0.);
    if(w.x>.001){colour+=parallaxGravelProjection(layers,0,xz,dx,dy,period,id,ray,weight,a)*w.x;info+=a*w.x;}
    if(w.y>.001){colour+=parallaxGravelProjection(layers,1,xz,dx,dy,period,id,ray,weight,a)*w.y;info+=a*w.y;}
    if(w.z>.001){colour+=parallaxGravelProjection(layers,2,xz,dx,dy,period,id,ray,weight,a)*w.z;info+=a*w.z;}
    return colour*mix(.96,1.04,asphaltNoise(xz/7.7+vec2(37.,5.)));
  }
  vec2 du=dx/period,dv=dy/period;
  vec2 uv=parallaxUV(xz/period,du,dv,id,ray*parallaxDepth(id)*weight/period);
  info=pbrXZ(uv,du,dv,float(id),1.);
  return parallaxAlbedo(layers,uv,du,dv,float(id));
}
#endif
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
