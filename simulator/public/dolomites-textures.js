import {gpuEnabled} from './gpu-runtime.js';
import {createGpuTerrain} from './gpu-terrain-material.js';
import {singleTrackWearGLSL} from './terrain-wear.js?v=ground-parallax-safe1';
import {alpineClimate} from './alpine-terrain.js?v=ground-parallax-safe1';
import {groundPbrUniforms,groundPbrTextureUniform,registerGroundPbrMaterial} from './ground-pbr-controls.js?v=normal-only1';
import {loadGroundPbr,groundPbrGLSL} from './ground-pbr.js?v=normal-only1';
import {beachTextureLayers,WET_SAND_LAYER,BEACH_WRACK_LAYER} from './beach-detail.js?v=ground-parallax-safe1';
import {asphaltTintGLSL} from './asphalt-finish.js?v=ground-height2';
import {terrainLightGLSL,applyLateImagery} from './terrain-colour.js?v=ortho1';
import {assetFadeClock} from './asset-fade.js?v=0.1.0-alpha.3-outland';
import {reliefPaletteGLSL} from './terrain-palette.js?v=ground-parallax-safe1';
import * as T from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {alpineSnowGLSL,loadSnowRelief} from './dolomites-snow.js?v=snow1';
import {snowMinHeight,snowEvidenceGLSL} from './snow-classification.js';
import {karstGLSL} from './hillside.js?v=ground-parallax-safe1';
import {canopyUniforms,canopyGLSL} from './dolomites-canopy.js?v=mobileterrain1';
import {Cover} from './earth-cover.js?v=naturalblend1';
import {streamedGround,fetchGroundTexture,groundCatalog} from './streamed-ground.js?v=ride-balance1';
import {localGround,LandTexture as L,repeatMetres,groundReliefMetres,NATURAL_PATH_MATERIAL} from './local-ground.js?v=ground-parallax-safe1';
import {vegetationClimate} from './vegetation-zone.js';
import {decodeAsset} from './asset-decode.js?v=ride-balance1';

// Existing local BLP2 files. Ground alpha is a legacy specular mask, not opacity.
const files=[
  'dolomites/5760446.blp',                    // asphalt, 1024 px
  'continents/530/preview/assets/187332.bin', // Nagrand grass
  'continents/530/preview/assets/187338.bin', // Nagrand highlights
  'continents/530/preview/assets/189024.bin', // Wetlands shaded grass
  'continents/530/preview/assets/187350.bin', // Nagrand dirt road
  'continents/571/preview/assets/187633.bin', // Borean Tundra stone
  'continents/571/preview/assets/187542.bin', // Borean Tundra dark rock
  'continents/571/preview/assets/187613.bin', // Borean Tundra sand
  'continents/571/preview/assets/187538.bin', // Borean Tundra crops
];
function repeating(t){
  t.colorSpace=T.SRGBColorSpace;t.wrapS=t.wrapT=T.RepeatWrapping;
  t.generateMipmaps=true;t.anisotropy=t.isDataArrayTexture?2:4;t.magFilter=T.LinearFilter;
  t.minFilter=T.LinearMipmapLinearFilter;t.needsUpdate=true;
  return t;
}
export async function loadDolomitesTextures(read=async url=>{
  const response=await fetch(url);
  if(!response.ok)throw Error('Missing local WoW texture '+url.pathname);
  return response.arrayBuffer();
},island=false,streamSignal=null){
  // Prefer one compact same-origin image to nine independent CDN decodes.
  // The regional array is shared by every active terrain tile.
  if(typeof document!=='undefined'){
    try{
      const layers=beachTextureLayers(await localGround(streamSignal??undefined));
      // The PBR pack is optional. A failed fetch, unsupported decompression
      // or interrupted upgrade leaves the existing albedo and bump path intact.
      const pbr=await loadGroundPbr(streamSignal??undefined).catch(error=>{
        streamSignal?.throwIfAborted();console.warn('Ground PBR unavailable; using texture-derived relief',error);return null;
      });
      streamSignal?.throwIfAborted();
      const relief=streamSignal||island?new T.DataTexture(new Uint8Array(4),1,1):await loadSnowRelief(read);
      const pixels=new Uint8Array(512*512*4);
      // Temporary leaf colour only for the optional legacy comparison mode.
      for(let i=0;i<pixels.length;i+=4)pixels.set([75,101,48,255],i);
      const result=groundMaterials(island,relief,{data:pixels,width:512,height:512},layers[L.asphalt],layers,true,pbr);
      const leafJob=streamSignal?fetchGroundTexture(groundCatalog[0],streamSignal):read(new URL('./data/dolomites/895581.blp',import.meta.url)).then(bytes=>decodeAsset('blp',[bytes]));
      leafJob.then(image=>{if(!result.disposed){result.foliage.image.data=image.data;result.foliage.needsUpdate=true;}}).catch(()=>{});
      return result;
    }catch(error){streamSignal?.throwIfAborted();console.warn('Local terrain pack unavailable; using legacy pack',error);}
  }
  if(streamSignal){
    const [leaves,paved,...layers]=await streamedGround(streamSignal);
    const relief=new T.DataTexture(new Uint8Array(4),1,1);
    return groundMaterials(island,relief,leaves,paved.data,layers.map(image=>image.data));
  }
  const [snowRelief,leaves,paved,...layers]=await Promise.all([island?new T.DataTexture(new Uint8Array(4),1,1):loadSnowRelief(read),
    read(new URL('./data/dolomites/895581.blp',import.meta.url)).then(bytes=>decodeAsset('blp',[bytes])),...files.map(async (file,i)=>{
    const bytes=await read(new URL('./data/'+file,import.meta.url));
    const image=await decodeAsset('blp',[bytes]);
    const size=i===0?1024:256;
    if(image.width!==size||image.height!==size)throw Error('Unexpected image size '+file);
    return image.data;
  })]);
  return groundMaterials(island,snowRelief,leaves,paved,layers);
}
function groundMaterials(island,snowRelief,leaves,paved,layers,local=false,pbr=null){
  const pixels=new Uint8Array(256*256*4*layers.length);
  for(const [i,layer] of layers.entries())pixels.set(layer,i*256*256*4);
  const asphalt=repeating(new T.DataTexture(paved,local?256:1024,local?256:1024));
  const terrain=repeating(new T.DataArrayTexture(pixels,256,256,layers.length));
  const foliage=repeating(new T.DataTexture(leaves.data,leaves.width,leaves.height));
  if(local){terrain.magFilter=T.NearestFilter;asphalt.magFilter=T.NearestFilter;}
  return {asphalt,terrain,foliage,snowRelief,island,local,pbr,dispose(){this.disposed=true;this.canopy?.texture.dispose();asphalt.dispose();foliage.dispose();terrain.dispose();pbr?.dispose();snowRelief.dispose();}};
}

export function mapCarriageway(mesh,path,width,textures){
  // UV station follows the road through bends and over all bridge and tunnel joints.
  const uv=[];
  for(let i=1;i<path.length;i++){
    const a=path[i-1][3]/2,b=path[i][3]/2,w=width;
    uv.push(0,a,0,b,w,b,0,a,w,b,w,a);
  }
  mesh.geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  if(!textures)return;
  mesh.material.map=textures.asphalt;
  // Bring the dark native asphalt up to the brightness of this scene's daylight.
  if(textures.local)mesh.material.color.setRGB(1,1,1);else mesh.material.color.setRGB(48,46,43);
  mesh.material.needsUpdate=true;
}

export function mapBank(mesh,textures,layer){
  if(!textures)return;
  const p=mesh.geometry.attributes.position,uv=[];
  for(let i=0;i<p.count;i++)uv.push(p.getX(i)/2.15,p.getZ(i)/2.15);
  mesh.geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  const m=mesh.material;
  m.onBeforeCompile=shader=>{
    shader.uniforms.uBanks={value:textures.terrain};
    shader.vertexShader='varying vec2 vBank;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvBank=uv;');
    shader.fragmentShader='uniform highp sampler2DArray uBanks; varying vec2 vBank;\n'+shader.fragmentShader.replace('#include <color_fragment>',
      '#include <color_fragment>\nvec3 ground=texture(uBanks,vec3(vBank,'+layer.toFixed(1)+')).rgb; diffuseColor.rgb*=.34+4.0*dot(ground,vec3(.30,.58,.12));');
  };
  m.customProgramCacheKey=()=> 'dolomites-bank-'+layer;
}

// Keep coverage maps in linear space. Red is forest, green scree and blue water.
export function coverageTexture(pixels,size=512){
  const t=new T.DataTexture(new Uint8Array(pixels.buffer,pixels.byteOffset,pixels.byteLength),size,size);
  t.magFilter=T.LinearFilter;t.minFilter=T.LinearMipmapLinearFilter;t.generateMipmaps=true;
  t.needsUpdate=true;return t;
}

