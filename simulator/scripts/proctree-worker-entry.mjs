import {shrubOrganScale} from './proctree-bake-core.mjs';
import {bakeSpecies,bakeSpeciesMeshes,bakeSpeciesDepth,bakeExtra,BAKE_VERSION,compactTreeAsset,treeLeafClusterRevision} from './proctree-runtime-bake.mjs';
import {MOBILE_CACHE_MIB,DESKTOP_CACHE_MIB} from '../public/proctree-cache-policy.js';
import {downsampleProcAtlas} from '../public/proctree-atlas-resolution.js';
let dbPromise;
function openCache(){
  if(!dbPromise)dbPromise=new Promise((resolve,reject)=>{
    if(!globalThis.indexedDB){reject(Error('IndexedDB unavailable'));return;}
    const r=indexedDB.open('wow-bike-proctree',1);
    r.onupgradeneeded=()=>{r.result.createObjectStore('assets');r.result.createObjectStore('meta',{keyPath:'key'});};
    r.onsuccess=()=>{r.result.onversionchange=()=>r.result.close();resolve(r.result);};r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error('Tree cache blocked'));
  });
  return dbPromise;
}
const req=r=>new Promise((res,rej)=>{r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error);});
const done=t=>{const p=new Promise((res,rej)=>{t.oncomplete=res;t.onabort=t.onerror=()=>rej(t.error??Error('Tree cache transaction failed'));});p.catch(()=>{});return p;};
async function read(key){
  const db=await openCache(),t=db.transaction(['assets','meta'],'readwrite'),end=done(t);
  const a=await req(t.objectStore('assets').get(key));
  if(a)t.objectStore('meta').put({key,bytes:a.rgba.byteLength+(a.model?.byteLength??0)+(a.shadowDepth?.byteLength??0),time:Date.now()});
  await end;return a;
}
async function store(key,asset,cacheMiB){
  const LIMIT=(cacheMiB===DESKTOP_CACHE_MIB?DESKTOP_CACHE_MIB:MOBILE_CACHE_MIB)*1024*1024;
  const db=await openCache(),t=db.transaction(['assets','meta'],'readwrite'),end=done(t),a=t.objectStore('assets'),m=t.objectStore('meta');
  const bytes=asset.rgba.byteLength+(asset.model?.byteLength??0)+(asset.shadowDepth?.byteLength??0);
  if(bytes>LIMIT){await end;return;}
  const records=await req(m.getAll());
  let total=bytes+records.filter(r=>r.key!==key).reduce((n,r)=>n+r.bytes,0);
  // Remove obsolete versions and then least-recently-used entries.
  for(const r of records.filter(r=>r.key!==key).sort((a,b)=>a.time-b.time)){
    if(r.key.startsWith(BAKE_VERSION+'/')&&total<=LIMIT)continue;
    a.delete(r.key);m.delete(r.key);total-=r.bytes;
  }
  a.put(asset,key);m.put({key,bytes,time:Date.now()});await end;
}
function valid(a,mode,size=128){
  const layers=mode==='tree'?15:a?.mode==='prop'?2:1;
  return a?.rgba instanceof ArrayBuffer&&(a.size??128)===size&&a.rgba.byteLength===size*size*4*layers&&Number.isFinite(a.radius)&&a.radius>0&&Number.isFinite(a.width)&&a.width>0&&Array.isArray(a.triangles)&&(a.triangles.length===0?!a.model:a.model instanceof ArrayBuffer);
}
let queue=Promise.resolve();
self.onmessage=({data:{id,name,cacheMiB,mode="tree",variant=0,compactHD=false}})=>{
  queue=queue.then(async()=>{
    const size=mode==='tree'&&cacheMiB===DESKTOP_CACHE_MIB?512:128;
    const organs=shrubOrganScale(name)!==1,leaves=mode==='tree'&&treeLeafClusterRevision(name),revised=organs||leaves;
    const key=BAKE_VERSION+'/'+(organs?'organ1/':'')+(leaves?'leaf-clusters1/':'')+(mode==='tree'?(size>128?'tree3/'+size+'/':'tree2/')+variant+'/':'extra1/'+mode+'/')+name;let asset,source='cache';
    try{asset=await read(key);}catch{}
    if(!revised&&mode==='tree'&&size===128&&!valid(asset,mode,size)&&variant===0){
      try{const old=await read(BAKE_VERSION+'/'+name);if(valid(old,mode)){asset=compactTreeAsset(old);if(valid(asset,mode))await store(key,asset,cacheMiB);}}catch{}
    }
    if(!valid(asset,mode,size)){
      source='generated';asset=mode==="tree"?bakeSpecies(name,variant,size,true):bakeExtra(name,mode);
      try{await store(key,asset,cacheMiB);}catch{} // private mode / quota: still render
    }
    if(mode==='tree'&&(asset.meshVersion!==1||asset.triangles.length!==3)){
      try{asset={...asset,...bakeSpeciesMeshes(name,variant)};await store(key,asset,cacheMiB);}catch{} // still use the cached atlas on failure
    }
    if(mode==='tree'&&!(asset.shadowDepth instanceof ArrayBuffer&&asset.shadowDepth.byteLength===128*128*15)){
      try{asset={...asset,shadowDepth:bakeSpeciesDepth(name,variant)};await store(key,asset,cacheMiB);}catch{} // coverage-only fallback on failure
    }
    // Disk cache still contains the original bake. Transfer a small atlas and
    // losslessly compressed HD pixels to the ride; decode HD only on demand.
    if(mode==='tree'&&size>128){
      const low=downsampleProcAtlas(asset);
      if(compactHD&&typeof CompressionStream!=='undefined'){
        try{
          const highPacked=await new Response(new Blob([asset.rgba]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
          if(highPacked.byteLength<asset.rgba.byteLength)asset={...asset,size:low.size,rgba:low.rgba,highSize:size,highPacked};
          else asset={...asset,lowRgba:low.rgba};
        }catch{asset={...asset,lowRgba:low.rgba};}
      }else asset={...asset,lowRgba:low.rgba};
    }
    const transferable=[asset.rgba];if(asset.model)transferable.push(asset.model);if(asset.shadowDepth instanceof ArrayBuffer)transferable.push(asset.shadowDepth);
    if(asset.lowRgba)transferable.push(asset.lowRgba);if(asset.highPacked)transferable.push(asset.highPacked);
    self.postMessage({id,asset,source},transferable);
  }).catch(e=>self.postMessage({id,error:String(e?.message??e)}));
};
