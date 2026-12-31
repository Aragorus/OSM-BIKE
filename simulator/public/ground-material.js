import {assetFadeClock} from './asset-fade.js?v=0.1.0-alpha.3-outland';
import * as THREE from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {decodeAsset} from './asset-decode.js?v=ride-balance1';
import {fetchAsset} from './assets.js?v=0.1.0-alpha.3-outland';
import {TexturePool} from './texture-pool.js?v=0.1.0-alpha.3-outland';
import {createSurfaceSampler} from './ride-surface.js?v=ground-parallax-safe1';

function matteGround(shader){
  shader.fragmentShader=shader.fragmentShader.replace('#include <lights_fragment_end>',`
    #include <lights_fragment_end>
    reflectedLight.directSpecular=vec3(0.0);
    reflectedLight.indirectSpecular=vec3(0.0);
  `);
}

export function createGroundMaterial(){
  const material=new THREE.MeshStandardMaterial({vertexColors:true,roughness:1,metalness:0,side:THREE.DoubleSide});
  material.onBeforeCompile=matteGround;
  material.customProgramCacheKey=()=> 'forever-ground-matte';
  return material;
}

const declarations=extended=>`
uniform highp sampler2DArray uGroundDiffuse;
uniform sampler2D uGroundAlpha;
uniform sampler2D uGroundIndices;
uniform sampler2D uGroundScales;
${extended?'uniform sampler2D uGroundAlphaExtra;uniform sampler2D uGroundIndicesExtra;uniform sampler2D uGroundScalesExtra;':''}
uniform bool uGroundEnabled;
uniform bool uGroundBigAlpha;
varying vec2 vTerrainUV;
vec3 sampleGround() {
  vec2 cell=clamp(vTerrainUV*16.0,vec2(0.0),vec2(15.99999));
  ivec2 chunk=ivec2(floor(cell));
  vec2 local=fract(cell);
  vec4 layers=floor(texelFetch(uGroundIndices,chunk,0)*255.0+0.5);
  vec4 scales=max(floor(texelFetch(uGroundScales,chunk,0)*255.0+0.5),vec4(1.0));
  vec2 blendUV=(vec2(chunk)*64.0+0.5+local*63.0)/1024.0;
  vec4 a=texture2D(uGroundAlpha,blendUV);
  vec2 uv=vTerrainUV*128.0;
  vec3 c0=texture(uGroundDiffuse,vec3(uv/scales.r,layers.r)).rgb;
  vec3 c1=texture(uGroundDiffuse,vec3(uv/scales.g,layers.g)).rgb;
  vec3 c2=texture(uGroundDiffuse,vec3(uv/scales.b,layers.b)).rgb;
  vec3 c3=texture(uGroundDiffuse,vec3(uv/scales.a,layers.a)).rgb;
  ${extended?`
  vec4 extraLayers=floor(texelFetch(uGroundIndicesExtra,chunk,0)*255.0+0.5);
  vec4 extraScales=max(floor(texelFetch(uGroundScalesExtra,chunk,0)*255.0+0.5),vec4(1.0));
  vec3 extraAlpha=texture2D(uGroundAlphaExtra,blendUV).rgb;
  vec3 c4=texture(uGroundDiffuse,vec3(uv/extraScales.r,extraLayers.r)).rgb;
  vec3 c5=texture(uGroundDiffuse,vec3(uv/extraScales.g,extraLayers.g)).rgb;
  vec3 c6=texture(uGroundDiffuse,vec3(uv/extraScales.b,extraLayers.b)).rgb;
  vec3 c7=texture(uGroundDiffuse,vec3(uv/extraScales.a,extraLayers.a)).rgb;
  if(uGroundBigAlpha){float base=max(0.0,1.0-dot(a,vec4(1.0))-dot(extraAlpha,vec3(1.0)));return(c0*base+c1*a.r+c2*a.g+c3*a.b+c4*a.a+c5*extraAlpha.r+c6*extraAlpha.g+c7*extraAlpha.b)/max(base+dot(a,vec4(1.0))+dot(extraAlpha,vec3(1.0)),0.00001);}
  return mix(mix(mix(mix(mix(mix(mix(c0,c1,a.r),c2,a.g),c3,a.b),c4,a.a),c5,extraAlpha.r),c6,extraAlpha.g),c7,extraAlpha.b);
  `:`
  if(uGroundBigAlpha){
    vec4 weights=vec4(max(0.0,1.0-a.r-a.g-a.b),a.rgb);
    return (c0*weights.r+c1*weights.g+c2*weights.b+c3*weights.a)/max(dot(weights,vec4(1.0)),0.00001);
  }
  return mix(mix(mix(c0,c1,a.r),c2,a.g),c3,a.b);
  `}
}
`;