import {vistaUniforms,rideVistaGLSL} from './vista-material.js?v=circle1';
const declarations=terrainLightGLSL+rideVistaGLSL+snowEvidenceGLSL+alpineSnowGLSL+canopyGLSL+karstGLSL+reliefPaletteGLSL+asphaltTintGLSL+groundPbrGLSL+singleTrackWearGLSL+`
uniform vec2 uTileOrigin;
uniform sampler2D uMapped;
uniform bool uHasZones;
uniform bool uRockFeather;
uniform float uAlpineClimate;
uniform bool uSatellite;
uniform float uTerrainClock;
uniform float uPhotoStart;
varying float vGroundRange;
${Object.entries(Cover).map(([name,id])=>'const int land_'+name+'='+id+';').join('\n')}
uniform highp sampler2DArray uDoloLand;
#ifndef DOLO_LOCAL_ATLAS
uniform sampler2D uDoloAsphalt;
#endif
uniform sampler2D uDoloRoads;
uniform sampler2D uDoloCover;
uniform sampler2D uLanes;
uniform bool uIsland;
uniform bool uLocalGround;
uniform float uGrassLayer;
uniform sampler2D uRoadMaterials;
uniform bool uRoadMaterialsPresent;
const float roadRepeat[${repeatMetres.length}]=float[${repeatMetres.length}](${repeatMetres.map(x=>x.toFixed(2)).join(',')});
const float reliefMetres[${groundReliefMetres.length}]=float[${groundReliefMetres.length}](${groundReliefMetres.map(x=>x.toFixed(3)).join(',')});
uniform float uGroundRelief;
uniform bool uMarked;
uniform bool uDoloEnabled;
uniform float uChunkDetail;
varying vec2 vDoloUV;
varying vec3 vDoloNormal;
varying float vDoloHeight;
// Shared, sampler-free reflection of the current atmospheric sky colours.
uniform vec3 uWetSandSkyBands[5];
float wetSandGloss=0.;
vec3 wetSandSky(float elevation){
  if(elevation>=30.)return mix(uWetSandSkyBands[1],uWetSandSkyBands[0],clamp((elevation-30.)/60.,0.,1.));
  if(elevation>=15.)return mix(uWetSandSkyBands[2],uWetSandSkyBands[1],(elevation-15.)/15.);
  if(elevation>=5.)return mix(uWetSandSkyBands[3],uWetSandSkyBands[2],(elevation-5.)/10.);
  return mix(uWetSandSkyBands[4],uWetSandSkyBands[3],clamp(elevation/5.,0.,1.));
}
float rockBumpHeight=0.;
float rockBumpStrength=0.;
float groundBumpHeight=0.;
float groundBumpStrength=0.;
float wearBumpHeight=0.,wearBumpStrength=0.;
// Meter-scale wear is evaluated from the existing signed road distance.
// The very same shape drives color, compression and the virtual heightmap.
vec2 vehicleWear(float signedDistance,vec2 xz){
  float aa=clamp(fwidth(signedDistance)*.45,.025,.32);
  float separation=1.78+.10*sin(dot(xz,vec2(.39,.23)))+.045*sin(dot(xz,vec2(.91,-.57)));
  float width=.60+.075*sin(dot(xz,vec2(.71,.34)));
  float lateral=abs(abs(signedDistance)-separation);
  float rut=1.-smoothstep(width-.18-aa,width+.18+aa,lateral);
  float trough=1.-smoothstep(.06-aa,width+.17+aa,lateral);
  float berm=smoothstep(width-.13-aa,width+.08,lateral)*(1.-smoothstep(width+.08,width+.40+aa,lateral));
  float depth=.065*(.90+.18*sin(dot(xz,vec2(.77,-.32))));
  return vec2(rut,-depth*trough+.012*berm);
}
// Multiple independent, narrow bicycle passes. Each wanders and fades at a
// different rate, so repeated traffic compacts the existing ground without
// looking like a pair of motor-vehicle ruts.
vec3 bicycleWear(float signedDistance,float pathWidth,vec2 xz){
  float metric=signedDistance*pathWidth/7.3;
  float aa=clamp(fwidth(metric)*.45,.006,.12);
  float broad=1.-smoothstep(1.55,3.55,abs(signedDistance));
  float trace=0.,groove=0.,berm=0.;
  float spread=max(0.,pathWidth*.36-.025);
  for(int i=0;i<5;i++){
    float lane=float(i)-2.;
    float phase=float(i)*2.399;
    float wobble=.105*sin(dot(xz,vec2(.59,.43))+phase)+.055*sin(dot(xz,vec2(.91,-.63))-phase*1.7);
    float offset=clamp(lane*spread*.5+wobble,-pathWidth*.43,pathWidth*.43);
    float lateral=abs(metric-offset);
    float presence=i==2?1.:mix(.35,.91,smoothstep(.03,.94,.5+.5*sin(dot(xz,vec2(.29,-.47))+phase)));
    presence*=i==2?1.:smoothstep(.42,.88,pathWidth);
    float halfWidth=.023+.014*(.5+.5*sin(dot(xz,vec2(.32,.68))+phase));
    float tire=(1.-smoothstep(halfWidth-aa,halfWidth+.025+aa,lateral))*presence;
    trace=max(trace,tire);
    groove=max(groove,(1.-smoothstep(.009-aa,halfWidth+.028+aa,lateral))*presence);
    berm=max(berm,smoothstep(halfWidth-aa,halfWidth+.018,lateral)*(1.-smoothstep(halfWidth+.018,halfWidth+.045+aa,lateral))*presence);
  }
  return vec3(broad,trace,-.009*broad-.024*groove+.004*berm);
}
bool groundReliefActive=false;
#ifdef DOLO_PBR
uniform float uPbrEnabled;
vec4 materialPbr=vec4(0.,0.,0.,.9);
float materialPbrWeight=0.;
#endif
// Use the existing albedo sample for both colour and relief. A minimum mip
// footprint smooths nearest magnification only when the texel is very close.
// No height textures or additional fragment samplers are required.
vec3 groundSample(vec2 uv,vec2 dx,vec2 dy,float layer){
  float footprint=max(length(dx),length(dy));
  float filterScale=max(1.,1.8/(float(textureSize(uDoloLand,0).x)*max(1e-6,footprint)));
  return textureGrad(uDoloLand,vec3(uv,layer),dx*filterScale,dy*filterScale).rgb;
}
// Detail blend in linear light: preserve the satellite's macro hue/tone,
 // but apply the material's resolved luminance relative to its local average.
 // The existing array and mip chain supply both signals; no new sampler.
float surfaceDetail(vec2 uv,vec2 dx,vec2 dy,float layer){
  float sharp=dot(groundSample(uv,dx,dy,layer),rockLuma);
  float average=dot(textureLod(uDoloLand,vec3(uv,layer),5.).rgb,rockLuma);
  return clamp(pow((sharp+.006)/(average+.006),.90),.43,1.9)-1.;
}
float surfaceHeight(vec3 colour,int layer){
  if(!groundReliefActive)return 0.;
  return (sqrt(max(0.,dot(colour,rockLuma)))-.5)*reliefMetres[clamp(layer,0,${groundReliefMetres.length-1})];
}
bool rockFeatherGround(int kind){
  return kind==0||kind==land_rock||kind==land_grass||kind==land_meadow||kind==land_soil||
    kind==land_wood||kind==land_scrub||kind==land_heath;
}
// Padded coarse classification cells are stored in the unused bottom rows
// of the same nearest-filtered texture. IDs are always decoded, never averaged.
bool ecologyNatural(int kind){
  return kind==land_wood||kind==land_scrub||kind==land_meadow||kind==land_grass||kind==land_heath||kind==land_soil;
}
int ecologyAt(ivec2 p){
  p=clamp(p,ivec2(0),ivec2(65));
  int k=p.y*66+p.x;
  return int(texelFetch(uMapped,ivec2(k%258,258+k/258),0).r*255.+.5);
}
vec4 fineCoverAt(vec2 uv){
  int size=textureSize(uMapped,0).x;
  int border=size==258?1:0;
  return texelFetch(uMapped,clamp(ivec2(floor(uv*float(size-2*border)+float(border))),ivec2(0),ivec2(size-1)),0);
}
void smoothEcology(vec2 uv,vec2 xz,ivec4 levels,inout ivec4 kinds,inout vec4 weights){
  float strength=dot(vec4(levels),weights)/7.;
  if(strength<=0.)return;
  // Do not feed rock, water, crops or other explicit surfaces into the
  // soft natural palette. The CPU guard fades strength near mapped features.
  for(int j=0;j<4;j++)if(weights[j]>.0001&&!ecologyNatural(kinds[j]))return;
  vec2 pos=uv*64.+.5;
  ivec2 p=ivec2(floor(pos));
  vec2 f=fract(pos);
  ivec4 broad=ivec4(ecologyAt(p),ecologyAt(p+ivec2(1,0)),ecologyAt(p+ivec2(0,1)),ecologyAt(p+ivec2(1)));
  // A low-frequency world-space warp breaks the straight cell margins
  // without moving the shared samples, introducing seams or flickering.
  vec2 warp=vec2(sin(dot(xz,vec2(.17,.11))),sin(dot(xz,vec2(-.12,.19))));
  f=clamp(f+.17*warp*4.*f*(1.-f),0.,1.);
  vec4 blurred=vec4(1.-f.x,f.x,1.-f.x,f.x)*vec4(1.-f.y,1.-f.y,f.y,f.y);
  for(int j=0;j<4;j++)if(!ecologyNatural(broad[j]))blurred[j]=0.;
  float support=dot(blurred,vec4(1.));
  if(support<.001)return;
  // Merge exact fine weights into the same four coarse IDs. This gives
  // continuously softened weights with no increase in the material-loop
  // budget. Keep the exact fine mask if a mapped class is not represented.
  vec4 exact=vec4(0.);
  for(int j=0;j<4;j++){
    if(weights[j]<=.0001)continue;
    bool found=false;
    for(int k=0;k<4;k++)if(kinds[j]==broad[k]){
      exact[k]+=weights[j];found=true;break;
    }
    if(!found)return;
  }
  kinds=broad;
  weights=mix(exact,blurred/support,strength*support);
  weights/=max(.0001,dot(weights,vec4(1.)));
}
void groundWeights(vec2 uv,vec2 xz,out ivec4 kinds,out vec4 weights,out float wetness,out float mappedRock){
  int size=textureSize(uMapped,0).x;
  int border=size==258?1:0;
  vec2 pos=uv*float(size-2*border)+float(border)-.5;
  ivec2 p=ivec2(floor(pos)),last=ivec2(size-1);
  vec2 f=fract(pos);
  vec2 a=texelFetch(uMapped,clamp(p,ivec2(0),last),0).rg;
  vec2 b=texelFetch(uMapped,clamp(p+ivec2(1,0),ivec2(0),last),0).rg;
  vec2 c=texelFetch(uMapped,clamp(p+ivec2(0,1),ivec2(0),last),0).rg;
  vec2 d=texelFetch(uMapped,clamp(p+ivec2(1),ivec2(0),last),0).rg;
  ivec4 raw=ivec4(vec4(a.r,b.r,c.r,d.r)*255.+.5);
  kinds=raw%32;
  weights=vec4(1.-f.x,f.x,1.-f.x,f.x)*vec4(1.-f.y,1.-f.y,f.y,f.y);
  vec4 metadata=vec4(a.g,b.g,c.g,d.g);
  wetness=0.;mappedRock=0.;
  float naturalWeight=0.;
  for(int j=0;j<4;j++){
    // The metadata byte is context dependent (sand wetness, crop IDs,
    // or the new signed rock falloff). Never read it as the wrong material.
    if(rockFeatherGround(kinds[j])){
      naturalWeight+=weights[j];
      mappedRock+=weights[j]*(uRockFeather?metadata[j]:float(kinds[j]==land_rock));
    }else if(kinds[j]==land_sand||kinds[j]==land_dune||kinds[j]==land_ocean)
      wetness+=weights[j]*metadata[j];
  }
  mappedRock/=max(.0001,naturalWeight);
  if(textureSize(uMapped,0).y>size)smoothEcology(uv,xz,raw/32,kinds,weights);
  if(all(equal(kinds,kinds.xxxx)))weights=vec4(1.,0.,0.,0.);
}
// Reuse the top sample. Only the visible sides need additional fetches,
// with explicit gradients for stable mip selection on steep cut banks.
vec3 slopeLayer(vec3 top,vec3 p,vec3 gx,vec3 gy,vec3 w,float scale,float layer){
  vec3 colour=top*w.y;
  if(w.x>.001)colour+=w.x*groundSample(p.zy*scale,gx.zy*scale,gy.zy*scale,layer);
  if(w.z>.001)colour+=w.z*groundSample(p.xy*scale,gx.xy*scale,gy.xy*scale,layer);
  return colour;
}
// Edge tiles must retain an opaque tyre surface because the coarse relief
// is stitched to their entire footprint. Outside the rider's exact circle,
// however, shade only the same distant relief palette, not the road, cover,
// fine terrain samples or PBR calculations. No hole or square detail border.
vec3 radialReliefColour(vec3 point,vec3 n,float distanceM,float rangeM,vec3 gx,vec3 gy){
  float steep=1.-abs(n.y);
  float ridgeCliff=mountainRockBlend(steep,alpineNoise(point.xz/14.+point.y*.023));
  vec3 colour=reliefPalette(point.y,steep,uIsland);
  if(ridgeCliff>.001){
    float rockLayer=uLocalGround&&uGrassLayer==8.?12.:4.;
    float high=smoothstep(1780.,2490.,point.y);
    float cliffLayer=uLocalGround&&rockLayer==4.&&high>.65?5.:rockLayer;
    float detail,height;
    vec3 sharedKarst=karst(point,n,uDoloLand,.51,cliffLayer,distanceM,gx,gy,detail,height);
    colour=mix(colour,sharedKarst,ridgeCliff);
  }
  colour=woodedSlope(colour,point,n,distanceM);
  float climate=snowClimate(point.y);
  if(climate>.001)colour=alpineCover(colour,point,n,distanceM,climate*vistaSnow(point.xz));
  return vistaColour(colour,point.xz,rangeM,steep);
}
vec3 doloGround(vec3 tint,float distanceM) {
  vec2 xz=uTileOrigin-vDoloUV*487.68;
  vec3 point=vec3(xz.x,vDoloHeight,xz.y);
  // Evaluate derivatives before the radial branch; the terrain relief and
  // rock filtering use them on either side of the circumference.
  vec3 gx=dFdx(point),gy=dFdy(point);
  float rangeM=renderRangeDistance(xz);
  if(rangeM>=uRenderMetres)return radialReliefColour(point,normalize(vDoloNormal),distanceM,rangeM,gx,gy);
  bool pbrActive=false,pbrAvailable=false;
  #ifdef DOLO_PBR
    pbrAvailable=uPbrEnabled>.5&&uPbrLiveEnabled>.5;
    pbrActive=pbrAvailable&&uGroundRelief>.001&&distanceM<uPbrRange;
  #endif
  groundReliefActive=!pbrAvailable&&uGroundRelief>.001&&distanceM<60.;
  if(textureSize(uMapped,0).x==258){
    vec2 roof=fineCoverAt(vDoloUV).ba;
    if(roof.x>0. && vDoloHeight<dot(roof,vec2(65280.,255.))*.25-2048.)discard;
  }
  vec3 zones=uHasZones?texture2D(uDoloCover,vDoloUV).rgb:vec3(0.);
  float roadSize=float(textureSize(uDoloRoads,0).x);
  vec4 road=texture2D(uDoloRoads,(vDoloUV-.5)*(512./roadSize)+.5);
  vec2 uv=vDoloUV*192.;
  vec2 ux=-gx.xz/2.54,uy=-gy.xz/2.54;
  float alpine=uAlpineClimate*smoothstep(1650.,2250.,vDoloHeight);
  float grassLayer=uLocalGround?mix(uGrassLayer,9.,step(.5,alpine)):0.;
  vec2 pavementUV=vDoloUV*244.;
  ivec4 kinds;
  vec4 weights;
  float wetness,mappedRock;
  groundWeights(vDoloUV,xz,kinds,weights,wetness,mappedRock);
  vec3 grass=groundSample(uv,ux,uy,grassLayer);
  vec3 lightGrass=groundSample(vec2(uv.y,-uv.x)*.5,vec2(ux.y,-ux.x)*.5,vec2(uy.y,-uy.x)*.5,uLocalGround && grassLayer!=0.?grassLayer:1.);
  // Blend the atlas layers through the treeline instead of switching them
  // at a single altitude. The alpine layer's fine grass grain is retained.
  if(uLocalGround&&alpine>.001&&alpine<.999){
    float other=grassLayer==9.?uGrassLayer:9.;
    float blend=grassLayer==9.?1.-alpine:alpine;
    grass=mix(grass,groundSample(uv,ux,uy,other),blend);
    lightGrass=mix(lightGrass,groundSample(vec2(uv.y,-uv.x)*.5,vec2(ux.y,-ux.x)*.5,vec2(uy.y,-uy.x)*.5,other==0.?1.:other),blend);
  }
  vec3 forest=groundSample(uv,ux,uy,2.);
  if(uLocalGround && zones.r>.25)forest=mix(forest,groundSample(uv*.8,ux*.8,uy*.8,11.),.3);
  vec3 dirt=groundSample(uv,ux,uy,3.);
  float rockLayer=uLocalGround && uGrassLayer==8.?12.:4.;
  vec3 rock=rockFiltered(uDoloLand,xz/ROCK_FACE_REPEAT,gx.xz/ROCK_FACE_REPEAT,gy.xz/ROCK_FACE_REPEAT,rockLayer,3.2);
  vec3 cliff=rockFiltered(uDoloLand,xz/ROCK_FACE_REPEAT,gx.xz/ROCK_FACE_REPEAT,gy.xz/ROCK_FACE_REPEAT,5.,3.2);
  #ifdef DOLO_LOCAL_ATLAS
  // Asphalt is already layer 16 of the local array. Identical pixels and UVs,
  // without allocating another fragment sampler for the same texture.
  vec3 pavement=groundSample(pavementUV,-gx.xz*244./487.68,-gy.xz*244./487.68,${L.asphalt}.0);
  #else
  vec3 pavement=texture2D(uDoloAsphalt,pavementUV).rgb;
  #endif
  vec3 n=normalize(vDoloNormal);
  float steep=1.-abs(n.y);
  float high=smoothstep(1780.,2490.,vDoloHeight);

  float broken=alpineNoise(xz/14.+point.y*.023);
  // Add broad, world-space variation only in the feather band. Keep the
  // fully rocky and fully vegetated interiors intact, even across tiles.
  if(uRockFeather&&mappedRock>.001&&mappedRock<.999){
    float edgeNoise=.7*broken+.3*alpineNoise(xz/5.);
    mappedRock=clamp(mappedRock+1.1*mappedRock*(1.-mappedRock)*edgeNoise,0.,1.);
  }
  // Mottled alpine turf and exposed schist/scree: coherent metre-scale
  // patches and increasing exposure on high, steep terrain. No new atlas.
  float turfPatch=.5+.26*sin(xz.x*.073+xz.y*.049)+.24*cos(xz.y*.117-xz.x*.041);
  float alpineScree=alpine*smoothstep(.57,.84,turfPatch+.36*steep+.17*broken+
    .20*smoothstep(2450.,3050.,vDoloHeight))*(.32+.40*smoothstep(.05,.4,steep));
  float exposedMapped=0.;
  for(int j=0;j<4;j++){
    if(rockFeatherGround(kinds[j]))exposedMapped+=weights[j]*mappedRock;
    else if(kinds[j]==land_quarry)exposedMapped+=weights[j];
  }
  vec3 axis=n*n;
  axis*=axis;
  axis=mix(vec3(0.,1.,0.),axis/dot(axis,vec3(1.)),smoothstep(.035,.18,steep)*(1.-smoothstep(230.,620.,distanceM)));
  // Share two side layers across the pasture, soil and stone blends.
  vec3 soil=slopeLayer(dirt,point,gx,gy,axis,1./2.54,3.);
  vec3 rockAxisWeight=rockProjectionWeights(n);
  vec3 face=rock*rockAxisWeight.y;
  if(rockAxisWeight.x>.001)face+=rockAxisWeight.x*rockFiltered(uDoloLand,point.zy/ROCK_FACE_REPEAT,gx.zy/ROCK_FACE_REPEAT,gy.zy/ROCK_FACE_REPEAT,rockLayer,3.2);
  if(rockAxisWeight.z>.001)face+=rockAxisWeight.z*rockFiltered(uDoloLand,point.xy/ROCK_FACE_REPEAT,gx.xy/ROCK_FACE_REPEAT,gy.xy/ROCK_FACE_REPEAT,rockLayer,3.2);
  float patches=.5+.24*sin(uv.x*.19634954)+.23*cos(uv.y*.13089969);
  vec3 pasture=mix(grass,lightGrass,.18+.23*patches);
  vec3 ground=mix(pasture,forest,zones.r);
  ground=mix(soil,ground,axis.y);
  float detail=dot(ground,vec3(.26,.65,.09));
  // These heights are derived before any satellite colour, snow or paint.
  float grassHeight=surfaceHeight(pasture,int(grassLayer));
  float soilHeight=surfaceHeight(soil,${L.dirt});
  float forestHeight=surfaceHeight(forest,${L.forest});
  float defaultHeight=mix(soilHeight,mix(grassHeight,forestHeight,zones.r),axis.y);
  vec3 meadow=mix(tint*(.42+detail*3.),ground*vec3(.83,.88,1.3),.52);
  meadow=mix(meadow,meadow*vec3(.55,.78,.62),zones.r);
  vec3 stone=uLocalGround?mix(face,cliff,.27*rockAxisWeight.y)*1.28:face*vec3(2.9,2.77,1.96)+mix(face,cliff,rockAxisWeight.y)*1.35;
  float outcrop=max(zones.g,smoothstep(.045,.43,steep+high*.18+.07*(patches-.5)));
  vec3 land=mix(meadow,stone,outcrop);

  float cliffWeight=mountainRockBlend(steep,broken);
  if(uIsland){
    // Aerial red channel is vegetation likelihood, green is measured tone.
    float photo=uHasZones?zones.g:.52;
    float shade=clamp(.46+1.06*photo,.53,1.28);
    float cover=smoothstep(.18,.84,zones.r+.23*broken)*(1.-smoothstep(.31,.6,steep));
    vec3 canopy=mix(vec3(.021,.046,.017),vec3(.093,.154,.034),clamp(.57+broken*.87+detail,0.,1.));
    land=mix(tint*(.46+2.7*detail),canopy,cover)*shade;
    cliffWeight*=1.-cover*.77;
  }
  float ridgeCliff=mountainRockBlend(steep,broken);
  vec3 sharedKarst=vec3(0.);
  float rockPhotoDetail=1.,rockReliefHeight=0.;
  float cliffLayer=uLocalGround&&rockLayer==4.&&high>.65?5.:rockLayer;
  if(max(max(cliffWeight,ridgeCliff),max(exposedMapped,alpineScree))>.001||steep>.045)
    sharedKarst=karst(point,n,uDoloLand,.51,cliffLayer,distanceM,gx,gy,rockPhotoDetail,rockReliefHeight);
  if(cliffWeight>.001){
    // Tone is separable from the costly rock-joint and noise calculations.
    float rockTone=uIsland&&uHasZones?zones.g:.57;
    vec3 limestone=sharedKarst*mix(.78,1.26,smoothstep(.15,.71,rockTone))/mix(.78,1.26,smoothstep(.15,.71,.51));
    land=mix(land,limestone,cliffWeight);
  }
  // Canvas RGB is premultiplied here to suppress dark fringes in road mipmaps.
  // Windblown sand over packed earth, with fine grains.
  vec3 pathSand=groundSample(xz/3.2,gx.xz/3.2,gy.xz/3.2,6.);
  // Older area coverage packs water in the blue channel.
  land=mix(land,vec3(.31,.245,.16)*clamp(.62+dot(pathSand,vec3(.81,1.485,.405))+.17*broken,.6,1.45),zones.b);
  vec3 roadCode=road.rgb/max(road.a,.001);
  // Palette codes share the minimap canvas. Select the most specific material.
  // The muted cycle-track code still resolves to asphalt for tyre physics.
  float cycleTrack=1.-smoothstep(.035,.105,length(roadCode-vec3(86.,49.,57.)/255.));
  float photoSide=float(textureSize(uDoloCover,0).x);
  vec2 photoUV=(vDoloUV*(photoSide-2.)+1.)/photoSide;
  vec4 photo=uSatellite?texture2D(uDoloCover,photoUV):vec4(0.);
  float photoFade=smoothstep(0.,2.,uTerrainClock-uPhotoStart);
  float roadStrength=0.;
  vec4 roadPhoto=photo;
  if(uSatellite&&road.a>.005)roadPhoto=blendedTilePhoto(uDoloCover,photoUV,photo,photoSide,roadStrength);
  float roadPhotoFade=photoFade*roadStrength;
  vec3 surface=pavement;
  float roadHeight=surfaceHeight(pavement,${L.asphalt});
  float slabHeight=0.;
  int pbrRoadLayer=${L.asphalt};
  float rutMask=0.,pathMask=1.,bikeTrace=0.,wearHeight=0.,asphaltCrackHeight=0.,singleTrackMask=0.,singleTrackHeight=0.;
  if(!uLocalGround){
  float gravel=smoothstep(.39,.48,road.r/max(road.a,.001));
  float grainPath=alpineNoise(xz*4.7);
  vec3 trail=mix(dirt,pathSand,.72+.15*broken)*vec3(1.05,.95,.81)*(.98+.23*grainPath);
  surface=mix(pavement*vec3(4.8,4.6,4.3),trail,gravel);
  float pavedArea=smoothstep(.57,.84,road.b/max(road.a,.001));
  surface=mix(surface,vec3(.323,.306,.273)*(.82+rock.r*3.),pavedArea);
  surface*=mix(vec3(1.),vec3(2.1,1.04,.98),cycleTrack);
  float isConcrete=1.-smoothstep(.055,.15,length(roadCode-vec3(154.,155.,157.)/255.));
  float isDirt=1.-smoothstep(.055,.15,length(roadCode-vec3(148.,112.,74.)/255.));
  float isSand=1.-smoothstep(.055,.15,length(roadCode-vec3(203.,169.,121.)/255.));
  float isWood=1.-smoothstep(.055,.15,length(roadCode-vec3(112.,86.,55.)/255.));
  float isGrass=1.-smoothstep(.055,.15,length(roadCode-vec3(105.,135.,45.)/255.));
  surface=mix(surface,vec3(.36,.35,.33)*(.83+rock.r*2.),isConcrete);
  surface=mix(surface,dirt*vec3(1.3,1.12,.94),isDirt);
  surface=mix(surface,pathSand*vec3(1.7,1.42,1.05),isSand);
  float boards=1.-smoothstep(.02,.07,abs(fract(xz.x*3.1)-.5));
  surface=mix(surface,vec3(.26,.17,.10)*(.74+.33*grainPath-.3*boards),isWood);
  surface=mix(surface,grass*vec3(1.07,1.05,.82),isGrass);
  roadHeight=mix(roadHeight,mix(soilHeight,surfaceHeight(pathSand,${L.sand}),.72),gravel);
  roadHeight=mix(roadHeight,soilHeight,isDirt);
  roadHeight=mix(roadHeight,surfaceHeight(pathSand,${L.sand}),isSand);
  roadHeight=mix(roadHeight,grassHeight,isGrass);
  }
  bool isTrack=false;
  bool naturalPath=false;
  vec3 pathSlabs=vec3(0.);
  float slabWeight=0.;
  int slabId=${L.slabs};
  if(uLocalGround && road.a>.005){
    // Blend *material contributions*, not byte IDs. In particular a slab
    // sidewalk and an asphalt road share a coverage mask, so alpha alone
    // cannot soften their internal boundary. The 2-pixel apron continues
    // the same interpolation across tile borders without another sampler.
    int materialCode=0;
    if(uRoadMaterialsPresent){
      vec2 texel=(vDoloUV-.5)*512.+roadSize*.5-.5;
      ivec2 ij=ivec2(floor(texel)),last=ivec2(int(roadSize)-1);
      vec2 f=fract(texel);
      ivec4 codes=ivec4(vec4(
        texelFetch(uRoadMaterials,clamp(ij,ivec2(0),last),0).r,
        texelFetch(uRoadMaterials,clamp(ij+ivec2(1,0),ivec2(0),last),0).r,
        texelFetch(uRoadMaterials,clamp(ij+ivec2(0,1),ivec2(0),last),0).r,
        texelFetch(uRoadMaterials,clamp(ij+ivec2(1),ivec2(0),last),0).r)*255.+.5);
      vec4 w=vec4(1.-f.x,f.x,1.-f.x,f.x)*vec4(1.-f.y,1.-f.y,f.y,f.y);
      int nearest=int(step(.5,f.x)+2.*step(.5,f.y));
      materialCode=codes[nearest];
      if(all(equal(codes,codes.xxxx))){
        int kind=materialCode%40-1;
        slabWeight=kind==${L.slabs}||kind==${L.concreteRoad}?1.:0.;
      }else{
      float total=0.,other=0.,bestSlab=0.;int otherCode=0;
      for(int k=0;k<4;k++){
        if(codes[k]==0)continue;
        total+=w[k];
        if(codes[k]%40==${L.slabs+1}||codes[k]%40==${L.concreteRoad+1}){
          slabWeight+=w[k];if(w[k]>bestSlab){bestSlab=w[k];slabId=codes[k]%40-1;}
        }
        else if(w[k]>other){other=w[k];otherCode=codes[k];}
      }
      slabWeight/=max(total,.0001);
      if(materialCode==0&&otherCode!=0)materialCode=otherCode;
      // Preserve the actual asphalt core and keep its condition/paint.
      // Only a narrow edge blends with the neighbouring slab material.
      if(slabWeight>0.&&otherCode!=0&&slabWeight<.999){
        materialCode=otherCode;slabWeight=smoothstep(.22,.88,slabWeight);
      }else if(slabWeight>0.&&otherCode==0){
        if(materialCode==0)for(int k=0;k<4;k++)if(codes[k]!=0)materialCode=codes[k];
        slabWeight=1.;
      }
      }
    }
    int id=materialCode%40-1,wear=materialCode/40;
    if(id==33||id==${NATURAL_PATH_MATERIAL}){
      isTrack=id==33;
      naturalPath=!isTrack;
      // Guard-band signed distance follows the real centerline through bends.
      // No new texture layer or additional terrain sampler is needed.
      if(uMarked){
        vec4 field=texture2D(uLanes,(vDoloUV*512.+1.)/514.);
        float d=dot(field.rg,vec2(65280.,255.))/4096.-8.;
        if(isTrack){
          float valid=smoothstep(.83,.90,field.a)*(1.-smoothstep(.92,.98,field.a));
          vec2 shape=vehicleWear(d,xz)*valid;
          rutMask=shape.x;wearHeight=shape.y;
        }else{
          float valid=smoothstep(.68,.80,field.a)*(1.-smoothstep(.82,.88,field.a));
          float pathWidth=clamp(field.b*255.*.2,.2,6.2);
          vec3 shape=bicycleWear(d,pathWidth,xz);
          pathMask=mix(1.,shape.x,valid);bikeTrace=shape.y*valid;wearHeight=shape.z*valid;
          vec3 single=grassSingleTrack(d,pathWidth,xz);singleTrackMask=single.x*valid;singleTrackHeight=single.z*valid;
        }
      }
    }else if(id>=0 && id<${repeatMetres.length}){
      float period=roadRepeat[id];
      surface=id>=17&&id<=20?gravelAlbedo(uDoloLand,xz,gx.xz,gy.xz,period,float(id)):groundSample(xz/period,gx.xz/period,gy.xz/period,float(id));
      roadHeight=surfaceHeight(surface,id);
      pbrRoadLayer=id;
      if(id==16)surface=asphaltFinish(uDoloLand,surface,xz,gx.xz,gy.xz,roadPhoto,roadPhotoFade,wear,distanceM,alpine,asphaltCrackHeight);
      else if(id>=17&&id<=20)surface=gravelColour(surface,roadPhoto,roadPhotoFade,float(id));
      if(id==${L.asphalt})surface*=mix(vec3(1.),vec3(1.9,.85,.77),cycleTrack);
    }else surface=asphaltFinish(uDoloLand,pavement,xz,gx.xz,gy.xz,roadPhoto,roadPhotoFade,0,distanceM,alpine,asphaltCrackHeight)*mix(vec3(1.),vec3(1.9,.85,.77),cycleTrack);
    if(slabWeight>.001&&id!=${L.slabs}&&id!=${L.concreteRoad}){
      float period=roadRepeat[slabId];
      vec3 slabs=groundSample(xz/period,gx.xz/period,gy.xz/period,float(slabId));
      slabHeight=surfaceHeight(slabs,slabId);
      roadHeight=mix(roadHeight,slabHeight,slabWeight);
      surface=mix(surface,slabs,slabWeight);pathSlabs=slabs;
    }
  }
  if(uMarked&&!isTrack&&!naturalPath&&road.a>.005){
    vec4 route=texture2D(uLanes,(vDoloUV*512.+1.)/514.);
    float d=abs(dot(route.rg,vec2(65280.,255.))/4096.-8.);
    float aa=clamp(fwidth(d)*.55,.006,.56);
    float lane=(1.-smoothstep(3.65-aa,3.65+aa,d))*smoothstep(.97,1.,route.a)*smoothstep(.5,.94,road.a);
    float packed=route.b*255.;
    float lanes=clamp(floor(packed/32.)+1.,1.,8.);
    float dash=smoothstep(14.,17.,mod(packed,32.));
    float stripe=abs(d-3.32);
    for(int k=1;k<8;k++){if(float(k)<lanes){float lateral=abs(-3.65+7.3*float(k)/lanes);stripe=min(stripe,abs(d-lateral)+(1.-dash));}}
    float paint=(1.-smoothstep(.066-aa,.075+aa,stripe))*min(1.,.095/aa);
    vec3 asphalt=mix(surface,vec3(.85,.82,.69),paint);
    surface=mix(surface,asphalt,lane*(1.-slabWeight));
    // The pavement mask alone owns coverage. Paint may only change colour.
  }
  // Match the background relief palette by the edge of the detailed terrain.
  vec3 ridge=reliefPalette(vDoloHeight,steep,uIsland);
  float distant=.96*smoothstep(430.,1700.,distanceM);
  // Match the distant terrain's actual palette and shading sequence. The
  // imported WoW textures contribute small-scale luminance and subtle chroma.
  vec3 originalRelief=mix(ridge,sharedKarst,ridgeCliff>.001?ridgeCliff:0.);
  vec4 forestSample=woodlandSample(point,n,distanceM);
  originalRelief=mix(originalRelief,forestSample.rgb,forestSample.a);
  vec3 woodland=mix(mix(land,ridge,distant),forestSample.rgb,forestSample.a);
  vec3 snowLand=uIsland?woodland:mix(woodland,land,zones.b);
  float chunkNoise=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  float chunkDetail=step(chunkNoise,uChunkDetail);
  float reliefBlend=renderRangeBlend(rangeM);
  // Mapped substrate has priority over the inferred alpine palette. Road
  // coverage is applied last so trails can still cross dunes or reed beds.
  float tone=clamp(.85+.9*detail+.24*broken,.58,1.4);
  // Interpolate material contributions, never the numerical class IDs.
  // Read each distinct material only once, including at a four-way corner.
  vec2 dx=gx.xz,dy=gy.xz;
  // Use the image's natural mip footprint, not an additional fixed four-metre blur.
  // At 100% the fine image supplies the full available imagery albedo.
  float groundStrength=0.;
  vec4 groundPhoto=photo;
  if(uSatellite)groundPhoto=blendedTilePhoto(uDoloCover,photoUV,photo,photoSide,groundStrength);
  float groundPhotoFade=photoFade*groundStrength;
  float valid=groundPhotoFade*satelliteSampleValid(groundPhoto);
  float presence=clamp((groundPhoto.a*255.-1.)/254.,0.,1.);
  float snowGround=0.,bedGround=0.,rockGround=0.,alpineTurfGround=0.,pathMudGround=0.,grassPathGround=0.;
  float beachWetWeight=0.,wrackWeight=0.;
  vec3 beachWetRGB=vec3(0.),wrackRGB=vec3(0.);
  vec3 blended=vec3(0.);
  float landHeight=0.,microDetail=0.;
  float microFade=(1.-smoothstep(20.,75.,distanceM))*chunkDetail*(1.-reliefBlend);
  bool microActive=uLocalGround&&microFade>.001&&(road.a<.999||naturalPath||isTrack);
  float fineGrassLayer=grassLayer==0.?${L.meadow}.0:grassLayer;
  #ifdef DOLO_PBR
    vec4 landPbr=vec4(0.);
  #endif
  for(int j=0;j<4;j++){
    if(weights[j]<=0.)continue;
    int kind=kinds[j];
    float weight=weights[j];
    for(int k=j+1;k<4;k++){
      if(kinds[k]==kind){weight+=weights[k];weights[k]=0.;}
    }
    // Rock is an overlay on the local natural substrate, not a hard
    // material replacement. The signed distance supplies its coverage.
    if(kind==land_rock)kind=0;
    vec3 materialColor=snowLand;
    float gravelDetail=0.;
    float materialHeight=defaultHeight;
    // Only the liquid mesh supplies water colour. The mapped polygon
    // includes exposed margins as well as submerged terrain.
    bool bed=kind==land_ocean||kind==land_water||kind==land_pool;
    bed=bed||(kind==land_sand&&wetness>.98&&vDoloHeight<-.04);
    if(bed)bedGround+=weight;
    if(kind==land_sand||kind==land_dune||bed){
      vec3 sand=groundSample(xz/3.6,dx/3.6,dy/3.6,6.);
      sand=slopeLayer(sand,point,gx,gy,axis,1./3.6,6.);
      float grain=dot(sand,vec3(.3,.55,.15));
      vec3 dry=kind==land_dune?vec3(.66,.48,.235):vec3(.69,.555,.34);
      // Moisture follows a scalloped coastline; no wet patches in inland deserts.
      float moisture=clamp(wetness,0.,1.);
      float wet=bed?1.:smoothstep(.025,.70,moisture);
      materialHeight=bed?0.:surfaceHeight(sand,${L.sand})*(1.-wet)*(1.-wet);
      float sandTone=clamp(.80+grain*.65+.12*broken,.76,1.26);
      materialColor=mix(dry,vec3(.31,.245,.16),wet)*sandTone;
      #ifdef DOLO_LOCAL_ATLAS
      if(textureSize(uDoloLand,0).z>${BEACH_WRACK_LAYER}){
        vec3 drySand=mix(dry,sand,.78);
        vec3 moistSand=drySand;
        if(wet>.001)moistSand=textureGrad(uDoloLand,vec3(xz/3.6,${WET_SAND_LAYER}.0),dx/3.6,dy/3.6).rgb;
        drySand*=.98+.09*broken;moistSand*=.98+.09*broken;
        materialColor=bed?moistSand:drySand;
        // Wetting and strand debris are local surface conditions, like road
        // paint: composite after satellite albedo so they survive a 100% blend.
        if((!bed||kind==land_ocean||kind==land_sand)&&wet>.001){
           beachWetWeight+=weight*wet;
           beachWetRGB+=weight*wet*moistSand*(1.-.19*smoothstep(.2,2.4,-vDoloHeight)*wet);
         }
        if(!bed&&moisture>.04&&moisture<.91&&vDoloHeight>.06&&vDoloHeight<6.&&steep<.25&&distanceM<125.){
          // Broken strandlines follow swash contours, not a rectilinear grid.
          float strand=smoothstep(.06,.21,moisture)*(1.-smoothstep(.36,.56,moisture))+
            .42*smoothstep(.59,.70,moisture)*(1.-smoothstep(.76,.90,moisture));
          float patches=smoothstep(.18,.79,.51+.23*sin(xz.x*.47+xz.y*.24)+.20*sin(xz.x*.17-xz.y*.32)+.09*broken);
          float strength=strand*mix(.46,1.,patches)*smoothstep(.06,.30,vDoloHeight)*(1.-smoothstep(.14,.25,steep))*(1.-smoothstep(40.,125.,distanceM));
          if(strength>.008){
            // Shells, wrack, and contact shade are baked into an alpha layer.
            // Use explicit derivatives inside the coast-only branch for smooth mips.
            vec4 wrack=textureGrad(uDoloLand,vec3(xz/1.8,${BEACH_WRACK_LAYER}.0),dx/1.8,dy/1.8);
            float opacity=weight*wrack.a*strength;
            wrackWeight+=opacity;wrackRGB+=opacity*wrack.rgb;
          }
        }
      }
      #endif
      materialColor*=1.-.19*smoothstep(.2,2.4,-vDoloHeight)*wet;
    }else if((kind>=land_wetland&&kind<=land_peat)||kind==land_reedbed){
      float hummock=.82*broken+.56*alpineNoise(xz*.41)+.22*alpineNoise(xz*2.6);
      hummock+=.41*alpineNoise(xz/39.);
      vec3 sedge=forest*vec3(.92,.91,.94)+vec3(.076,.064,.021);
      if(kind==land_saltmarsh||kind==land_reedbed)sedge+=vec3(.12,.068,.014);
      if(kind==land_swamp)sedge*=vec3(.45,.66,.68);
      vec3 peat=vec3(.072,.048,.03)+dirt*.18;
      float blades=kind==land_mud?0.:smoothstep(kind==land_peat?.03:-.24,.23,hummock+.16*detail);
      float pools=1.-smoothstep(-.44,-.19,hummock);
      materialColor=mix(mix(peat,sedge,blades)*tone,vec3(.052,.126,.132),pools*.89);
      materialHeight=mix(surfaceHeight(soil,${L.mud}),forestHeight,blades)*(1.-pools);
    }else if(kind==land_gravel||kind==land_quarry){
      materialColor=mix(stone,soil,kind==land_quarry?.45:.22)*1.22;
      if(kind==land_gravel&&uLocalGround){
        float period=roadRepeat[${L.gravel}];
        vec3 chips;
        chips=gravelAlbedo(uDoloLand,xz,dx,dy,period,${L.gravel}.0);
        if(microActive){
          float sharp=dot(chips,rockLuma),average=dot(textureLod(uDoloLand,vec3(.5,.5,${L.gravel}.0),5.).rgb,rockLuma);
          gravelDetail=clamp(pow((sharp+.006)/(average+.006),.90),.43,1.9)-1.;
        }
        materialHeight=surfaceHeight(chips,${L.gravel});
        materialColor=mix(materialColor,gravelColour(chips,groundPhoto,groundPhotoFade,${L.gravel}.0),.72);
      }else materialHeight=soilHeight;
    }else if(kind==land_ice||kind==land_snow||kind==land_salt){
      vec3 crust=kind==land_ice?vec3(.52,.72,.81):kind==land_snow?vec3(.85,.89,.93):vec3(.77,.71,.58);
      materialColor=uLocalGround&&kind==land_snow?groundSample(xz/4.,dx/4.,dy/4.,13.):crust*(.94+.14*broken+rock.r);
      materialHeight=kind==land_snow&&uLocalGround?surfaceHeight(materialColor,${L.snow}):0.;
    }else if(kind==land_farm||kind==land_orchard||kind==land_vineyard){
      vec3 crop=groundSample(xz/5.,dx/5.,dy/5.,7.);
      materialHeight=surfaceHeight(crop,${L.plowed});
      float rows=.5+.5*cos(dot(xz,vec2(1.86,.52)));
      vec3 leaf=mix(vec3(.124,.183,.042),vec3(.28,.225,.063),.5+broken);
      materialColor=mix(leaf,dirt*.78+crop,.17+.39*rows)*tone;
      if(uLocalGround){
        // Tall crops are actual alpha-cutout geometry near the rider; the
        // soil remains visible underneath. Only distant fields become colour.
        float cropType=fineCoverAt(vDoloUV).g*255.;
        vec3 farCrop=cropType>2.5&&cropType<3.5?textureGrad(uDoloLand,vec3(xz/5.,15.),dx/5.,dy/5.).rgb:
          cropType>1.5&&cropType<2.5?textureGrad(uDoloLand,vec3(xz/5.,14.),dx/5.,dy/5.).rgb:mix(crop,vec3(.11,.18,.042),.58+.18*rows);
        if(kind!=land_farm)farCrop=mix(crop,leaf,.48);
        materialColor=mix(crop,farCrop,smoothstep(150.,300.,distanceM))*tone;
      }
    }else if(kind==land_soil){materialColor=soil*tone;materialHeight=soilHeight;}
    else if(kind==land_paving){
      materialColor=uLocalGround?groundSample(xz/1.5,dx/1.5,dy/1.5,28.):vec3(.323,.306,.273)*(.82+rock.r*3.);
      materialHeight=surfaceHeight(materialColor,${L.slabs});
    }else if(kind==land_asphalt){
      materialColor=pavement*(uLocalGround?asphaltTint(groundPhoto,groundPhotoFade)*asphaltBaseLift:vec3(5.,4.9,4.7));
      materialHeight=surfaceHeight(pavement,${L.asphalt});
    }else if(kind==land_urban){materialColor=mix(vec3(.249,.219,.176)*tone,land,.22);materialHeight=soilHeight*.45;}
    else if(kind==land_grassPitch){
      materialColor=uLocalGround?groundSample(xz/3.,dx/3.,dy/3.,10.):pasture*vec3(.67,1.,1.);
      materialHeight=surfaceHeight(materialColor,${L.lawn});
    }else if(kind==land_heath||kind==land_meadow||kind==land_grass){
      float soilMix=kind==land_heath?.48:kind==land_meadow?.18:.04;
      materialColor=mix(mix(soil,pasture,axis.y)*vec3(.91,1.,1.15),soil,soilMix)*tone;
      materialHeight=mix(mix(soilHeight,grassHeight,axis.y),soilHeight,soilMix);
    }
    else if(!uHasZones&&(kind==land_wood||kind==land_scrub)){
      vec3 floorColour=uLocalGround&&kind==land_wood?mix(forest,groundSample(xz/3.,dx/3.,dy/3.,11.),.42):forest;
      materialHeight=surfaceHeight(floorColour,${L.forestDirt});
      materialColor=mix(floorColour*vec3(.82,1.,1.2)+vec3(.012,.036,.012),land,kind==land_scrub?.54:.19)*tone;
    }
    // Carry the grass and scrub patches beyond the near geometry.
    if(uIsland&&(kind==0||kind==land_scrub||kind==land_grass||kind==land_heath||kind==land_meadow)){
      float herbPatch=.5+.24*sin(.63*xz.x+.37*xz.y)+.26*cos(.38*xz.y-.21*xz.x);
      float green=mix(.31,presence,valid);
      float brush=smoothstep(.57,.98,.46+broken*.86+herbPatch*.26+green*.18);
      vec3 straw=mix(vec3(.335,.247,.086),vec3(.11,.145,.034),green);
      vec3 herbs=mix(straw,vec3(.061,.093,.021),brush)*tone;
      float strength=(1.-smoothstep(.15,.43,steep))*(1.-smoothstep(1850.,2170.,vDoloHeight));
      materialColor=mix(materialColor,herbs,strength*(.22+.33*herbPatch+.21*brush));
    }
    // Keep mapped land classes distinct. Harmonize vegetation with the
    // backdrop, leaving beach, inland water, snow, farm and roads intact.
    bool natural=kind==0||kind==land_grass||kind==land_meadow||kind==land_heath||kind==land_wood||kind==land_scrub||kind==land_rock;
    if(natural){
      float textureDetail=clamp(.65+2.6*detail,.66,1.42);
      vec3 sharedColour=originalRelief;
       // Land cover and actual canopy evidence beat generic slope-only rock.
       // Transition to rock on truly near-vertical faces, not a 30-degree forest.
       float tissue=(kind==land_wood||kind==land_scrub||kind==land_heath)?1.:
         kind==0?smoothstep(.28,.65,presence)*satelliteSampleValid(groundPhoto):0.;
       float planted=tissue*(1.-smoothstep(.42,.60,steep));
       if(planted>.001){
         vec3 vegetated=reliefPalette(vDoloHeight,min(steep,.08),uIsland);
         vegetated=mix(vegetated,kind==land_wood?forest:pasture,.38);
         sharedColour=mix(sharedColour,vegetated,planted);
         materialColor=mix(materialColor,vegetated,planted*.84);
       }
      if(uIsland&&kind!=land_rock){
        // A little local greenery on the Mediterranean dry-earth base.
        float vegetation=kind==land_wood?.67:kind==land_scrub?.39:kind==land_grass||kind==land_meadow?.48:.23;
        sharedColour=mix(sharedColour,reliefPalette(vDoloHeight,steep,false),vegetation);
      }
      vec3 textured=sharedColour*textureDetail;
      float chroma=kind==land_rock?.28:.19;
      textured=mix(textured,materialColor,chroma);
      // Do not wash out the high-altitude snow or rocky cliff contrast.
      float albedoStrength=(1.-smoothstep(2150.,2580.,vDoloHeight))*((kind==land_rock)?.55:1.);
      materialColor=mix(materialColor,textured,albedoStrength);
      materialColor=mix(sharedColour,materialColor,chunkDetail);
    }else if(!bed&&kind!=land_sand&&kind!=land_dune&&kind!=land_ice&&kind!=land_snow){
      // These classes keep their mapped colour while loading their detail.
      materialColor=mix(tint,materialColor,chunkDetail);
    }
    // Cover-aware rock relief: mapped rock/quarries, truly exposed steep soil
    // and severe natural faces. Retain the previous vegetated-slope rule.
    float photoVegetation=smoothstep(.24,.65,presence)*satelliteSampleValid(groundPhoto);
    float exposed=0.;
    if(kind==land_quarry)exposed=.82;
    else if(kind==0||kind==land_soil)exposed=smoothstep(.055,.38,steep+.045*broken)*(1.-.84*photoVegetation);
    else if(kind==land_grass||kind==land_meadow)exposed=smoothstep(.18,.56,steep+.045*broken)*(1.-.76*photoVegetation);
    else if(kind==land_wood||kind==land_scrub||kind==land_heath)exposed=smoothstep(.35,.68,steep+.035*broken);
    if(rockFeatherGround(kind))exposed=max(exposed,mappedRock);
    bool mountainTurf=kind==0||kind==land_grass||kind==land_meadow||kind==land_heath||kind==land_soil||kind==land_scrub;
    if(mountainTurf){
      exposed=max(exposed,alpineScree*(kind==land_scrub?.42:1.));
      alpineTurfGround+=weight*(1.-exposed)*alpine;
    }
    materialColor=mix(materialColor,sharedKarst,exposed*(.52+.38*chunkDetail));
    rockGround+=weight*exposed;
    if(!bed&&(kind==0||kind==land_grass||kind==land_meadow||kind==land_heath||kind==land_wood||kind==land_scrub||kind==land_soil))pathMudGround+=weight*(1.-exposed);
    if(kind==0||kind==land_grass||kind==land_meadow||kind==land_heath||kind==land_scrub||kind==land_grassPitch)grassPathGround+=weight*(1.-exposed);
    if(microActive&&!bed&&exposed<.999){
      float layer=-1.,period=2.54,strength=1.;
      if(kind==land_grass||kind==land_meadow||kind==land_heath){
        layer=fineGrassLayer;period=1.55;strength=kind==land_heath?.8:1.;
      }else if(kind==0){
        layer=fineGrassLayer;period=1.55;strength=mix(.55,1.,photoVegetation);
      }else if(kind==land_wood||kind==land_scrub){
        layer=${L.forest}.0;period=1.8;strength=.83;
      }else if(kind==land_grassPitch){
        layer=${L.lawn}.0;period=1.5;
      }else if(kind==land_soil){
        layer=${L.dirt}.0;strength=.65;
      }else if(kind==land_farm||kind==land_orchard||kind==land_vineyard){
        layer=${L.plowed}.0;period=5.;strength=.70;
      }else if(kind==land_gravel){
        layer=${L.gravel}.0;period=roadRepeat[${L.gravel}];strength=.85;
      }else if(kind==land_sand||kind==land_dune){
        layer=${L.sand}.0;period=3.6;strength=.48*(1.-smoothstep(.025,.70,wetness));
      }
      if(layer>=0.&&strength>.001){
        microDetail+=weight*(1.-exposed)*strength*(kind==land_gravel?gravelDetail:surfaceDetail(xz/period,dx/period,dy/period,layer));
      }
    }
    if(kind==land_wood||kind==land_scrub)materialHeight=mix(materialHeight,forestHeight,.55);
    landHeight+=weight*(bed?0.:materialHeight);
    #ifdef DOLO_PBR
    // Normally sample only one packed material. Mixed cover cells reuse the
    // existing class weights; opaque roads skip these land samples entirely.
    if(pbrActive&&(road.a<.999||naturalPath||isTrack)){
      vec4 pm=vec4(0.,0.,0.,.90);
      if(!bed&&exposed<.999){
        if(kind==land_gravel){
          float period=roadRepeat[${L.gravel}];
          pm=gravelPbr(xz,dx,dy,period,${L.gravel}.0);
        }else if(kind==land_sand||kind==land_dune){
          pm=pbrXZ(xz/3.6,dx/3.6,dy/3.6,${L.sand}.0,1.);
          float wet=smoothstep(.025,.70,wetness);
          pm.xyz*=(1.-wet)*(1.-wet);pm.w=mix(pm.w,.23,wet);
        }else if(kind==land_soil||kind==land_urban||kind==land_quarry){
          pm=pbrXZ(uv,ux,uy,${L.dirt}.0,-1.);
        }else if(kind==land_farm||kind==land_orchard||kind==land_vineyard){
          pm=pbrXZ(xz/5.,dx/5.,dy/5.,${L.plowed}.0,1.);
        }else if(kind==land_asphalt){
          pm=pbrXZ(pavementUV,-dx*244./487.68,-dy*244./487.68,${L.asphalt}.0,-1.);
        }else if(kind==land_paving){
          pm=pbrXZ(xz/1.5,dx/1.5,dy/1.5,${L.slabs}.0,1.);
        }else if(kind==land_grassPitch){
          pm=pbrXZ(xz/1.5,dx/1.5,dy/1.5,${L.lawn}.0,1.);
        }else if(kind==land_snow){
          pm=pbrXZ(xz/4.,dx/4.,dy/4.,${L.snow}.0,1.);
        }else if(kind==land_ice||kind==land_salt){
          pm=vec4(0.,0.,0.,kind==land_ice?.38:.88);
        }else if((kind>=land_wetland&&kind<=land_peat)||kind==land_reedbed){
          pm=pbrXZ(uv,ux,uy,kind==land_mud?${L.mud}.0:${L.forest}.0,-1.);
        }else if(kind==land_wood||kind==land_scrub||(kind==0&&zones.r>.45)){
          pm=pbrXZ(xz/1.8,dx/1.8,dy/1.8,${L.forest}.0,1.);
        }else {
          pm=uLocalGround?pbrXZ(xz/1.55,dx/1.55,dy/1.55,fineGrassLayer,1.):pbrXZ(uv,ux,uy,grassLayer,-1.);
        }
      }
      landPbr+=weight*(1.-exposed)*pm;
    }
    #endif
    // Only natural exposed ground can acquire inferred snow. Explicit
    // OSM ice and snow already select their own material above.
    if(kind==0||kind==land_rock||kind==land_gravel||kind==land_scrub||kind==land_heath||kind==land_grass||kind==land_meadow)snowGround+=weight;
    blended+=weight*materialColor;
    if(weight>=1.)break;
  }
  // Reconstruct material and snow first, then blend to photo albedo.
  snowLand=blended;
  float climate=snowClimate(point.y),snowOnRock=0.;
  if(climate>.001&&snowGround>.001){
    float evidence=vistaSnow(xz);
    // Valid local pixels supersede the overview, including a snow-free
    // observation. Blend back to the same atlas evidence at the mesh seam.
    float confidence=photoFade*smoothstep(0.,.0039,photo.a)*(1.-reliefBlend);
    if(uSatellite)evidence=mix(evidence,snowPhoto(photo.rgb),confidence);
    snowOnRock=clamp(evidence*climate,0.,1.);
    snowLand=alpineCover(snowLand,point,n,distanceM,evidence*climate*snowGround);
  }
  // Aerial imagery supplies the full macro albedo; material-scale luminance
  // is restored after the aerial blend, including at 100% imagery strength.
  // Missing pixels retain procedural ground; water beds and road paint remain
  // actual simulator materials rather than reproducing photographed water/cars.
  snowLand=mix(snowLand,satelliteTileLinear(groundPhoto.rgb),valid*(1.-bedGround));
  // Cross-fade AFTER mapped land, local imagery and snow. The destination
  // is the same palette, canopy, snow and rolling imagery as the relief.
  // The detailed mesh must remain opaque: the horizon is cut beneath it.
  if(reliefBlend>0.){
    vec3 relief=originalRelief;
    if(climate>.001)relief=alpineCover(relief,point,n,distanceM,climate*vistaSnow(xz));
    snowLand=mix(snowLand,relief,reliefBlend);
  }
  snowLand=mix(snowLand,vistaColour(snowLand,xz,rangeM,steep),1.-bedGround*(1.-reliefBlend));
  float closeRock=(1.-smoothstep(240.,500.,distanceM))*(1.-reliefBlend);
  float exposedDetail=rockGround*(1.-smoothstep(.18,.75,snowOnRock))*chunkDetail;
  snowLand*=mix(1.,rockPhotoDetail,exposedDetail*valid*closeRock*.85);
  snowLand*=1.+microDetail*microFade*(1.-snowOnRock);
  // The aerial image still sets the macro pattern; add a modest golden
  // alpine-cured turf bias in linear light without replacing its detail.
  snowLand*=mix(vec3(1.),vec3(1.24,1.10,.74),alpineTurfGround*(1.-snowOnRock)*(1.-reliefBlend));
  if(beachWetWeight>.001)snowLand=mix(snowLand,beachWetRGB/beachWetWeight,beachWetWeight*(1.-reliefBlend));
  if(wrackWeight>.001)snowLand=mix(snowLand,wrackRGB/wrackWeight,wrackWeight*(1.-reliefBlend));
  float sharpEdge=smoothstep(.29,.71,road.a);
  road.a=mix(sharpEdge,road.a,max(max(slabWeight,float(naturalPath||isTrack)),smoothstep(8.,45.,distanceM)));
  // Keep the road visible and rideable whilst its texture resolves.
  surface=mix(mix(vec3(.18,.17,.16),surface,.45),surface,chunkDetail);
  // Road replacement is limited to the worn tire channels and adjoining
  // hard surfaces. The unworn center and verge use the complete terrain
  // albedo, normal and roughness, not a second grass material.
  float availableGround=1.-bedGround;
  float grassyPath=naturalPath?clamp(grassPathGround,0.,1.)*(1.-snowOnRock):0.;
  float trackSoilWeight=grassyPath*singleTrackMask*road.a*(1.-slabWeight)*availableGround;
  float rutWeight=rutMask*(1.-slabWeight)*availableGround;
  float reliefRoad=naturalPath?road.a*slabWeight:isTrack?road.a*(rutWeight+slabWeight):road.a;
  vec3 rutMud=vec3(0.);
  if(isTrack&&rutWeight>.001){
    rutMud=groundSample(xz/1.8,dx/1.8,dy/1.8,${L.mud}.0);
    roadHeight=surfaceHeight(rutMud,${L.mud});
  }
  // The virtual rut heightmap is independent of the PBR material lookup:
  // depressions, shallow displaced edges and longitudinal variation work
  // with either normal-map mode, without moving the bicycle or mesh.
  if(isTrack||naturalPath||(pbrRoadLayer==${L.asphalt}&&road.a>.005)){
    wearBumpHeight=(isTrack||naturalPath?mix(wearHeight,singleTrackHeight,grassyPath)*availableGround:asphaltCrackHeight)*road.a*(1.-slabWeight);
    wearBumpStrength=uGroundRelief*chunkDetail*(1.-reliefBlend)*(1.-smoothstep(18.,65.,distanceM));
    #ifdef DOLO_PBR
      if(pbrAvailable)wearBumpStrength=uGroundRelief*chunkDetail*(1.-reliefBlend)*groundPbrFade(distanceM)*min(2.,uPbrNormalStrength);
    #endif
  }
  rockBumpHeight=rockReliefHeight;
  rockBumpStrength=exposedDetail*(1.-smoothstep(18.,65.,distanceM))*(1.-reliefBlend)*(1.-reliefRoad);
  // Keep the swash-zone sheen continuous across sea level, then let the
  // water surface dominate over deeper sand. Inland beds do not get sheen.
  wetSandGloss=smoothstep(.35,.92,beachWetWeight)*(1.-reliefRoad)*(1.-.7*wrackWeight)*(1.-reliefBlend)*(1.-smoothstep(80.,160.,distanceM))*(1.-smoothstep(.10,.85,max(0.,-vDoloHeight)));
  float compact=naturalPath?road.a*mix(clamp(pathMask*.7+bikeTrace*.3,0.,1.),singleTrackMask,grassyPath)*(1.-slabWeight)*availableGround:0.;
  groundBumpHeight=isTrack?landHeight*(1.-reliefRoad)+road.a*(rutWeight*roadHeight+slabWeight*slabHeight):
    mix(mix(landHeight,soilHeight,trackSoilWeight)*(1.-.36*compact),naturalPath?slabHeight:roadHeight,reliefRoad);
  float reliefLand=(1.-rockGround)*(1.-snowOnRock)*(1.-bedGround);
  float edgeSoft=1.-.65*(1.-abs(2.*reliefRoad-1.));
  groundBumpStrength=uGroundRelief*chunkDetail*(1.-reliefBlend)*(1.-smoothstep(18.,60.,distanceM))*
    mix(reliefLand,1.,reliefRoad)*edgeSoft;
  #ifdef DOLO_PBR
  if(pbrAvailable){rockBumpStrength=0.;groundBumpStrength=0.;}
  if(pbrActive){
    float pbrFade=uGroundRelief*chunkDetail*(1.-reliefBlend)*(groundPbrFade(distanceM));
    if(rockGround>.001&&reliefRoad<.999){
      // Use exactly the larger-scale rock projection, not the old tiny UVs.
      vec4 rockPbr=pbrTriplanar(point,gx,gy,rockAxisWeight,ROCK_FACE_REPEAT,cliffLayer);
      landPbr+=rockGround*rockPbr;
    }
    vec4 roadPbr=vec4(0.,0.,0.,.86);
    if(reliefRoad>.001){
      if(naturalPath){
        float period=roadRepeat[slabId];
        roadPbr=pbrXZ(xz/period,dx/period,dy/period,float(slabId),1.);
      }else if(isTrack){
        float blendSlab=slabWeight/max(.0001,rutWeight+slabWeight);
        roadPbr=pbrXZ(xz/1.8,dx/1.8,dy/1.8,${L.mud}.0,1.);
        if(blendSlab>.001){
          float period=roadRepeat[slabId];
          roadPbr=mix(roadPbr,pbrXZ(xz/period,dx/period,dy/period,float(slabId),1.),blendSlab);
        }
      }else {
        float period=roadRepeat[pbrRoadLayer];
        roadPbr=pbrRoadLayer>=17&&pbrRoadLayer<=20?gravelPbr(xz,dx,dy,period,float(pbrRoadLayer)):pbrXZ(xz/period,dx/period,dy/period,float(pbrRoadLayer),1.);
        if(slabWeight>.001&&pbrRoadLayer!=${L.slabs}&&pbrRoadLayer!=${L.concreteRoad}){
          period=roadRepeat[slabId];
          roadPbr=mix(roadPbr,pbrXZ(xz/period,dx/period,dy/period,float(slabId),1.),slabWeight);
        }
      }
    }
    // Explicit sandy paths on wet beaches stay compact too.
    if(pbrRoadLayer==${L.sand}){float wet=smoothstep(.025,.70,wetness);roadPbr.xyz*=(1.-wet)*(1.-wet);roadPbr.w=mix(roadPbr.w,.23,wet);}
    // Inferred snow blankets rock normals, but never suppresses actual road
    // materials. Water remains the separate liquid surface.
    landPbr=mix(landPbr,vec4(0.,0.,0.,.86),snowOnRock);
    // Foot and bike traffic compacts the same terrain microstructure.
    if(trackSoilWeight>.001)landPbr=mix(landPbr,pbrXZ(uv,ux,uy,${L.dirt}.0,-1.),trackSoilWeight);
    landPbr.xyz*=1.-.42*compact;
    if(naturalPath)landPbr.w=mix(landPbr.w,landPbr.w*.86,compact);
    materialPbr=mix(landPbr,roadPbr,reliefRoad);
    materialPbrWeight=pbrFade*mix(1.-bedGround,1.,reliefRoad);
  }
  #endif
  // Darken the actual local material after all land/satellite/beach blending.
  // Use the soft coverage edge and keep any adjoining slabs.
  if(isTrack){
    // Retain original surface detail under the muddy abrasion. Tint the
    // traveled tire channels, leaving the center and edges exactly intact.
    vec3 abrasion=mix(snowLand*vec3(.69,.61,.53),rutMud,.38);
    surface=mix(mix(snowLand,abrasion,rutMask*availableGround),pathSlabs,slabWeight);
  }else if(naturalPath){
    // A worn foot/bike trace in grass, sand or dirt is not a new material.
    vec3 compacted=snowLand*(1.-.10*pathMask*availableGround);
    vec3 tireTint=mix(vec3(.67,.70,.73),vec3(.59,.49,.39),clamp(pathMudGround,0.,1.));
    vec3 oldWear=mix(compacted,compacted*tireTint,bikeTrace*availableGround);
    // Only the worn strip overlays the grass. The transparent shoulders return
    // the exact original ground (including satellite colour and blade detail).
    vec3 exposedSoil=mix(soil*vec3(3.0,2.77,2.15)*tone,snowLand,.06);
    vec3 singleWear=mix(snowLand,exposedSoil,singleTrackMask*availableGround);
    surface=mix(mix(oldWear,singleWear,grassyPath),pathSlabs,slabWeight);
  }
  return mix(snowLand,surface,road.a*(1.-distant)*(1.-reliefBlend));
}`;
const fallbackWetSandSky={value:['#477fb3','#618eb7','#a1b6c3','#bbc9c5','#c4d3c5'].map(c=>new T.Color(c))};
export function terrainMaterial(base,textures,roads,cover,east=0,north=0,lanes=null,mapped=null,pending=null,roadMaterials=null,grid=null){
  let material=base.clone();const enabled={value:true},detailVisibility={value:1};
  const photoStart={value:-10},photoUniform={value:cover},photoEnabled={value:cover?.image.width===66},photo=photoEnabled.value?cover:null;
  const groundRelief={value:1},pbrEnabled={value:1};
  if(gpuEnabled){const old=material;material=createGpuTerrain({base,textures,roads,cover,lanes,mapped,roadMaterials,grid,enabled,photoStart,photoUniform,photoEnabled,detailVisibility,groundRelief,pbrEnabled,east,north});old.dispose();}
  let regionalTexture=null;
  function releaseRegionalPhoto(){
    if(!regionalTexture)return;
    photoUniform.value=cover;regionalTexture.dispose();regionalTexture=null;
  }
  function setRegionalPhoto(data){
    releaseRegionalPhoto();
    const side=Math.sqrt(data.detailRGB.length/4);
    regionalTexture=new T.DataTexture(data.detailRGB,side,side);
    regionalTexture.magFilter=T.LinearFilter;regionalTexture.minFilter=T.LinearMipmapLinearFilter;regionalTexture.generateMipmaps=true;
    regionalTexture.needsUpdate=true;
    photoUniform.value=regionalTexture;photoEnabled.value=true;
    // Keep the coarse regional colour after the detail texture is evicted.
    if(photo){photo.userData.regional=true;photo.image.data=data.rgb;photo.needsUpdate=true;}
    photoStart.value=assetFadeClock.value-2;
  }
  material.addEventListener('dispose',releaseRegionalPhoto);
  if(pending)material.addEventListener('dispose',applyLateImagery(pending,cover,photoStart,assetFadeClock));
  registerGroundPbrMaterial(textures,material);
  if(!gpuEnabled)material.onBeforeCompile=shader=>{
    base.onBeforeCompile(shader);
    Object.assign(shader.uniforms,{
      ...canopyUniforms(textures),...vistaUniforms(textures),uTerrainClock:assetFadeClock,uPhotoStart:photoStart,uChunkDetail:detailVisibility,uSnowMinHeight:{value:snowMinHeight(grid?.latitude??textures.snowLatitude)},uTileOrigin:{value:new T.Vector2(east*.9144,north*.9144)},
      uWetSandSkyBands:textures.wetSandSkyBands??fallbackWetSandSky,uDoloLand:{value:textures.terrain},uDoloAsphalt:{value:textures.asphalt},uGroundRelief:groundRelief,uPbrEnabled:pbrEnabled,
      ...(textures.pbr?{uGroundPbr:groundPbrTextureUniform(textures),...groundPbrUniforms(textures)}:{}),
      uLocalGround:{value:!!textures.local},uGrassLayer:{value:textures.local?(["mediterranean","dry"].includes(vegetationClimate(grid?.latitude,grid?.longitude,textures.island))?L.dry:L.grass):0},
      uRoadMaterials:{value:roadMaterials??roads},uRoadMaterialsPresent:{value:!!roadMaterials},
      uIsland:{value:!!textures.island},uLanes:{value:lanes},uMarked:{value:Boolean(lanes)},
      uMapped:{value:mapped},uRockFeather:{value:!!grid?.rockFeather},uAlpineClimate:{value:alpineClimate(grid?.latitude??textures.snowLatitude)},uSatellite:photoEnabled,uHasZones:{value:!!cover&&cover.image.width!==66},uDoloRoads:{value:roads},uDoloCover:photoUniform,uDoloEnabled:enabled
    });
    shader.vertexShader='attribute vec2 terrainUV; varying float vGroundRange; varying vec2 vDoloUV; varying vec3 vDoloNormal; varying float vDoloHeight;\n'+shader.vertexShader
      .replace('#include <begin_vertex>','#include <begin_vertex>\nvGroundRange=length((modelMatrix*vec4(position,1.)).xz-cameraPosition.xz)*.9144; vDoloUV=terrainUV; vDoloNormal=normal; vDoloHeight=position.y*.9144;');
    shader.fragmentShader=(textures.pbr?'#define DOLO_PBR\n':'')+(textures.local?'#define DOLO_LOCAL_ATLAS\n':'')+(textures.canopy?'':'#define OMIT_CANOPY_MASK\n')+declarations+'\n'+shader.fragmentShader.replace('#include <color_fragment>',
      '#include <color_fragment>\nif(uDoloEnabled)diffuseColor.rgb=doloGround(diffuseColor.rgb,vGroundRange);')
      .replace('#include <normal_fragment_maps>',`
        #include <normal_fragment_maps>
        vec2 rockDH=vec2(dFdx(rockBumpHeight),dFdy(rockBumpHeight));
        normal=rockSurfaceNormal(-vViewPosition*.9144,normal,rockDH,rockBumpStrength);
        vec2 groundDH=vec2(dFdx(groundBumpHeight),dFdy(groundBumpHeight));
        normal=rockSurfaceNormal(-vViewPosition*.9144,normal,groundDH,groundBumpStrength);
        vec2 wearDH=vec2(dFdx(wearBumpHeight),dFdy(wearBumpHeight));
        normal=rockSurfaceNormal(-vViewPosition*.9144,normal,wearDH,wearBumpStrength);
        #ifdef DOLO_PBR
          if(materialPbrWeight>.001){
            normal=applyGroundPbr(normal,materialPbr.xyz,materialPbrWeight);
            roughnessFactor=mix(roughnessFactor,clamp(materialPbr.w*uPbrRoughness,.15,1.),materialPbrWeight);
          }
        #endif
      `)
      .replace('#include <opaque_fragment>',`
        if(uDoloEnabled){
          vec2 absXZ=uTileOrigin-vDoloUV*487.68;
          float blend=renderRangeBlend(renderRangeDistance(absXZ));
          if(blend>0.){
            vec2 ridgeUV=absXZ-uRangeOrigin+vDoloHeight*vec2(.17,.65);
            vec3 crag=texture(uDoloLand,vec3(ridgeUV/88.5,4.)).rgb;
            vec3 shadowRock=texture(uDoloLand,vec3(ridgeUV.yx/215.,5.)).rgb;
            float grain=dot(crag,vec3(.3,.55,.15))*4.3+shadowRock.r*5.4;
            float reliefGrain=mix(clamp(.65+grain,.7,1.42),1.,max(smoothstep(.38,.7,diffuseColor.g),smoothstep(1000.,3600.,vGroundRange)));
            outgoingLight*=mix(1.,reliefGrain,blend);
          }
          if(wetSandGloss>.001){
            vec3 viewDir=normalize(vViewPosition);
            vec3 reflectionDir=inverseTransformDirection(reflect(-viewDir,normal),viewMatrix);
            float fresnel=.025+.24*pow(1.-clamp(dot(normal,viewDir),0.,1.),4.);
            vec3 sky=wetSandSky(degrees(asin(clamp(reflectionDir.y,-1.,1.))));
            outgoingLight=mix(outgoingLight,sky,wetSandGloss*fresnel);
          }
          outgoingLight=terrainLight(outgoingLight,vGroundRange);
        }
        #include <opaque_fragment>`);
  };
  // NodeMaterial's cache key includes the actual texture/uniform nodes. A
  // shared legacy GLSL key aliases the first tile's GPU bindings to every
  // other tile (including road and ecological masks).
  if(!gpuEnabled)material.customProgramCacheKey=()=> 'dolomites-ground-v31-natural-cover-blend-'+Number(!!textures.local)+'-'+Number(!!textures.canopy)+'-'+Number(!!textures.pbr);
  return {material,detailVisibility,groundRelief,pbrEnabled,photo,photoStart,photoUniform,photoEnabled,setRegionalPhoto,releaseRegionalPhoto,
    setEnabled(value){enabled.value=value;}};
}

