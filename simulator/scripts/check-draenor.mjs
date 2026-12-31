// Read-only compatibility evaluation. Never installs or replaces a simulator map.
import {readFile,writeFile,mkdir,rename} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {createInterface} from 'node:readline';
import {dirname,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {decodeBLTE,parseADT} from '../public/adt.js';
import {decodeBLP} from '../public/blp.js';
import {parseTextureADT} from '../public/terrain-textures.js';
import {parseObjectADT,parseM2Info,parseStaticM2,parseWMORoot,parseWMOGroup} from '../public/object-formats.js';
import {csvRecords,wdtTiles,diffuseIds} from './outland-catalog.mjs';
import {createSourceFetcher} from './source-requests.mjs';

export const DEFAULT_DRAENOR_BUILD='10.2.7.55664';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..'),MAP=1116;
const ab=bytes=>bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);
async function atomic(path,value){const temporary=path+'.tmp';await writeFile(temporary,value);await rename(temporary,path);}
const integer=(args,name,fallback,max)=>{const entry=args.find(a=>a.startsWith('--'+name+'=')),value=entry===undefined?fallback:Number(entry.slice(name.length+3));if(!Number.isInteger(value)||value<0||value>max)throw Error('Invalid --'+name);return value;};
const option=(args,name)=>args.find(a=>a.startsWith('--'+name+'='))?.slice(name.length+3);

