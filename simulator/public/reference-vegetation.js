import {InstancedBufferAttribute} from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {Cover as C} from './earth-cover.js?v=ground-parallax-safe1';
import {TILE_SIZE} from './adt.js?v=river3';
import {METRES_PER_WORLD_UNIT as M} from './units.js';
import {assetFadeClock} from './asset-fade.js?v=0.1.0-alpha.3-outland';

// FileDataID references, grouped by the habitat suggested by the supplied names.
export const palmPools={tropical:[196359,196361,196362,6009471,6009472],dry:[202974,332398,332399,371183,371185,388511,306662]};
export const grassPools={
  dry:[338535,368689,368690,437070,1068338,1068319,1274733],
  temperate:[203364,189754,254268,254269,254271,358465,358705,358706,6225392],
  lush:[193074,514767,514769,515054,515058,524262,878127,879034,879036,950147,3856234],
  wet:[203482,203483,326437,338537,338538,371414,371416,371420,961973,1031078,1031120,1031127],
  tall:[666596,666598,841550,841554,969708,1265943,1306120],
  // Fel grass is excluded from ordinary real-world scenery.
  fantasy:[1273440]
};
export const flowerPool=[3851835,3851836,3851887,3882676,3882677,3882681,3882683,3996861,3996863,3996869,4867026];
export const lilyPool=[189759];
export const referenceIDs=new Set([...Object.values(palmPools).flat(),...Object.values(grassPools).flat(),...flowerPool,...lilyPool]);
const wet=new Set([C.wetland,C.swamp,C.peat,C.reedbed,C.saltmarsh]);
export function grassPool(lat,y,kind,green,dry){
  if(wet.has(kind))return grassPools.wet;
  if(dry||Math.abs(lat)<38&&green>=0&&green<.32)return grassPools.dry;
  if(y>1400)return grassPools.temperate;
  if(Math.abs(lat)<28)return grassPools.lush;
  return grassPools.temperate;
}
export function referencePlacement(site,model,id){
  const b=model.bounds,scale=site.h/M/(b[5]-b[2]);
  return {type:'m2',id:site.id,file:id,noCollision:true,crownHeight:site.h/M,s:scale,
    r:[0,site.yaw*180/Math.PI,0],p:[32*TILE_SIZE-site.x/M,site.y/M,32*TILE_SIZE-site.z/M],
    hillsideFade:site.band,tint:site.tint};
}
export function planReferenceSites(sites,x,z,plan,resolve){
  if(!resolve)return;
  for(const s of sites){
    const d=Math.hypot(s.x-x,s.z-z);
    if(d>s.band[1]+4)continue;
    const model=resolve(s.file,s.band);
    if(model)plan('reference/'+s.file,referencePlacement(s,model,s.file),d/M);
  }
}
// Fade the fallback only once the corresponding streamed instance is committed.
export function syncReferenceSites(sites,records){
  for(const s of sites){
    const r=records.get('reference/'+s.file),start=r?.loaded&&r.meshes.length?r.loadFade?.starts.get('m2/'+s.id):undefined;
    const attr=s.mesh.geometry.attributes.referenceStart;
    const value=start??1e8;
    if(attr.getX(s.index)!==value){attr.setX(s.index,value);attr.needsUpdate=true;}
  }
}
export function referenceFade(geo,material,capacity,band){
  geo.setAttribute('referenceStart',new InstancedBufferAttribute(new Float32Array(capacity).fill(1e8),1));
  const compile=material.onBeforeCompile,key=material.customProgramCacheKey();
  material.onBeforeCompile=function(s,r){
    compile.call(this,s,r);
    s.uniforms.referenceClock=assetFadeClock;
    s.vertexShader='attribute float referenceStart; uniform float referenceClock; varying float referenceBlend;\n'+s.vertexShader
      .replace('#include <begin_vertex>',`#include <begin_vertex>
        float dRef=length((modelMatrix*instanceMatrix[3]).xz-cameraPosition.xz)*.9144;
        referenceBlend=smoothstep(0.,1.5,referenceClock-referenceStart)*(1.-smoothstep(${band[0].toFixed(1)},${band[1].toFixed(1)},dRef));`);
    s.fragmentShader='varying float referenceBlend;\n'+s.fragmentShader.replace('#include <alphatest_fragment>',`#include <alphatest_fragment>
      float refNoise=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
      if(refNoise<referenceBlend)discard;`);
  };
  material.customProgramCacheKey=()=>key+'-reference-'+band.join('-');
}


// Resolve only declared IDs and their dependencies, one metadata job at a time.
export class ReferenceCatalog {
  constructor(fetchInfo,now=Date.now){
    this.fetchInfo=fetchInfo;this.now=now;this.models=new Map();this.files=new Set();this.failures=new Map();this.job=null;
  }
  request(id){
    if(!referenceIDs.has(id)||this.models.has(id)||this.job||this.now()<(this.failures.get(id)??0))return null;
    this.files.add(id);
    this.job=Promise.resolve().then(()=>this.fetchInfo(id)).then(info=>{
      if(!info.skins?.[0]||!info.bounds?.every(Number.isFinite)||!(info.bounds[5]>info.bounds[2])||!info.textures?.length||!info.materials?.length)
        throw Error('Unsupported vegetation model metadata');
      for(const file of [info.skins[0],...info.textures]){
        if(!file)continue;
        if(!Number.isInteger(file)||file<1||file>0xffffffff)throw Error('Invalid vegetation dependency');
        this.files.add(file);
      }
      const palm=Object.values(palmPools).some(pool=>pool.includes(id));
      const model={...info,skin:info.skins[0],sourceFile:id,type:'m2',name:(palm?'palm-':'grass-')+id,vegetation:true,reference:true,hillsideTree:true};
      this.models.set(id,model);return model;
    }).catch(error=>{this.failures.set(id,this.now()+60000);throw error;}).finally(()=>{this.job=null;});
    return this.job;
  }
}
