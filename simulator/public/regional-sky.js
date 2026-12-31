import {weatherTransitionAmount} from './stream-fog.js?v=0.1.0-alpha.3-outland';
import * as THREE from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {twilightShader} from './sky-twilight.js?v=0.1.0-alpha.3-outland';
import {fetchAsset} from './assets.js?v=0.1.0-alpha.3-outland';
import {decodeAsset} from './asset-decode.js?v=ride-balance1';
import {parseM2Info} from './object-formats.js?v=0.1.0-alpha.3-outland';
import {HORIZON_HAZE_GLSL} from './horizon-haze.js?v=0.1.0-alpha.3-outland';

async function regionalAsset(files,id,signal,read){
  if(!files[id])throw Error('Skybox dependency is outside the Forever catalog: '+id);
  const response=await fetchAsset(read?read(id):'/api/sky/regional/'+id,signal);
  if(!response.ok)throw Error('Skybox asset '+id+': HTTP '+response.status);
  const bytes=await response.arrayBuffer();
  if(bytes.byteLength>files[id].maxBytes)throw Error('Oversized skybox asset: '+id);
  const magic=String.fromCharCode(...new Uint8Array(bytes,0,Math.min(4,bytes.byteLength)));
  return magic==='BLTE'?decodeAsset('blte',[bytes,files[id].maxBytes],{signal}):bytes;
}

const modelVertex=`
  varying vec2 cloudUV;
  varying vec3 cloudDirection;
  void main(){
    cloudUV=uv;
    cloudDirection=position;
    vec4 clip=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.0);
    gl_Position=clip.xyww;
  }`;

const modelFragment=`
  uniform sampler2D dayMap;
  uniform sampler2D twilightMap;
  uniform sampler2D nightMap;
  uniform vec3 skyTime;
  uniform float zoneWeight;
  uniform vec3 moonDirection;
  uniform float moonVisibility;
  varying vec2 cloudUV;
  varying vec3 cloudDirection;
  ${twilightShader}
  ${HORIZON_HAZE_GLSL}
  void main(){
    vec4 day=texture2D(dayMap,cloudUV);
    vec4 twilight=texture2D(twilightMap,cloudUV);
    vec4 night=texture2D(nightMap,cloudUV);
    vec3 alpha=vec3(day.a,twilight.a,night.a)*skyTime;
    float coverage=alpha.x+alpha.y+alpha.z;
    vec3 color=(day.rgb*alpha.x+twilight.rgb*alpha.y+night.rgb*alpha.z)/max(coverage,0.0001);
    float moonFacing=dot(normalize(cloudDirection),moonDirection);
    float inMoonlight=smoothstep(0.988,0.999,moonFacing)*moonVisibility;
    float opacity=mix(coverage,max(coverage,smoothstep(0.025,0.22,coverage)),inMoonlight);
    // Both alpha and additive native layers disappear into the already-hazed
    // backdrop. Adding the fog color here would brighten additive layers twice.
    gl_FragColor=vec4(color*twilightLight(normalize(cloudDirection)),opacity*zoneWeight*(1.0-horizonHazeWeight(cloudDirection)));
    #include <colorspace_fragment>
  }`;

// Transparent sky layers render after opaque geometry. Their far-plane depth
// must be tested so mountains, buildings and foliage still occlude the sky.
export function createRegionalSkyMaterial(uniforms,blending=THREE.NormalBlending){
  return new THREE.ShaderMaterial({
    uniforms,vertexShader:modelVertex,fragmentShader:modelFragment,
    side:THREE.DoubleSide,forceSinglePass:true,transparent:true,
    depthWrite:false,depthTest:true,toneMapped:false,blending
  });
}