export async function checkDraenor(args=[],{log=console.log,fetcher=fetch}={}){
 if(args.includes('--help')){
  log('Draenor compatibility checker: evaluates existing loaders; does not install a map.\n'+
   'node scripts/check-draenor.mjs\n'+
   '  --build='+DEFAULT_DRAENOR_BUILD+'   exact retail build containing Draenor\n'+
   '  --cache=PATH                 resumable cache (default .draenor-check-cache/BUILD)\n'+
   '  --output=PATH                reports directory (default reports/draenor/BUILD)\n'+
   '  --max-tiles=0                0 scans all WDT tiles (default); use 1 for a smoke check\n'+
   '  --tile=X,Y                   evaluate a specific tile only\n'+
   '  --max-models=64              bounded M2/WMO samples, not a full model audit\n'+
   '  --max-textures=64            bounded ground texture samples\n'+
   '  --max-groups=2               groups tested per sampled WMO\n'+
   '  --interval-ms=3000           minimum delay between requests (at least 2500)\n'+
   '  --listfile=PATH              optional for older MTEX filename references\n'+
   '  --offline                   use only cached source files\n'+
   '  --skip-environment          omit lighting/audio table availability checks\n'+
   '  --recheck                   rerun completed parser checks using cached bytes\n'+
   'Rerun the same command after interruption. Successful downloads and checks are reused.\n'+
   'Do not run two checkers in the same cache/output directories.');return;
 }
 const allowed=new Set(['build','cache','output','max-tiles','tile','max-models','max-textures','max-groups','interval-ms','listfile','offline','skip-environment','recheck']);
 for(const argument of args)if(!allowed.has(argument.replace(/^--/,'').split('=')[0]))throw Error('Unknown option: '+argument);
 const build=option(args,'build')??DEFAULT_DRAENOR_BUILD;
 if(!/^\d+\.\d+\.\d+\.\d+$/.test(build))throw Error('Use an exact four-part client build');
 const cache=resolve(option(args,'cache')??resolve(root,'.draenor-check-cache',build));
 const output=resolve(option(args,'output')??resolve(root,'reports/draenor',build));
 // Reports must never overwrite any application content or another map cache.
 const publicRoot=resolve(root,'public');
 for(const target of [cache,output])if(target.toLowerCase()===publicRoot.toLowerCase()||target.toLowerCase().startsWith(publicRoot.toLowerCase()+'/')||target.toLowerCase().startsWith(publicRoot.toLowerCase()+'\\'))throw Error('Keep evaluation files outside public/');
 const maxTiles=integer(args,'max-tiles',0,4096),maxModels=integer(args,'max-models',64,500),maxTextures=integer(args,'max-textures',64,500),maxGroups=integer(args,'max-groups',2,16),interval=integer(args,'interval-ms',3000,60000);
 if(interval<2500)throw Error('Use at least 2500 ms between requests');
 const tileArg=option(args,'tile');let selected;
 if(tileArg!==undefined){if(!/^\d{1,2},\d{1,2}$/.test(tileArg))throw Error('Use --tile=X,Y');selected=tileArg.split(',').map(Number);if(selected.some(n=>n>63))throw Error('Tile coordinates must be 0-63');}
 await mkdir(cache,{recursive:true});await mkdir(output,{recursive:true});
 const jsonPath=resolve(output,'compatibility.json'),mdPath=resolve(output,'compatibility.md');
 let report={schema:1,mapId:MAP,build,jobs:{},createdAt:new Date().toISOString()};
 try{const saved=JSON.parse(await readFile(jsonPath,'utf8'));if(saved.schema!==1||saved.build!==build||saved.mapId!==MAP)throw Error('Report belongs to another build');report=saved;}catch(error){if(error.code!=='ENOENT')throw error;}
 report.complete=false;report.fatal=null;report.scope={maxTiles,selected,maxModels,maxTextures,maxGroups};
 let stopped=false;const interrupt=()=>{stopped=true;log('Stopping after the current request; downloaded bytes and report are preserved.');};process.once('SIGINT',interrupt);
 const checkpoint=async()=>{
  report.updatedAt=new Date().toISOString();const jobs=Object.values(report.jobs);
  report.counts={passed:jobs.filter(j=>j.status==='passed').length,unsupported:jobs.filter(j=>j.status==='unsupported').length,unavailable:jobs.filter(j=>j.status==='unavailable').length};
  await atomic(jsonPath,JSON.stringify(report,null,2)+'\n');
  const problems=Object.entries(report.jobs).filter(([,j])=>j.status!=='passed');
  const lines=['# Draenor compatibility check','','Build: '+build+'; map: 1116.','',
   'Status: '+(report.complete?'requested evaluation finished':'incomplete / resumable')+'.',
   'WDT tiles: '+(report.candidateTiles??'unknown')+'; selected: '+(report.selectedTiles??'unknown')+'.',
   'Checks passed: '+report.counts.passed+'; unsupported: '+report.counts.unsupported+'; unavailable: '+report.counts.unavailable+'.','',
   'This is a parser/download evaluation, not an installed or visually verified map.',
   'Scenery and ground textures are bounded samples. NPCs, equipment, patrols, sound playback, shader appearance and rendering performance are not validated.',
   'Environment checks establish table availability and columns only. No simulator catalog was changed.','',
   '## Problems','',...(report.fatal?['Fatal: '+report.fatal,'']:[]),...problems.map(([key,j])=>'- '+key+' ['+j.status+']: '+j.error),'',
   'Rerun the same command to resume unavailable work; use --recheck after changing parsers.'];
  await atomic(mdPath,lines.join('\n')+'\n');
 };
 let notBefore=0;try{notBefore=JSON.parse(await readFile(resolve(cache,'rate-limit.json'),'utf8')).until??0;}catch(error){if(error.code!=='ENOENT'&&!(error instanceof SyntaxError))throw error;}
 const source=createSourceFetcher({fetcher,interval,notBefore,onWait:log,onCooldown:until=>atomic(resolve(cache,'rate-limit.json'),JSON.stringify({until}))});
 async function cached(name,url){
  if(stopped)throw Error('Interrupted; rerun to resume');
  try{return await readFile(resolve(cache,name));}catch(error){if(error.code!=='ENOENT')throw error;}
  try{
   if(args.includes('--offline'))throw Error('Offline cache missing '+name);
   const bytes=await source(url,async response=>{
    if(Number(response.headers.get('content-length'))>64*1024*1024)throw Error('File exceeds 64 MiB');
    const parts=[];let total=0;for await(const part of response.body){total+=part.length;if(total>64*1024*1024)throw Error('File exceeds 64 MiB');parts.push(Buffer.from(part));}
    const bytes=Buffer.concat(parts);if(!bytes.length||/^\s*</.test(bytes.subarray(0,100).toString()))throw Error('Empty response or HTML instead of an asset');return bytes;
   });
   await atomic(resolve(cache,name),bytes);return bytes;
  }catch(error){error.download=true;throw error;}
 }
 async function asset(id){
  if(!Number.isInteger(id)||id<1)throw Error('Missing native FileDataID');
  const bytes=await cached(id+'.bin','https://wago.tools/api/casc/'+id+'?version='+build);
  return bytes.toString('ascii',0,4)==='BLTE'?decodeBLTE(ab(bytes),64*1024*1024):ab(bytes);
 }
 async function job(key,check){
  if(stopped)throw Error('Interrupted; rerun to resume');
  const previous=report.jobs[key],needsImages=previous?.status==='passed'&&/^(m2|wmo):/.test(key)&&!previous.data?.images;
  if(!args.includes('--recheck')&&previous&&previous.status!=='unavailable'&&!needsImages)return previous;
  try{report.jobs[key]={status:'passed',data:await check()};}
  catch(error){if(stopped)throw error;report.jobs[key]={status:error.download?'unavailable':'unsupported',error:error.message};
   if(/rate limit|429/.test(error.message)){await checkpoint();throw error;}}
  await checkpoint();return report.jobs[key];
 }
 try{
  log('Evaluating Draenor '+build+'. Cache: '+cache);log('Reports: '+output);
  const mapRows=csvRecords((await cached('Map.csv','https://wago.tools/db2/Map/csv?build='+build)).toString());
  const map=mapRows.find(row=>Number(row.ID)===MAP);if(map?.Directory?.toLowerCase()!=='draenor')throw Error('This build does not identify map 1116 as Draenor');
  let wdt=Number(map.WdtFileDataID)||0;const names=new Map();
  const listfile=option(args,'listfile');
  if(listfile)for await(const line of createInterface({input:createReadStream(resolve(listfile)),crlfDelay:Infinity})){
   const split=line.indexOf(';');if(split<0)continue;const id=Number(line.slice(0,split)),name=line.slice(split+1).toLowerCase().replaceAll('\\','/');
   if(name.startsWith('tileset/'))names.set(name,id);if(name==='world/maps/draenor/draenor.wdt'&&!wdt)wdt=id;
  }
  if(!wdt)throw Error('Map has no WdtFileDataID; supply --listfile=PATH containing Draenor.wdt');
  report.wdtFileDataID=wdt;
  const candidates=wdtTiles(await asset(wdt)).map(tile=>({...tile,mapId:MAP}));report.candidateTiles=candidates.length;
  let tiles=selected?candidates.filter(tile=>tile.x===selected[0]&&tile.y===selected[1]):candidates;
  if(maxTiles)tiles=tiles.slice(0,maxTiles);if(!tiles.length)throw Error('No matching Draenor tiles');report.selectedTiles=tiles.length;report.fullTerrainScan=tiles.length===candidates.length;
  const textures=new Set(),models=new Map();let scanned=0;
  for(const tile of tiles){
   const key=tile.x+','+tile.y;
   const terrain=await job('terrain:'+key,async()=>{const data=parseADT(await asset(tile.fileDataID));if(!data.chunks.length)throw Error('No terrain chunks');return {file:tile.fileDataID,chunks:data.chunks.length,areas:[...new Set(data.chunks.map(c=>c.areaId))]};});
   const tex=await job('layers:'+key,async()=>{const bytes=await asset(tile.textureId),ids=diffuseIds(bytes,names),parsed=parseTextureADT(bytes,tile.terrainFlags,ids);if(terrain.data&&parsed.chunks.length!==terrain.data.chunks)throw Error('Geometry/texture chunk count mismatch');return {file:tile.textureId,chunks:parsed.chunks.length,textures:ids.filter(Boolean)};});
   for(const id of tex.data?.textures??[])textures.add(id);
   const objects=await job('placements:'+key,async()=>{const placements=parseObjectADT(await asset(tile.objectId));return {file:tile.objectId,count:placements.length,models:[...new Map(placements.map(p=>[p.file,p.type])).entries()]};});
   for(const [id,type]of objects.data?.models??[])models.set(id,type);
   await job('minimap:'+key,async()=>{const image=decodeBLP(await asset(tile.minimapId));return {file:tile.minimapId,width:image.width,height:image.height};});
   if(++scanned%10===0||scanned===tiles.length)log('Checked '+scanned+'/'+tiles.length+' tiles; '+textures.size+' textures; '+models.size+' model references.');
  }
  report.discovered={textures:textures.size,models:models.size};
  const imageSamples=[...textures].sort((a,b)=>a-b).slice(0,maxTextures);log('Checking '+imageSamples.length+' ground texture samples.');
  for(const id of imageSamples)await job('texture:'+id,async()=>{const image=decodeBLP(await asset(id));return {width:image.width,height:image.height};});
  // Alternate model kinds so a tree-heavy tile does not consume every sample.
  const kinds=['m2','wmo'].map(type=>{
   const sorted=[...models].filter(([,t])=>t===type).sort(([a],[b])=>a-b),spread=[],ranges=[[0,sorted.length-1]];
   // Spread samples across the ID range, rather than testing only reused Classic assets.
   while(ranges.length&&spread.length<maxModels){const [lo,hi]=ranges.shift();if(lo>hi)continue;const mid=Math.floor((lo+hi)/2);spread.push(sorted[mid]);ranges.push([lo,mid-1],[mid+1,hi]);}
   return spread;
  });const samples=[];
  while(samples.length<maxModels&&kinds.some(list=>list.length))for(const list of kinds)if(list.length&&samples.length<maxModels)samples.push(list.shift());
  async function modelImages(ids){const images=[];for(const id of [...new Set(ids.filter(id=>Number.isInteger(id)&&id>0))].slice(0,2)){const image=decodeBLP(await asset(id));images.push({file:id,width:image.width,height:image.height});}return images;}
  for(const [id,type]of samples){
   log('Checking '+type+' '+id+' (mesh and up to two texture samples).');
   await job(type+':'+id,async()=>{
    const raw=await asset(id);
    if(type==='m2'){const info=parseM2Info(raw),mesh=parseStaticM2(raw,await asset(info.skins[0]));return {vertices:mesh.positions.length/3,triangles:mesh.indices.length/3,textures:info.textures,images:await modelImages(info.textures)};}
    const info=parseWMORoot(raw),groups=info.groups.slice(0,maxGroups),tested=[];
    for(const group of groups){const mesh=parseWMOGroup(await asset(group.file));tested.push({file:group.file,vertices:mesh.positions.length/3,triangles:mesh.indices.length/3});}
    return {groups:info.groups.length,tested,images:await modelImages(info.materials.map(m=>m.texture))};
   });
  }
  if(!args.includes('--skip-environment'))for(const table of ['AreaTable','Light','LightParams','LightData','LightSkybox','SoundKit','SoundKitEntry'])await job('table:'+table,async()=>{
   log('Checking '+table+' table availability.');const bytes=await cached(table+'.csv','https://wago.tools/db2/'+table+'/csv?build='+build),text=bytes.toString(),columns=text.split(/\r?\n/,1)[0].split(',');
   if(!columns.includes('ID'))throw Error('Not a DB2 CSV with ID column');return {bytes:bytes.length,columns};
  });
  report.complete=true;await checkpoint();
  log('Evaluation finished: '+report.counts.passed+' passed, '+report.counts.unsupported+' unsupported, '+report.counts.unavailable+' unavailable.');log('Read '+mdPath+'. No map was installed.');
  return report;
 }catch(error){report.fatal=error.message;await checkpoint();throw error;}
 finally{process.removeListener('SIGINT',interrupt);}
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url)checkDraenor(process.argv.slice(2)).catch(error=>{console.error('Draenor evaluation stopped: '+error.message);process.exitCode=1;});