function dataTexture(data,width,height,linear=false){const t=new THREE.DataTexture(data,width,height,THREE.RGBAFormat);t.magFilter=t.minFilter=linear?THREE.LinearFilter:THREE.NearestFilter;t.generateMipmaps=false;t.flipY=false;t.needsUpdate=true;return t;}
async function fetchBytes(url,signal){const r=await fetchAsset(url,signal);if(!r.ok)throw Error(`Ground texture request failed (${r.status})`);return r.arrayBuffer();}

class GroundTextureBank{
  constructor(renderer,manifest,assetPack=null){
    this.assetPack=assetPack;
    this.manifest=manifest;this.controller=new AbortController();this.promises=new Map();this.loaded=new Set();this.active=0;this.waiting=[];
    this.files=new Map([...manifest.textures,...manifest.extraGroundTextures||[]].map(t=>[t.fileDataID,t]));
    const maxLayers=renderer.isWebGPURenderer?renderer.backend.device.limits.maxTextureArrayLayers:renderer.getContext().getParameter(renderer.getContext().MAX_ARRAY_TEXTURE_LAYERS);const capacity=Math.min(255,maxLayers-1);
    this.pool=new TexturePool(capacity,id=>{this.promises.delete(id);this.loaded.delete(id);});this.layerIndices=this.pool.indices;this.size=256;
    const pixels=new Uint8Array(this.size*this.size*4*(capacity+1));pixels.fill(255,0,this.size*this.size*4);
    this.diffuse=new THREE.DataArrayTexture(pixels,this.size,this.size,capacity+1);
    this.diffuse.colorSpace=THREE.SRGBColorSpace;this.diffuse.wrapS=this.diffuse.wrapT=THREE.RepeatWrapping;
    this.diffuse.magFilter=THREE.LinearFilter;this.diffuse.minFilter=THREE.LinearMipmapLinearFilter;this.diffuse.generateMipmaps=true;
    this.diffuse.anisotropy=renderer.isWebGPURenderer?4:Math.min(8,renderer.capabilities.getMaxAnisotropy());this.diffuse.needsUpdate=true;
  }
  get bytes(){return this.diffuse.image.data.byteLength;}
  ensure(id){
    if(this.promises.has(id))return this.promises.get(id);
    this.pool.setLoading(id,true);const promise=this.loadLayer(id).catch(e=>{this.promises.delete(id);throw e;}).finally(()=>this.pool.setLoading(id,false));this.promises.set(id,promise);return promise;
  }
  async loadLayer(id){
    if(this.active>=3)await new Promise(resolve=>this.waiting.push(resolve));this.active++;
    try{
      this.controller.signal.throwIfAborted();if(!this.files.has(id))throw Error('Texture is outside the Classic tileset');
      let raw;if(this.assetPack)raw=await fetchBytes(this.assetPack.assetUrl(id),this.controller.signal);else if(this.files.get(id).objectRelay){const r=await fetchAsset(`/api/object/${id}`,this.controller.signal);if(!r.ok)throw Error('Native ground texture HTTP '+r.status);raw=await r.arrayBuffer();}else raw=await fetchBytes(`/api/texture/${id}`,this.controller.signal);
      const image=await decodeAsset('blp',[raw,{maxSize:this.size,resize:this.size}],{signal:this.controller.signal}),layer=this.layerIndices.get(id),base=layer*this.size*this.size*4;
      const target=this.diffuse.image.data;
      if(image.width===this.size&&image.height===this.size)target.set(image.data,base);
      else for(let y=0;y<this.size;y++)for(let x=0;x<this.size;x++){const p=(Math.floor(y*image.height/this.size)*image.width+Math.floor(x*image.width/this.size))*4;target.set(image.data.subarray(p,p+4),base+(y*this.size+x)*4);}
      this.diffuse.addLayerUpdate(layer);this.diffuse.needsUpdate=true;this.loaded.add(id);
    }finally{this.active--;this.waiting.shift()?.();}
  }
  async prepareTile(file,terrain,baseMaterial,signal,data){
    const ids=new Set(data.chunks.flatMap(c=>c.layers.map(l=>l.fileDataID))),release=this.pool.acquire(ids);
    try{await Promise.all([...ids].map(id=>this.ensure(id)));signal.throwIfAborted();
    const atlas=await decodeAsset('blend-atlas',[{chunks:terrain.chunks.map(({east,north,flags})=>({east,north,flags}))},data,this.layerIndices],{signal}),alpha=dataTexture(atlas.alpha,1024,1024,true),indices=dataTexture(atlas.indices,16,16),scales=dataTexture(atlas.scales,16,16),extended=Boolean(atlas.alphaExtra),extra=extended?{uGroundAlphaExtra:{value:dataTexture(atlas.alphaExtra,1024,1024,true)},uGroundIndicesExtra:{value:dataTexture(atlas.indicesExtra,16,16)},uGroundScalesExtra:{value:dataTexture(atlas.scalesExtra,16,16)}}:{};
    const material=baseMaterial.clone(),enabled={value:true},big=data.big,textureStart={value:assetFadeClock.value};
    material.onBeforeCompile=shader=>{
      matteGround(shader);
      Object.assign(shader.uniforms,extra,{uGroundDiffuse:{value:this.diffuse},uGroundAlpha:{value:alpha},uGroundIndices:{value:indices},uGroundScales:{value:scales},uGroundEnabled:enabled,uGroundBigAlpha:{value:big},uGroundTextureClock:assetFadeClock,uGroundTextureStart:textureStart});
      shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nattribute vec2 terrainUV;\nvarying vec2 vTerrainUV;').replace('#include <begin_vertex>','#include <begin_vertex>\nvTerrainUV=terrainUV;');
      shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nuniform float uGroundTextureClock;uniform float uGroundTextureStart;\n'+declarations(extended)).replace('#include <color_fragment>','#include <color_fragment>\nif(uGroundEnabled){float textureT=clamp((uGroundTextureClock-uGroundTextureStart)/1.5,0.0,1.0);textureT=textureT*textureT*(3.0-2.0*textureT);diffuseColor.rgb=mix(diffuseColor.rgb,sampleGround(),textureT);}');
    };
    material.customProgramCacheKey=()=> 'forever-ground-splat-matte-texture-fade-'+Number(extended);
    return{material,rollingAt:createSurfaceSampler(atlas,data,this.files,terrain,this.manifest),bytes:atlas.alpha.byteLength+atlas.indices.byteLength+atlas.scales.byteLength+(extended?atlas.alphaExtra.byteLength+2048:0)+4096,setEnabled:value=>enabled.value=value,dispose:()=>{release();material.dispose();alpha.dispose();indices.dispose();scales.dispose();for(const item of Object.values(extra))item.value.dispose();}};
    }catch(error){release();throw error;}
  }
  dispose(){this.controller.abort();this.diffuse.dispose();}
}