async function loadSkyModel(files,id,signal,time,moon,source){
  const raw=await regionalAsset(files,id,signal,source?.assetUrl),info=parseM2Info(raw);
  if(files[id].dynamic){
    const ids=[...info.skins,...info.textures].filter(Boolean);
    for(const file of ids)files[file]??={maxBytes:8*1024*1024};
    source?.register(ids);
  }
  const model=await decodeAsset('m2',[raw,await regionalAsset(files,info.skins[0],signal,source?.assetUrl)],{signal});
  const firstTextures=[...new Set(model.batches.map(batch=>batch.texture))];
  // Forever's regional cloud batches point at the first texture of a
  // day, twilight and night set. Some sets share an image with other skyboxes.
  const textureIDs=new Set(firstTextures.flatMap(index=>info.textures.slice(index,index+(source?.nativeTextures?1:3))));
  const images=new Map(await Promise.all([...textureIDs].map(async file=>[
    file,await decodeAsset('blp',[await regionalAsset(files,file,signal,source?.assetUrl)],{signal})
  ])));
  signal.throwIfAborted();
  const textures=new Map();
  for(const [file,image] of images){
    const map=new THREE.DataTexture(image.data,image.width,image.height,THREE.RGBAFormat);
    map.colorSpace=THREE.SRGBColorSpace;
    map.wrapS=map.wrapT=THREE.RepeatWrapping;
    map.magFilter=THREE.LinearFilter;
    map.minFilter=THREE.LinearMipmapLinearFilter;
    map.generateMipmaps=true;
    map.needsUpdate=true;
    textures.set(file,map);
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.BufferAttribute(model.positions,3));
  geometry.setAttribute('uv',new THREE.BufferAttribute(model.uvs,2));
  geometry.setIndex(new THREE.BufferAttribute(model.indices,1));
  const weight={value:0};
  const materials=firstTextures.map(index=>{
    const [day,twilight=day,night=twilight]=info.textures.slice(index,index+(source?.nativeTextures?1:3)).map(file=>textures.get(file));
    const blend=info.materials[model.batches.find(batch=>batch.texture===index)?.material]?.blend;
    return createRegionalSkyMaterial({dayMap:{value:day},twilightMap:{value:twilight},nightMap:{value:night},skyTime:time,zoneWeight:weight,...moon},
      source?.nativeTextures&&[3,4].includes(blend)?THREE.AdditiveBlending:THREE.NormalBlending);
  });
  for(const batch of model.batches)geometry.addGroup(batch.first,batch.count,firstTextures.indexOf(batch.texture));
  const mesh=new THREE.Mesh(geometry,materials);
  mesh.name='Forever regional skybox '+id;
  mesh.renderOrder=-999;
  mesh.frustumCulled=false;
  mesh.visible=false;
  return {mesh,weight,bytes:model.positions.byteLength+model.uvs.byteLength+model.indices.byteLength+
    [...images.values()].reduce((sum,image)=>sum+image.data.byteLength,0),
    dispose(){geometry.dispose();for(const material of materials)material.dispose();for(const texture of textures.values())texture.dispose();}
  };
}

export class RegionalSky{
  constructor(scene,signal,moon){
    this.scene=scene;
    this.signal=signal;
    this.moon=moon;
    this.time={value:new THREE.Vector3()};
    this.models=new Map();this.cacheLimit=4;this.cacheBytes=32*1024*1024;this.cacheClock=0;
  }

  setFiles(files,source){if(this.files!==files){this.dispose();}this.files=files;this.source=source;}

  setLayers(layers,sunHeight){
    const day=THREE.MathUtils.smoothstep(sunHeight,.015,.18);
    const night=1-THREE.MathUtils.smoothstep(sunHeight,-.19,-.025);
    this.time.value.set(day,1-day-night,night);
    for(const record of this.models.values())record.target=0;
    for(const {file,weight} of layers){
      if(!this.files?.[file])continue;
      let record=this.models.get(file);
      if(!record||record.retryAt<=performance.now()){
        record={target:0,controller:new AbortController()};
        const cancel=()=>record.controller.abort();
        this.signal.addEventListener('abort',cancel,{once:true});record.cleanup=()=>this.signal.removeEventListener('abort',cancel);
        this.models.set(file,record);
        loadSkyModel(this.files,file,record.controller.signal,this.time,this.moon,this.source).then(model=>{
          if(this.signal.aborted||record.controller.signal.aborted||this.models.get(file)!==record){model.dispose();return;}
          record.model=model;
          this.scene.add(model.mesh);record.cleanup?.();
        }).catch(error=>{
          if(this.signal.aborted||record.controller.signal.aborted)return;
          console.warn('Regional skybox',file,error);
          record.retryAt=performance.now()+15000;record.cleanup?.();
        });
      }
      record.target=weight;record.lastUsed=++this.cacheClock;
    }
  }

  update(dt){
    let visible=0;const blend=weatherTransitionAmount(dt);
    for(const {model,target} of this.models.values()){
      if(!model)continue;
      const weight=model.weight;
      weight.value+=(target-weight.value)*blend;
      if(Math.abs(target-weight.value)<.001)weight.value=target;
      model.mesh.visible=weight.value>0;
      visible+=weight.value;
    }
    this.trimCache();
    return Math.min(1,visible);
  }

  trimCache(){
    // Active and fading layers are pinned. Only fully invisible layers can go.
    for(const [file,r]of this.models)if(!r.model&&!r.target){r.controller?.abort();r.cleanup?.();this.models.delete(file);}
    const idle=[...this.models.entries()].filter(([,r])=>r.model&&!r.target&&r.model.weight.value===0)
      .sort(([,a],[,b])=>(a.lastUsed||0)-(b.lastUsed||0));
    let bytes=this.bytes;
    for(const [file,record] of idle){
      if(this.models.size<=this.cacheLimit&&bytes<=this.cacheBytes)break;
      this.scene.remove(record.model.mesh);bytes-=record.model.bytes;record.model.dispose();this.models.delete(file);
    }
    for(const [file,r] of this.models)if(!r.model&&!r.target&&r.retryAt!==undefined)this.models.delete(file);
  }

  get bytes(){return [...this.models.values()].reduce((sum,record)=>sum+(record.model?.bytes||0),0);}

  dispose(){
    for(const {model,controller,cleanup} of this.models.values()){
      controller?.abort();cleanup?.();if(!model)continue;
      this.scene.remove(model.mesh);
      model.dispose();
    }
    this.models.clear();
  }
}
