import {evictHighTreeAtlas} from './tree-atlas-lifetime.js';
import {G,N,gpuEnabled} from './gpu-runtime.js';
import {createGpuTreeMesh,gpuTreeRendererReady} from './gpu-tree-generation.js';
import {nativeGpuTreeMaterial} from './gpu-tree-material.js';
import {compactWoodySize} from './plant-size.js?v=ground-parallax-safe1';
import {meshoptExperiment} from './meshopt-experiment.js?v=default2';
import {observedSpeciesBonus,localBiomeZone} from './ecology-data.js?v=regional-landscape1';
import * as T from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {procSpecies,procDirections} from './proctree-catalog.js';
import {procBlendVaryings,procBlendVertex,procBlendFragment,procBlendSample} from './proc-impostor-blend.js';
import {woodyMetadata} from './proctree-species-metadata.js';
import {METRES_PER_WORLD_UNIT as M} from './units.js';
import {TILE_SIZE} from './adt.js?v=river3';
import {Cover as C} from './earth-cover.js?v=ground-parallax-safe1';
import {treeClimate,treeForm,canopyTint} from './tree-habitat.js?v=regional-landscape1';
import {grassTint} from './ground-grass.js?v=ground-parallax-safe1';
import {splitGrass} from './grass-assets.js';
import {procCacheMiB} from './proctree-cache-policy.js';
import {downsampleProcAtlas,PROC_FAR_ATLAS_SIZE} from './proctree-atlas-resolution.js';
export {downsampleProcAtlas,PROC_FAR_ATLAS_SIZE} from './proctree-atlas-resolution.js';
import {procRegion,habitatScore,procLocalTags} from './proctree-habitats.js';
import {coniferForm,broadleafForm} from './tree-species.js';
import {forestTreeSite} from './forest-stands.js?v=building-gen1';
import {treeVariation} from './tree-variation.js';
import {streamingForest,forestDistance} from './proctree-forest-engine.js?v=perf-budget1';
export {procRegion} from './proctree-habitats.js';

// ProcTree geometry is baked to unit height. Restore the original species
// preset's metres for shrubs (instead of upscaling it to a generic tree site).
export function procShrubHeight(form,spec,meta,variation){
  if(meta?.heightKnown)return form.h;
  const native=Number(spec.height);
  const typical=Number.isFinite(native)&&native>0?native:1.2;
  // Tags that identify a species are not evidence of its actual age or size.
  // Respect the placement height instead of inflating small sites to 55% of
  // the largest adult specimen in the library.
  const compact=compactWoodySize(spec.name,typical);
  const limit=Math.min(compact?.height??Infinity,typical*1.08,spec.kind==='scrub'?1.1:1.55);
  return Math.max(.12,Math.min(limit,Math.min(form.h,typical)*variation.heightFactor));
}
// `spec.width` is measured on the unit-height baked mesh, not a metre value.
export function procShrubWidth(height,form,spec,meta,variation){
  const diameter=Math.max(.15,spec.width??1);
  if(meta?.crown>0)return meta.crown/diameter;
  const natural=height*(form.spread??1)*variation.widthFactor;
  if(meta?.heightKnown)return natural;
  const compact=compactWoodySize(spec.name,Number(spec.height));
  const prostrate=spec.traits?.some(t=>['prostrate','creeping','trailing'].includes(t));
  const cap=compact?.width??(prostrate?Math.min(1.25,height*4.5):Math.min(2.1,height*1.8));
  return Math.min(natural,cap/diameter);
}
const normalized=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[_-]/g,' ').toLowerCase().trim();
const byKind=new Map(),byName=new Map();
for(const species of procSpecies){
  Object.assign(species,woodyMetadata[species.name]??{});
  byName.set(normalized(species.name),species);byName.set(normalized(species.botanicalName),species);
  for(const kind of species.kinds){const list=byKind.get(kind)??[];list.push(species);byKind.set(kind,list);}
}
const forestSpecies={needleleaved:procSpecies.filter(s=>s.kind==='tree'&&s.tags?.includes('conifer')),broadleaved:procSpecies.filter(s=>s.kind==='tree'&&s.tags?.includes('broadleaf'))};
const hash=(x,z)=>{let n=Math.imul(Math.floor(x*7),73856093)^Math.imul(Math.floor(z*7),19349663);n=Math.imul(n^(n>>>16),0x7feb352d);return ((n^(n>>>15))>>>0)/4294967296;};
const paletteCache=new WeakMap();
// Exact OSM species overrides the geographic prior. For generic placement,
// use the existing climate/elevation classifier first, then catalog tags.
export function procSpeciesAt(kind,meta,grid,climate,x,z,cover=undefined,elevation=0){
  const label=normalized(meta?.species);let genusChoices=null;
  if(label){
    const exact=label.split(';').map(t=>byName.get(t.trim())).find(Boolean);if(exact)return exact;
    // Some orchard tags give the crop rather than the Latin species.
    const crops={apple:'Apple Tree',apples:'Apple Tree',almond:'Almond Tree',almonds:'Almond Tree',pear:'Pear Tree',pears:'Pear Tree',peaches:'Peach Tree',peach:'Peach Tree',lemon:'Lemon Tree',lemons:'Lemon Tree',olive:'Mediterranean Olive',olives:'Mediterranean Olive'};
    if(crops[label])return byName.get(normalized(crops[label]));
    const genus=label.replace(/\s+(spp?\.?)$/,'');
    genusChoices=procSpecies.filter(s=>normalized(s.botanicalName).startsWith(genus+' '));
    if(!genusChoices.length)genusChoices=null;
  }
  const leaf=meta?.leafType==='mixed'?(coniferForm(kind)?'needleleaved':broadleafForm(kind)?'broadleaved':undefined):meta?.leafType;
  const standPool=(coniferForm(kind)||broadleafForm(kind))&&kind!==13?forestSpecies[leaf]:undefined;
  const region=procRegion(grid.latitude,grid.longitude),zone=localBiomeZone(grid.ecoregion,climate.zone);
  const mountain=elevation>Math.max(800,(climate.limit??2200)*.69);
  const cacheKey=[kind,leaf,region,cover,zone,mountain,genusChoices?label:''].join('/');
  let cache=paletteCache.get(grid);if(!cache)paletteCache.set(grid,cache=new Map());
  let choices=cache.get(cacheKey);
  if(!choices){
    const local=procLocalTags(grid.latitude,grid.longitude);
    const scored=(genusChoices??standPool??byKind.get(kind)??[]).map(s=>[s,habitatScore(s,region,cover,zone,elevation,climate.limit,local)+observedSpeciesBonus(s,grid.flora)]).filter(([,n])=>Number.isFinite(n));
    const max=Math.max(...scored.map(([,n])=>n));
    // A strong subregional match can broaden a tagged stand's palette even
    // when the catalog describes a familiar tree's habitat as montane.
    choices=scored.filter(([s,n])=>n>=max-2||(standPool&&n>=max-5&&local.some(t=>s.regions?.includes(t)||s.nativeCountries?.includes(t)))).map(([s])=>s).sort((a,b)=>a.key.localeCompare(b.key));
    if(!choices.length&&genusChoices)choices=genusChoices; // A mapped genus is stronger than an inferred geographic prior.
    // Limit local palette breadth to a few species per growth form for batching.
    // Each geographic block selects a different deterministic subset.
    cache.set(cacheKey,choices);
  }
  if(!choices.length)return null;
  const poolSize=Math.min(5,choices.length),block=hash(Math.floor(x/2300),Math.floor(z/2300));
  const offset=Math.floor(block*choices.length),slot=Math.min(poolSize-1,Math.floor(hash(x/65,z/65)*poolSize));
  return choices[(offset+slot)%choices.length];
}