// More tiles can reference more than one GPU array's worth of diffuse images.
// Each tile stays in one bank; live layer indices are never evicted underneath it.
export class GroundTextures{
 constructor(renderer,manifest,assetPack=null){Object.assign(this,{renderer,manifest,assetPack});this.banks=[];this.disposed=false;}
 get bytes(){return this.banks.reduce((sum,bank)=>sum+bank.bytes,0);}
 async prepareTile(file,terrain,baseMaterial,signal){
  const data=await decodeAsset('terrain-texture',[await fetchBytes(this.assetPack?.assetUrl(file.texture.fileDataID)??`/api/terrain-texture/${file.mapId??1}/${file.x}/${file.y}`,signal),file.terrainFlags??this.manifest.terrainFlags,file.texture.diffuseIDs],{signal});
  signal.throwIfAborted();if(this.disposed)throw new DOMException('Ground textures disposed','AbortError');
  const ids=new Set(data.chunks.flatMap(c=>c.layers.map(l=>l.fileDataID)));
  let bank=this.banks.filter(bank=>bank.pool.canAcquire(ids)).sort((a,b)=>[...ids].filter(id=>b.pool.entries.has(id)).length-[...ids].filter(id=>a.pool.entries.has(id)).length)[0];
  if(!bank){bank=new GroundTextureBank(this.renderer,this.manifest,this.assetPack);this.banks.push(bank);}
  return bank.prepareTile(file,terrain,baseMaterial,signal,data);
 }
 dispose(){this.disposed=true;for(const bank of this.banks)bank.dispose();this.banks=[];}
}
