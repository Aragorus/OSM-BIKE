// Decode one equipped NPC, clone its rig and advance a patrol. This downloads
// only that actor's dependencies, never the whole creature catalog.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {creatureCandidates} from '../public/creature-spawns.js';
import {decodeTask} from '../public/asset-decode-tasks.js';
import {loadNativeCreature} from '../public/native-creature.js';
import {AmbientNPCs} from '../public/ambient-npcs.js';
import {patrolPosition,npcTemplateKey} from '../public/npc-patrols.js';
import {Scene,PerspectiveCamera} from '../public/vendor/three.module.js';
import {createSourceFetcher} from './source-requests.mjs';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const arg=name=>process.argv.find(a=>a.startsWith('--'+name+'='))?.split('=')[1];
const map=Number(arg('map')??571),guid=Number(arg('guid')??510292),base=resolve(root,'public/data/continents/'+map+'/creatures');
const catalog=JSON.parse(await readFile(resolve(base,'catalog.json')));
let candidate;
for(const key of Object.keys(catalog.tiles)){
 const tile=JSON.parse(await readFile(resolve(base,key.replaceAll('/','-')+'.json'))),row=tile.spawns.find(r=>r[0]===guid);
 if(row){[candidate]=creatureCandidates([{...tile,spawns:[row]}],catalog,row[2],row[4],1);break;}
}
if(!candidate)throw Error('No active supported spawn '+guid);
const get=createSourceFetcher({interval:3000,onWait:console.log}),cache=resolve(root,'.outland-cache',catalog.build);await mkdir(cache,{recursive:true});
let downloaded=0;
async function read(id){
 let bytes;try{bytes=await readFile(resolve(cache,id+'.bin'));}catch(error){
  if(error.code!=='ENOENT'||process.argv.includes('--offline'))throw error;
  console.log('Native dependency '+id);bytes=await get(`https://wago.tools/api/casc/${id}?version=${catalog.build}`,async r=>Buffer.from(await r.arrayBuffer()));
  await writeFile(resolve(cache,id+'.bin'),bytes);downloaded++;
 }
 return decodeTask('blte',[bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)]);
}
const appearance={...candidate.appearance,equipment:[],animations:{0:'clip',4:'walk',5:'run'}},definition=await decodeTask('m2-info',[await read(appearance.model)]);
for(const item of candidate.appearance.equipment??[]){const info=await decodeTask('m2-info',[await read(item.model)]);appearance.equipment.push({...item,skin:info.skins[0],textures:info.textures});}
const template=await loadNativeCreature(appearance,definition,new AbortController().signal,read);
let meshes=0;template.scene.traverse(o=>{if(o.isMesh)meshes++;});
if(meshes<2)throw Error('Equipped actor has no attached equipment');
const route=catalog.patrols[candidate.row[12]];if(!route)throw Error('Actor has no imported patrol');
const point=patrolPosition(route,1,guid),scene=new Scene(),npcs=new AmbientNPCs(scene,{x:point.x,z:point.z},{floor:(x,z,y)=>y,water:()=>null});
Object.assign(npcs,{catalog,mapId:map,nextRefresh:0});
npcs.refreshTiles=()=>{};npcs.tiles.set('check',{key:'check',spawns:[candidate.row],controller:new AbortController()});npcs.templates.set(npcTemplateKey(candidate),template);
npcs.update(1000,true,{x:0,z:0},new PerspectiveCamera());
const actor=npcs.live.get(String(guid));if(!actor?.root.visible)throw Error('Patrol actor not created');
const start=actor.root.position.clone();npcs.update(2000,true,{x:0,z:0},new PerspectiveCamera());
if(actor.root.position.distanceTo(start)===0&&patrolPosition(route,1,guid).state!=='idle')throw Error('Patrol failed to advance');
console.log(JSON.stringify({map,guid,name:candidate.template.name,meshes,requestedEquipment:appearance.equipment.length,patrolPoints:route.points.length,visible:actor.root.visible,moved:actor.root.position.distanceTo(start),downloaded}));npcs.dispose();
