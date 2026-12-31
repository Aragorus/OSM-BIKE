import {readFile,writeFile,rename,mkdir} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {decodeBLTE} from '../public/adt.js';
import {parseM2Info,parseWMORoot,classifyObject} from '../public/object-formats.js';
import {createContinentPack} from '../public/continent-pack.js';
import {createSourceFetcher} from './source-requests.mjs';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const arg=name=>process.argv.find(a=>a.startsWith('--'+name+'='))?.slice(name.length+3);
const limit=Number(arg('limit')??Infinity),offline=process.argv.includes('--offline');
if(!(limit>0))throw Error('Use a positive --limit');
const path=resolve(root,'public/data/continents/530/manifest.json');
let catalog=JSON.parse(await readFile(path,'utf8'));const build=catalog.terrain.build;
const cache=resolve(root,'.outland-cache',build);await mkdir(cache,{recursive:true});
const fetchSource=createSourceFetcher({interval:5000,onWait:console.log});
const pending=Object.entries(catalog.objects.pending??{}).filter(([id])=>!catalog.objects.models[id])
  .sort((a,b)=>Number(b[1].type==='wmo')-Number(a[1].type==='wmo'));
console.log(`Resolving ${Math.min(limit,pending.length)} of ${pending.length} pending Outland scenery definitions. Geometry and textures stream directly in the browser.`);
let added=0,skipped=0;const models={},files={},failures={};
const allow=(id,kind)=>{if(id)files[id]={kind,maxBytes:kind==='group'||kind==='model'?32*1024*1024:8*1024*1024};};
async function source(id){
  const file=resolve(cache,id+'.bin');let bytes;
  try{bytes=await readFile(file);}catch(e){if(e.code!=='ENOENT')throw e;if(offline)return null;
    bytes=await fetchSource(`https://wago.tools/api/casc/${id}?version=${build}`,async r=>{
      const reader=r.body.getReader(),parts=[];let total=0;
      try{for(;;){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>32*1024*1024){await reader.cancel();throw Error('Model exceeds 32 MiB');}parts.push(value);}}finally{reader.releaseLock();}
      return Buffer.concat(parts);
    });
    await writeFile(file+'.assets.tmp',bytes);await rename(file+'.assets.tmp',file);
  }
  const ab=bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);
  return bytes.toString('ascii',0,4)==='BLTE'?decodeBLTE(ab,32*1024*1024):ab;
}
async function checkpoint(){
  // Merge against the latest manifest, preserving additions from another preparer.
  const current=JSON.parse(await readFile(path,'utf8'));
  if(current.terrain.build!==build)throw Error('Installed source build changed');
  Object.assign(current.objects.models,models);Object.assign(current.objects.files,files);
  current.objects.pending??={};current.objects.failures={...current.objects.failures,...failures};
  for(const id of Object.keys(current.objects.models)){delete current.objects.pending[id];delete current.objects.failures[id];}
  current.relayFallback=false;
  current.preparation.sceneryDefinitions=Object.keys(current.objects.models).length;
  current.preparation.pendingModels=Object.keys(current.objects.pending).length;
  current.revision='assets-'+createHash('sha256').update(JSON.stringify(current.objects)).digest('hex').slice(0,20);
  createContinentPack(530,current);
  await writeFile(path+'.assets.tmp',JSON.stringify(current,null,2)+'\n');await rename(path+'.assets.tmp',path);
  catalog=current;
}
for(const [id,entry]of pending.slice(0,limit)){
  try{
    const raw=await source(Number(id));if(!raw){skipped++;continue;}
    const info=entry.type==='wmo'?parseWMORoot(raw):parseM2Info(raw),category=classifyObject(entry.name,entry.type);
    if(entry.type==='wmo'){
      if(!info.groups.length)throw Error('WMO has no supported groups');
      for(const group of info.groups)allow(group.file,'group');
      for(const material of info.materials)allow(material.texture,'texture');
      info.allGroups=true;
    }else{
      info.skin=info.skins[0];if(!info.skin)throw Error('M2 has no skin');
      allow(Number(id),'model');allow(info.skin,'skin');for(const texture of info.textures)allow(texture,'texture');
    }
    models[id]={...entry,...info,vegetation:category==='vegetation',scenery:category==='scenery',bridge:category==='bridge',city:category==='city',passage:category==='passage'};
    added++;if(added%10===0){await checkpoint();console.log(`Published ${added} new models; ${catalog.preparation.pendingModels} pending.`);}
  }catch(e){failures[id]=e.message;console.log(`Model ${id}: ${e.message}`);}
}
await checkpoint();
console.log(`Published ${added} new models; ${Object.keys(catalog.objects.models).length} available, ${catalog.preparation.pendingModels} pending, ${Object.keys(failures).length} failures, ${skipped} not cached. Reload the map to receive updated scenery definitions.`);