// 3D geometry is loaded only for species requested by inner tiles. The
// multi-view colour array is streamed independently and is shared by all LODs.
export function decodeProcModels(buffer){
  const h=new DataView(buffer);
  if(buffer.byteLength<4)throw Error('short ProcThreeTree model');
  const count=h.getUint32(0,true);
  if((count!==3&&count!==1)||buffer.byteLength<4+count*8)throw Error('invalid ProcThreeTree model');
  let offset=4+count*8;const models=[];
  try{
    for(let i=0;i<count;i++){
      const n=h.getUint32(4+i*8,true),indices=h.getUint32(8+i*8,true);
      if(!n||n>150000||!indices||indices%3)throw Error('invalid ProcThreeTree geometry');
      const read=(type,len)=>{const a=new type(buffer,offset,len);offset+=a.byteLength;return a;};
      const g=new T.BufferGeometry();
      g.setAttribute('position',new T.BufferAttribute(read(Float32Array,n*3),3));
      g.setAttribute('normal',new T.BufferAttribute(read(Float32Array,n*3),3));
      g.setAttribute('uv',new T.BufferAttribute(read(Float32Array,n*2),2));
      const colors=read(Uint8Array,n*3),parts=read(Uint8Array,n);
      g.setAttribute('color',gpuEnabled?new T.Float32BufferAttribute(Float32Array.from(colors,v=>v/255),3):new T.BufferAttribute(colors,3,true));
      g.setAttribute('procPart',gpuEnabled?new T.Float32BufferAttribute(parts,1):new T.BufferAttribute(parts,1));
      const ids=read(Uint32Array,indices);if(ids.some(v=>v>=n))throw Error('invalid ProcThreeTree index');
      g.setIndex(new T.BufferAttribute(n<65536?new Uint16Array(ids):ids,1));g.computeBoundingBox();g.computeBoundingSphere();models.push(g);
    }
    if(offset!==buffer.byteLength)throw Error('invalid ProcThreeTree length');
    return models;
  }catch(error){for(const g of models)g.dispose();throw error;}
}
function decodeAtlas(asset){
  const n=asset.size??128,depth=procDirections.length+2;
  if(![128,256,512].includes(n)||asset.rgba.byteLength!==n*n*4*depth)throw Error('invalid generated ProcThreeTree atlas');
  const texture=new T.DataArrayTexture(new Uint8Array(asset.rgba),n,n,depth);
  texture.colorSpace=T.SRGBColorSpace;texture.wrapS=texture.wrapT=T.RepeatWrapping;
  texture.generateMipmaps=true;texture.minFilter=T.LinearMipmapLinearFilter;texture.magFilter=T.NearestFilter;texture.needsUpdate=true;
  return texture;
}
// Lazy worker: PHP/static deployment does not require Node, WebGL or a generation API.
export function bakeClient(){
  const cacheMiB=procCacheMiB();
  let worker=null,request=null,seq=0;
  function stop(error){
    worker?.terminate();worker=null;
    if(request){const pending=request;request=null;clearTimeout(pending.timer);pending.reject(error);}
  }
  return {generate(spec){
    if(request)return Promise.reject(Error('Tree worker is busy'));
    return new Promise((resolve,reject)=>{
      try{
        if(!worker){
          worker=new Worker(new URL('./proctree-bake-worker.js?v=leaf-clusters1',import.meta.url),{type:'module'});
          worker.onmessage=({data})=>{
            if(!request||request.id!==data.id)return;
            const pending=request;request=null;clearTimeout(pending.timer);
            data.error?pending.reject(Error(data.error)):pending.resolve(data);
          };
          worker.onerror=e=>stop(Error(e.message||'Tree worker failed to load'));
          worker.onmessageerror=()=>stop(Error('Invalid tree worker response'));
        }
        const id=++seq,timer=setTimeout(()=>stop(Error('Tree generation timed out')),90000);
        request={id,resolve,reject,timer};worker.postMessage({id,name:spec.name,cacheMiB,mode:spec.mode??"tree",variant:spec.variant??0,compactHD:spec.compactHD===true});
      }catch(e){if(request)stop(e);else reject(e);}
    });
  },dispose(){stop(Error('Tree library disposed'));}};
}
// Only detailed geometry and the matching multi-angle impostor. Preserve
// the bit positions 0 and 3 for the shared instance/shadow bookkeeping.
export const procTreeTransition=Object.freeze({start:135,end:150});
// User-facing approximate displayed brightness. Albedo/lighting operate in
// linear space; a 0.6 linear gain would still display at roughly 0.78 sRGB.
// Gamma-compensate before lighting, so fog and shadow visibility stay intact.
export const PROC_IMPOSTOR_BRIGHTNESS=.6;
export const PROC_IMPOSTOR_LINEAR_GAIN=PROC_IMPOSTOR_BRIGHTNESS**2.2;
const {start:nearEnd,end:impostorStart}=procTreeTransition;
const bands=Object.freeze([[0,0,nearEnd,impostorStart],null,null,[nearEnd,impostorStart,1250,1650]]);
const shrubBand=[0,0,195,310];
export function procLODMask(distance,shrub=false,spriteOnly=false){
  if(shrub){if(spriteOnly)return distance<318?8:0;return (distance<=impostorStart+7?1:0)|(distance>=nearEnd-7&&distance<318?8:0);}
  if(spriteOnly)return distance<1658?8:0;
  let mask=0;
  for(const i of [0,3]){const [a,,,d]=bands[i];if(distance>=a-7&&distance<=d+7)mask|=1<<i;}
  return mask;
}
const vertexCommon='varying vec2 vProcUV; varying float vProcLayer;\n';
const billboard=`
  #include <begin_vertex>
  vec3 axisX=normalize(instanceMatrix[0].xyz),axisY=normalize(instanceMatrix[1].xyz),axisZ=normalize(instanceMatrix[2].xyz);
  vec3 center=(modelMatrix*instanceMatrix*vec4(0.,.5,0.,1.)).xyz;
  // Perspective views use the direction to the individual tree, not the
  // global camera heading. Directional shadow cameras remain orthographic.
  vec3 cameraRay=cameraPosition-center;
  bool procOrtho=abs(projectionMatrix[3][3])>.5;
  vec3 viewDir=(procOrtho||dot(cameraRay,cameraRay)<1e-8)?normalize(vec3(viewMatrix[0].z,viewMatrix[1].z,viewMatrix[2].z)):normalize(cameraRay);
  vec3 dir=normalize(vec3(dot(viewDir,axisX),dot(viewDir,axisY),dot(viewDir,axisZ)));
  // Ground riders often view a tall tree from below its centre. No lower
  // hemisphere was baked, so keep that card upright rather than stretching
  // the horizontal captures onto a steeply tilted plane.
  if(dir.y<0.){
    vec2 h=dir.xz;
    if(dot(h,h)>1e-10)dir=normalize(vec3(h.x,0.,h.y));
    else dir=vec3(0.,0.,1.);
  }
  procSelectViews(dir,vProcLayers,vProcWeights);
  vec3 flatRight=cross(vec3(0.,1.,0.),dir);
  vec3 right=dot(flatRight,flatRight)>1e-12?normalize(flatRight):vec3(1.,0.,0.);
  vec3 up=normalize(cross(dir,right));
  vec3 offset=right*(uv.x-.5)+up*(uv.y-.5);
  vProcUV0=procFrameUV(offset,vProcLayers.x);
  vProcUV1=procFrameUV(offset,vProcLayers.y);
  vProcUV2=procFrameUV(offset,vProcLayers.z);
  vec3 local=right*position.x+up*(position.y-.5);
  // Size the same model with its world-space crown spread, retaining the root
  // and height of every mapped OSM tree across LODs.
  transformed=vec3(local.x,local.y+.5,local.z);
`;
function attachProcShader(mat,texture,sprite,band,half,depth=false,managed=false,shadowDepth=null,radius=1){
  mat.onBeforeCompile=shader=>{
    shader.uniforms.uProcTex={value:texture};
    let begin=sprite?billboard:'#include <begin_vertex>\nvProcUV=uv;vProcLayer=procPart;';

    let prefix=sprite?procBlendVaryings+procBlendVertex:vertexCommon+'attribute float procPart;\n';
    // Both visual representations use exactly the same per-tree coverage.
    // A fully hidden representation has a degenerate triangle and no fragment
    // work. Shadow materials do not read this attribute at all.
    if(managed&&!depth){
      prefix+='attribute float procMeshWeight; varying float vProcMeshWeight;\n';
      begin+=`vProcMeshWeight=procMeshWeight;
        if(${sprite?'procMeshWeight>=1.':'procMeshWeight<=0.'})transformed=vec3(0.,.5,0.);`;
    }
    if(!depth){
      shader.uniforms.uProcBand=band.value?band:{value:new T.Vector4(...band)};
      prefix+='uniform vec4 uProcBand; varying vec2 vProcFade;\n';
      const distance=`float d=length((modelMatrix*instanceMatrix[3]).xz-cameraPosition.xz)*.9144;
      vProcFade=vec2(uProcBand.y<=uProcBand.x?1.:smoothstep(uProcBand.x,uProcBand.y,d),1.-smoothstep(uProcBand.z,uProcBand.w,d));`;
      if(sprite&&managed){
        begin=begin.replace('#include <begin_vertex>',`#include <begin_vertex>
          ${distance}
          vProcMeshWeight=procMeshWeight;
          if(vProcFade.y<=0.||procMeshWeight>=1.){
            transformed=vec3(0.,.5,0.);vProcUV0=vProcUV1=vProcUV2=vec2(0.);
            vProcLayers=vec3(2.);vProcWeights=vec3(1.,0.,0.);
          }else{`)+'}';
      }else begin+=distance;
    }
    if(shadowDepth){
      shader.uniforms.uProcShadowDepth={value:shadowDepth};
      shader.uniforms.uProcRadius={value:radius};
      prefix+='uniform float uProcRadius; varying vec3 vProcShadowDir,vProcShadowOffset; varying float vProcShadowSlope;\n';
      begin+=`vProcShadowDir=dir; vProcShadowOffset=2.*offset;
        vec4 procClipOffset=projectionMatrix*viewMatrix*modelMatrix*instanceMatrix*vec4(dir*uProcRadius,0.);
        vProcShadowSlope=procOrtho?.5*procClipOffset.z:0.;`;
    }
    shader.vertexShader=prefix+shader.vertexShader.replace('#include <begin_vertex>',begin);
    if(!depth&&sprite)shader.vertexShader=shader.vertexShader.replace('#include <defaultnormal_vertex>',
      'vec3 transformedNormal=normalize(mat3(viewMatrix)*vec3(0.,1.,0.04));');
    if(!depth&&!sprite)shader.vertexShader=shader.vertexShader.replace('#include <color_vertex>','#include <color_vertex>\nif(procPart<.5)vColor.xyz=color.xyz;');
    shader.fragmentShader='uniform highp sampler2DArray uProcTex;\n'+(sprite?procBlendVaryings+procBlendFragment:vertexCommon)+(depth?'':'varying vec2 vProcFade;\n')+shader.fragmentShader
      .replace('#include <map_fragment>',sprite?procBlendSample(depth):'vec4 procTex=texture(uProcTex,vec3(vProcUV,floor(vProcLayer+.5)));diffuseColor*=procTex;');
    if(shadowDepth){
      // Interpolate the nearest covered depth from the same three angular
      // captures as the silhouette. Reconstruct displacement along the
      // orthographic light ray and write both depth buffer and packed depth.
      shader.fragmentShader=`uniform highp sampler2DArray uProcShadowDepth;
        varying vec3 vProcShadowDir,vProcShadowOffset; varying float vProcShadowSlope;
        vec2 procShadowHit(vec2 uv,float layer,float weight){
          if(weight<=0.||any(lessThan(uv,vec2(0.)))||any(greaterThan(uv,vec2(1.))))return vec2(0.);
          float value=texture(uProcShadowDepth,vec3(clamp(uv,0.004,0.996),floor(layer+.5))).r;
          if(value<.001)return vec2(0.);
          float angle=layer<10.? (layer-2.)*.785398163397 : layer<14.? (layer-10.)*1.570796326795 : 0.;
          float se=layer<10.?0.:layer<14.? .707106781187:1.;
          float ce=layer<10.?1.:layer<14.? .707106781187:0.;
          vec3 axis=vec3(sin(angle)*ce,se,cos(angle)*ce);
          float hit=(2.*((value*255.-1.)/254.)-1.-dot(vProcShadowOffset,axis))/max(.35,dot(normalize(vProcShadowDir),axis));
          return vec2(clamp(hit,-1.,1.)*weight,weight);
        }\n`+shader.fragmentShader.replace('#if DEPTH_PACKING == 3200\n\t\tgl_FragColor',`vec2 procHit=procShadowHit(vProcUV0,vProcLayers.x,vProcWeights.x)+procShadowHit(vProcUV1,vProcLayers.y,vProcWeights.y)+procShadowHit(vProcUV2,vProcLayers.z,vProcWeights.z);
        if(procHit.y>0.)fragCoordZ=clamp(fragCoordZ+vProcShadowSlope*procHit.x/procHit.y,0.,1.);
        gl_FragDepth=fragCoordZ;
        #if DEPTH_PACKING == 3200
        gl_FragColor`);
    }
    if(managed&&!depth)shader.fragmentShader='varying float vProcMeshWeight;\n'+shader.fragmentShader;
    if(!depth&&sprite)shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      diffuseColor.rgb *= ${PROC_IMPOSTOR_LINEAR_GAIN.toFixed(5)};`);
    if(!depth)shader.fragmentShader=shader.fragmentShader.replace('#include <alphatest_fragment>',`#include <alphatest_fragment>
      float pattern=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
      if(pattern>=vProcFade.x || pattern<1.-vProcFade.y)discard;
      ${managed?(sprite?'if(pattern<vProcMeshWeight)discard;':'if(pattern>=vProcMeshWeight)discard;'):''}`);
  };
  mat.customProgramCacheKey=()=> 'proc-tree-interpolated-v3-'+Number(sprite)+'-'+Number(depth)+'-'+(band?.value?'dynamic-shrub':band?.join(',')??'depth')+'-'+Number(managed)+'-'+Number(Boolean(shadowDepth));
  if(!depth&&half)splitGrass(mat,half);
  return mat;
}
export function makeMaterial(texture,sprite,band,half,managed=false,gpuBatch=false){
  if(gpuBatch)return nativeGpuTreeMaterial(texture,sprite,band);
  if(gpuEnabled){
    const mat=new G.MeshLambertNodeMaterial({vertexColors:!sprite,alphaTest:sprite?.18:.38,side:G.DoubleSide});
    mat.name='WOW CPU '+(sprite?'tree impostor':'tree mesh');mat.userData.gpuTree=true;
    let layer=sprite?N.int(2):N.int(N.attribute('procPart','float').round());
    if(sprite&&managed){
      // A single card faces the individual camera ray; choose the nearest of
      // eight horizontal baked views. No per-tree camera-facing CPU update.
      const pivot=N.attribute('procPivot','vec4'),center=N.modelWorldMatrix.mul(N.vec4(pivot.xyz,1)).xyz;
      const ray=N.cameraPosition.sub(center),angle=N.atan(ray.x,ray.z).sub(pivot.w),pos=N.attribute('position','vec3');
      const distance=N.length(ray.xz).mul(.9144),active=distance.lessThan(band.value?.w??band[3]??1650).and(N.attribute('procMeshWeight','float').lessThan(1));
      mat.positionNode=N.select(active,N.vec3(pos.x.mul(angle.cos()),pos.y,pos.x.mul(angle.sin()).negate()),N.vec3(0,.5,0));
      layer=N.int(angle.div(Math.PI/4).round().add(8).mod(8).add(2));
    }
    const tex=N.texture(texture,N.uv()).depth(layer);
    // Atlas RGB is premultiplied in baked impostor layers. Keep the actual
    // alpha silhouette instead of rendering the opaque fallback plane.
    const rgb=sprite?tex.rgb.div(tex.a.max(.20)).mul(PROC_IMPOSTOR_LINEAR_GAIN):tex.rgb;
    const limits=N.uniform(band.value??new G.Vector4(...band)).onRenderUpdate(()=>band.value??new G.Vector4(...band));
    const dist=N.length(N.positionWorld.xz.sub(N.cameraPosition.xz)).mul(.9144);
    const range=N.select(limits.y.lessThanEqual(limits.x),N.float(1),N.smoothstep(limits.x,limits.y,dist)).mul(N.float(1).sub(N.smoothstep(limits.z,limits.w,dist)));
    const weight=managed?N.attribute('procMeshWeight','float'):N.float(sprite?0:1);
    const coverage=range.mul(sprite?N.float(1).sub(weight):weight);
    const pattern=N.fract(N.fract(N.dot(N.screenCoordinate.xy,N.vec2(.06711056,.00583715))).mul(52.9829189));
    mat.colorNode=N.vec4(rgb,tex.a.mul(N.step(pattern,coverage)));
    return mat;
  }
  return attachProcShader(new T.MeshLambertMaterial({vertexColors:!sprite,alphaTest:sprite?.18:.38,side:T.DoubleSide,shadowSide:T.DoubleSide}),texture,sprite,band,half,false,managed);
}
export function makeDepth(texture,sprite,shadowDepth=null,radius=1){
  return attachProcShader(new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking,alphaTest:sprite?.18:.38,side:T.DoubleSide}),texture,sprite,null,null,true,false,shadowDepth,radius);
}
// Keep 512px for groups within 400 m, with a 50 m hysteresis margin.
export const PROC_HD_ENTER=400,PROC_HD_EXIT=450;
function makeBatch(root,record,lod,sites,shrub,spriteOnly,half,outerTile=false,managed=false){
  const sprite=lod===3;
  const band=managed?(sprite?(shrub?record.shrubBand??shrubBand:[0,0,1250,1650]):[0,0,100000,100001]):shrub?(sprite?(spriteOnly?shrubBand:[nearEnd,impostorStart,195,310]):bands[0]):spriteOnly?[0,0,1250,1650]:bands[sprite?3:0];
  const gpuBatch=managed&&gpuTreeRendererReady();
  let high=false,texture=record.texture;
  function material(){
    // Managed 3D detail levels use one shader/material; the instance geometry
    // determines detail, not the uniforms. Same for fully sprite-only tiles.
    const key=(managed?`managed/${sprite?'far/'+shrub:'near'}/${high}`:`${lod}/${shrub}/${spriteOnly}/${Number(managed)}/${high}`)+(gpuBatch?'/gpu':'');
    if(!record.materials.has(key))record.materials.set(key,makeMaterial(texture,sprite,band,half,managed,gpuBatch));
    return record.materials.get(key);
  }
  if(!record.sprite){const r=record.spec.radius;record.sprite=new T.PlaneGeometry(2*r,2*r).translate(0,.5,0);}
  const base=sprite?record.sprite:record.models[record.models.length===1?0:managed?lod:1];
  const mesh=gpuBatch?createGpuTreeMesh(base,material(),sites.length,sprite,band):new T.InstancedMesh(base,material(),sites.length);
  mesh.name='ProcThreeTree '+record.spec.name+' v'+(record.spec.variant??0)+' '+(sprite?'impostor':'LOD '+lod);
  mesh.userData.woodland=true;mesh.userData.shadowCategory='tree';mesh.userData.woodlandNear=!sprite;mesh.userData.treeSprite=sprite;
  mesh.userData.treeCasters=new Uint8Array(sites.length);
  mesh.userData.procDepth=()=>makeDepth(texture,sprite);
  mesh.userData.procSetQuality=distance=>{
    let next=!outerTile&&distance<(high?PROC_HD_EXIT:PROC_HD_ENTER)&&record.atlasData?.size>PROC_FAR_ATLAS_SIZE;
    if(next&&!record.fullTexture){record.requestHigh?.();next=Boolean(record.fullTexture);}
    if(next===high)return;
    high=next;
    if(high){
      record.highUsers++;
    }else{record.highUsers--;record.highLastUsed=performance.now();}
    texture=high?record.fullTexture:record.texture;
    mesh.material=material();
  };
  // Shadow casting is independent of visual LOD. One light-facing baked
  // silhouette (two triangles) replaces thousands of detailed triangles.
  // Its 128px coverage exceeds the effective resolution of distant shadows.
  mesh.userData.procShadowGeometry=record.sprite;
  mesh.userData.procShadowDepth=()=>makeDepth(record.texture,true);
  mesh.userData.procTreeGenShadowDepth=()=>makeDepth(record.texture,true,record.shadowDepth,record.spec.radius);
  mesh.receiveShadow=true;mesh.count=0;mesh.instanceMatrix?.setUsage(T.DynamicDrawUsage);
  record.users++;record.lastUsed=performance.now();
  mesh.addEventListener('dispose',()=>{record.users--;if(high){record.highUsers--;record.highLastUsed=performance.now();}record.lastUsed=performance.now();});
  root.add(mesh);mesh.updateWorldMatrix(true,false);mesh.matrixAutoUpdate=false;return mesh;
}


export function procTreeLibrary(fallback,{island=false,half,onReady=()=>{},workerClient=bakeClient(),forestRoot=null,nearBudget=80}={}){
  const forest=forestRoot?streamingForest(forestRoot,makeBatch,{budget:nearBudget,triangleMode:true,hdLimit:procCacheMiB()===192?0:12}):null;
  const shrubRange={value:new T.Vector4(0,0,195,310)};
  const records=new Map(),queue=[];let priority=new Set();
  const browser=typeof document!=='undefined';let running=false,disposed=false,generated=0,cacheHits=0;
  function meshes(r){
    if(r.needMesh&&r.binary&&!r.models){
      r.models=decodeProcModels(r.binary);r.binary=null;
      if(meshoptExperiment.enabled)for(const model of r.models)meshoptExperiment.offer(model,'TreeGen models');
    }
  }
  function pump(){
    if(disposed||running||!queue.length)return;
    // Prefer nearby tiles requesting 3D geometry. One bake at a time leaves the render thread free.
    queue.sort((a,b)=>Number(priority.has(b.spec.key))-Number(priority.has(a.spec.key))||Number(b.needMesh)-Number(a.needMesh)||(a.spec.variant??0)-(b.spec.variant??0)||a.firstRequested-b.firstRequested);
    const r=queue.shift();running=true;r.loading=true;
    Promise.resolve().then(()=>workerClient.generate({...r.spec,compactHD:true})).then(({asset,source})=>{
      if(disposed)return;
      r.spec={...r.spec,radius:asset.radius,width:asset.width,triangles:asset.triangles};
      r.binary=asset.model;meshes(r);
      // Keep only compressed HD bytes while the high-resolution texture is
      // not needed. Mobile bakes already have the far resolution.
      r.atlasData=asset.highPacked?{size:asset.highSize,packed:asset.highPacked}:asset.size>PROC_FAR_ATLAS_SIZE?{size:asset.size,rgba:asset.rgba}:null;
      r.requestHigh=()=>{
        if(disposed||r.fullTexture||r.hdPending||r.hdFailed||!r.atlasData)return;
        if(!r.atlasData.packed){r.fullTexture=decodeAtlas(r.atlasData);return;}
        const {size,packed}=r.atlasData;r.hdPending=true;
        new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer().then(rgba=>{
          if(disposed||records.get(r.spec.key)!==r)return;
          r.fullTexture=decodeAtlas({size,rgba});r.highLastUsed=performance.now();forest?.invalidateQuality();
        }).catch(error=>{r.hdFailed=true;console.warn('HD tree atlas unavailable',r.spec.name,error);}).finally(()=>{r.hdPending=false;});
      };
      if(asset.shadowDepth?.byteLength===128*128*(procDirections.length+2)){
        r.shadowDepth=new T.DataArrayTexture(new Uint8Array(asset.shadowDepth),128,128,procDirections.length+2);
        r.shadowDepth.format=T.RedFormat;r.shadowDepth.minFilter=r.shadowDepth.magFilter=T.NearestFilter;
        r.shadowDepth.generateMipmaps=false;r.shadowDepth.needsUpdate=true;
      }
      r.texture=decodeAtlas(asset.lowRgba?{size:PROC_FAR_ATLAS_SIZE,rgba:asset.lowRgba}:asset.size===PROC_FAR_ATLAS_SIZE?asset:downsampleProcAtlas(asset));r.source=source;
      if(source==='cache')cacheHits++;else generated++;
      onReady(r.spec.key);
    }).catch(e=>{
      if(!disposed){r.failed=true;console.warn('ProcThreeTree generation unavailable',r.spec.name,e);onReady(r.spec.key);}
    }).finally(()=>{running=false;r.loading=false;pump();});
  }
  function get(spec,needMesh){
    let r=records.get(spec.key);
    if(!r){
      r={spec,shrubBand:shrubRange,materials:new Map(),texture:null,fullTexture:null,atlasData:null,models:null,binary:null,needMesh,users:0,highUsers:0,highLastUsed:0,lastUsed:performance.now(),firstRequested:performance.now(),loading:false};
      records.set(spec.key,r);queue.push(r);
    }
    r.needMesh ||= needMesh;
    if(r.binary&&!r.models&&r.needMesh)try{meshes(r);}catch(e){r.failed=true;console.warn('ProcThreeTree geometry',r.spec.name,e);}
    r.lastUsed=performance.now();pump();return r;
  }
  // spriteOnly describes outer tiles (which omit understory and skip new
  // variants); impostorsOnly is a render mode and preserves all placements.
  function populate(root,points,grid,spriteOnly=false,impostorsOnly=false){
    if(!browser)return fallback.populate(root,points,grid,spriteOnly,impostorsOnly,impostorsOnly);
    const pending=new Set(),bakes=new Map(),legacy=[],groups=new Map(),climate=treeClimate(grid,island),obj=new T.Object3D();
    for(const original of points){
      const [x,z]=original;
      const u=(grid.east-x/M)/TILE_SIZE,v=(grid.north-z/M)/TILE_SIZE;
      const cover=grid.cover?.[Math.floor(v*256)*256+Math.floor(u*256)]??grid.land?.[Math.floor(v*64)*64+Math.floor(u*64)];
      const point=forestTreeSite(original,grid,cover);
      const [,,y,height,source=0,inferred,exposed,meta]=point;
      if(cover===C.farm&&inferred!==false&&!meta)continue;
      const form=treeForm(climate,x,z,y,height,source,inferred,exposed,meta,cover===C.wood);
      if(!form)continue;
      const {kind,h}=form;let shrub=kind===2||kind===13;
      if(spriteOnly&&(shrub||kind===5||kind===8))continue;
      const spec=procSpeciesAt(kind,meta,grid,climate,x,z,cover,y);
      if(!spec||kind===5||kind===8){legacy.push(point);continue;}
      shrub=shrub||spec.kind==='shrub'||spec.kind==='scrub';
      const variation=treeVariation(x,z,meta,shrub);
      const needMesh=!spriteOnly&&!impostorsOnly;
      // Base first, then the two alternate seeds only when actually needed.
      // Distant-only tiles may reuse ready variants, but do not trigger extra
      // bakes for trees the rider has not approached. Keep the base on screen
      // while a requested alternate seed is baking.
      const base=get({...spec,variant:0},needMesh);
      const variantKey=variation.variant?spec.key+'@'+variation.variant:spec.key;
      bakes.set(spec.key,{key:spec.key,name:spec.name,kind:shrub?'shrub':'tree',variant:0});
      if(variation.variant)bakes.set(variantKey,{key:variantKey,baseKey:spec.key,name:spec.name,kind:shrub?'shrub':'tree',variant:variation.variant});
      let rec=base;
      if(variation.variant){
        let desired=records.get(variantKey);
        if(base.texture&&!spriteOnly)desired=get({...spec,key:variantKey,variant:variation.variant},needMesh);
        else if(desired?.texture&&needMesh)desired=get(desired.spec,needMesh);
        if(desired?.texture&&(!needMesh||desired.models))rec=desired;
        else if(!desired?.failed)pending.add(variantKey);
      }
      if(!rec.texture){
        if(!base.failed)pending.add(spec.key);
        const placeholderH=shrub?procShrubHeight(form,spec,meta,variation):h;
        if(!shrub||meta?.mapped||!grid.clearRoad||grid.clearRoad(x,z,Math.min(1.05,placeholderH*.9)+.15))legacy.push(shrub?[...point.slice(0,3),placeholderH,...point.slice(4)]:point);continue;
      }
      const baked=rec.spec,onlySprite=impostorsOnly||spriteOnly||!rec.models;
      const treeH=shrub?procShrubHeight(form,baked,meta,variation):h*variation.heightFactor;
      const diameter=Math.max(.15,baked.width??1);
      const width=shrub?procShrubWidth(treeH,form,baked,meta,variation):meta?.crown>0?treeH*T.MathUtils.clamp(meta.crown/(treeH*diameter),.25,2.4):treeH*form.spread*variation.widthFactor;
      // A procedural shrub's actual crown, not just its trunk or placement
      // point, must clear the carriageway. Explicit surveyed plants stay put.
      if(shrub&&!meta?.mapped&&grid.clearRoad&&!grid.clearRoad(x,z,width*diameter*M*.5+.15))continue;
      const key=baked.key+'/'+shrub+'/'+onlySprite;
      let group=groups.get(key);
      if(!group)groups.set(key,group={rec,shrub,onlySprite,sites:[],meshes:[]});
      const site={x,z,u,v,exposed,mask:-1,caster:-1,tint:new T.Color()};
      if(forest&&gpuTreeRendererReady())site.placement=[x,y,z,variation.yaw,width,treeH,width];
      else{obj.position.set(x,y,z);obj.rotation.set(0,variation.yaw,0);obj.scale.set(width,treeH,width);obj.updateMatrix();site.matrix=obj.matrix.clone();}
      group.sites.push(site);
    }
    const old=fallback.populate(root,legacy,grid,spriteOnly,impostorsOnly,impostorsOnly);
    if(forest){
      // A tile contributes placements, not draw calls. The engine merges them
      // into spatial model buffers and selects the global visible mesh budget.
      const handle=forest.attach(groups.values());let previousPhoto,initialized=false;
      function update(x,z){
        old(x,z);
        const photo=grid.satellite?.rgb;
        if(initialized&&previousPhoto===photo)return;
        initialized=true;previousPhoto=photo;
        for(const {sites,shrub} of groups.values())for(const site of sites){
          const base=.94+.12*hash(site.x,site.z);site.tint.setRGB(base,base,base);
          if(site.exposed)site.tint.multiplyScalar(.92);
          (shrub?grassTint:canopyTint)(site.tint,photo,site.u,site.v);
        }
        handle.tintChanged();
      }
      update.pending=pending;update.bakes=bakes;update.dispose=()=>handle.dispose();
      return update;
    }
    for(const group of groups.values())for(const lod of (group.onlySprite?[3]:[0,3])){
      group.meshes[lod]=makeBatch(root,group.rec,lod,group.sites,group.shrub,group.onlySprite,half,spriteOnly);
    }
    let previousPhoto,lastX=Infinity,lastZ=Infinity;
    function update(x,z){
      old(x,z);
      const photo=grid.satellite?.rgb,retint=lastX===Infinity||photo!==previousPhoto;
      if(!retint&&(spriteOnly||(x-lastX)**2+(z-lastZ)**2<16))return;
      lastX=x;lastZ=z;previousPhoto=photo;
      for(const {sites,meshes,shrub,onlySprite} of groups.values()){
        let dirty=retint,closest=Infinity;
        for(const site of sites){
          const d=Math.hypot(site.x-x,site.z-z),mask=procLODMask(d,shrub,onlySprite),caster=onlySprite?3:d<(nearEnd+impostorStart)/2?0:3;
          closest=Math.min(closest,d);
          if(site.mask!==mask||site.caster!==caster){site.mask=mask;site.caster=caster;dirty=true;}
          if(retint){
            const base=.94+.12*hash(site.x,site.z);site.tint.setRGB(base,base,base);
            if(site.exposed)site.tint.multiplyScalar(.92);
            (shrub?grassTint:canopyTint)(site.tint,photo,site.u,site.v);
          }
        }
        for(const m of meshes)if(m)m.userData.procSetQuality(closest);
        if(!dirty)continue;
        for(const m of meshes)if(m)m.count=0;
        for(const site of sites)for(let k=0;k<4;k++)if(site.mask&(1<<k)){
          const m=meshes[k];if(!m)continue;
          m.userData.treeCasters[m.count]=Number(k===site.caster);
          m.setMatrixAt(m.count,site.matrix);m.setColorAt(m.count++,site.tint);
        }
        for(const m of meshes)if(m){m.visible=m.count>0;if(m.visible){m.instanceMatrix.needsUpdate=m.instanceColor.needsUpdate=true;m.computeBoundingSphere();}}
      }
    }
    update.pending=pending;update.bakes=bakes;return update;
  }
  function disposeRecord(r){for(const m of r.materials.values())m.dispose();r.materials.clear();r.texture?.dispose();r.fullTexture?.dispose();r.shadowDepth?.dispose();r.models?.forEach(g=>g.dispose());r.sprite?.dispose();}
  let lastTrim=0;
  return {populate,updateForest(camera,x,z,now){forest?.update(camera,x,z,now);},setNearBudget(value){forest?.setBudget(value);},setMeshDetail(value){forest?.setDetail(value);},setMeshDistance(value){const d=forestDistance(value);forest?.setDistance(d);shrubRange.value.set(0,0,Math.max(195,d+25),Math.max(310,d+140));},prioritize(keys){priority=new Set(keys);},bakeStatus(item){const r=records.get(item.key);return {...item,status:r?.texture?'ready':r?.failed||(!r&&item.baseKey&&records.get(item.baseKey)?.failed)?'failed':r?.loading?'baking':'queued',source:r?.source};},prunePending(live){
    // If streaming evicts a tile, discard its unstarted jobs unless another
    // resident tile needs the same species. Let the one running bake finish.
    for(let i=queue.length-1;i>=0;i--)if(!live.has(queue[i].spec.key)){
      records.delete(queue[i].spec.key);queue.splice(i,1);
    }
  },trim(now=performance.now()){
    if(now-lastTrim<2500)return;lastTrim=now;
    for(const [key,r] of records){
      if(!r.highUsers&&r.fullTexture&&now-r.highLastUsed>4000){
        // Wait for cached shadow proxies to be retired at the next selection.
        evictHighTreeAtlas(r);
      }
      // Startup batches may not yet be instantiated; do not throw away a
      // recipe the blocking pre-bake phase has already completed.
      if(!priority.has(key)&&!r.users&&!r.loading&&!queue.includes(r)&&now-r.lastUsed>12000){disposeRecord(r);records.delete(key);}
    }
  },specInfo(key){return records.get(key)?.spec;},stats(){return {forest:forest?.stats(),cacheLimitMiB:procCacheMiB(),generated,cacheHits,queued:queue.length,building:running,species:new Set([...records.values()].map(r=>r.spec.name)).size,variants:records.size,ready:[...records.values()].filter(r=>r.texture).length,packedHDBytes:[...records.values()].reduce((n,r)=>n+(r.atlasData?.packed?.byteLength??r.atlasData?.rgba?.byteLength??0),0),hdTextures:[...records.values()].filter(r=>r.fullTexture).length,textureBytes:[...records.values()].reduce((n,r)=>n+((r.texture?.image.data.byteLength??0)+(r.fullTexture?.image.data.byteLength??0))*4/3+(r.shadowDepth?.image.data.byteLength??0),0)};},
    dispose(){disposed=true;forest?.dispose();workerClient.dispose();queue.length=0;for(const r of records.values())disposeRecord(r);records.clear();}};
}
