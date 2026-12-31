import {readFile,writeFile,mkdir,rename} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {createInterface} from 'node:readline';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {joinCreatureDatabase,sqlTable} from './world-database.mjs';
import {csvRecords} from './outland-catalog.mjs';
import {createSourceFetcher} from './source-requests.mjs';
import {equipmentResolver} from './npc-equipment.mjs';
import {importPatrols} from './npc-patrol-catalog.mjs';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const arg=name=>process.argv.find(a=>a.startsWith('--'+name+'='))?.slice(name.length+3);
export async function prepareContinentNpcs(mapId){
if(![530,571].includes(mapId))throw Error('Unsupported NPC map');
const revision='f14ca299f42d0b7576546c2294ad7abbde5d0e98',file='WoTLKDB_1_9_14092.sql.gz';
const cache=resolve(root,'.outland-cache/npcs'),packPath=resolve(root,'public/data/continents/'+mapId+'/manifest.json');
const pack=JSON.parse(await readFile(packPath,'utf8')),build=pack.terrain.build;
await mkdir(cache,{recursive:true});
const get=createSourceFetcher({interval:3000,onWait:console.log});
async function cached(name,url){
  const path=resolve(cache,name);try{return await readFile(path);}catch(e){if(e.code!=='ENOENT')throw e;}
  if(process.argv.includes('--offline'))throw Error('Missing NPC source '+name);
  console.log('Downloading NPC source: '+name);
  const value=await get(url,async r=>Buffer.from(await r.arrayBuffer()));
  await writeFile(path+'.tmp',value);await rename(path+'.tmp',path);return value;
}
const base=`https://raw.githubusercontent.com/cmangos/wotlk-db/${revision}/`;
const sql=gunzipSync(await cached(file,base+'Full_DB/'+file)).toString('utf8');
console.log('Reading the pinned CMaNGOS world database as data.');
const database=joinCreatureDatabase(sql,{maps:[mapId]});
const coverage=new Set(pack.terrain.tiles.map(t=>`${mapId}/${t.x}/${t.y}`));
const tiles=Object.fromEntries(Object.entries(database.tiles).filter(([key])=>coverage.has(key)));
const used=new Set(Object.values(tiles).flatMap(rows=>rows.flatMap(row=>row[1])));
const templates=Object.fromEntries(Object.entries(database.templates).filter(([id])=>used.has(Number(id))));
if(!Object.keys(templates).length)throw Error('World database produced no mainland NPC templates');
const table=async name=>{
  let text=(await cached(`${build}-${name}.csv`,`https://wago.tools/db2/${name}/csv?build=${build}`)).toString();
  if(!text.split('\n')[0].split(',').includes('ID'))text='ID,'+text.split('\n').map((line,i)=>i?i+','+line:line).join('\n');
  return csvRecords(text);
};
const displays=new Map((await table('CreatureDisplayInfo')).map(r=>[Number(r.ID),r]));
const models=new Map((await table('CreatureModelData')).map(r=>[Number(r.ID),r]));
const extras=new Map((await table('CreatureDisplayInfoExtra')).map(r=>[Number(r.ID),r]));
const bakes=new Map((await table('TextureFileData')).filter(r=>Number(r.UsageType)===0).map(r=>[Number(r.MaterialResourcesID),Number(r.FileDataID)]));
const hairs=new Map((await table('CharHairGeosets')).filter(r=>Number(r.GeosetType)===0&&Number(r.VariationType)===3).map(r=>[`${r.RaceID}/${r.SexID}/${r.VariationID}`,r]));
const faces=new Map((await table('CharacterFacialHairStyles')).map(r=>[`${r.RaceID}/${r.SexID}/${r.VariationID}`,r]));
const names=new Map(),listfile=arg('listfile')??resolve(root,'../../WOW Bike Forever/community-listfile.csv');
for await(const line of createInterface({input:createReadStream(listfile),crlfDelay:Infinity})){
  const i=line.indexOf(';'),name=line.slice(i+1).toLowerCase();
  if(i>=0&&name.startsWith('character/')&&name.endsWith('.blp'))names.set(name,Number(line.slice(0,i)));
}
const races={1:'human',2:'orc',3:'dwarf',4:'nightelf',5:'scourge',6:'tauren',7:'gnome',8:'troll',9:'goblin',10:'bloodelf',11:'draenei'};
const pad=n=>String(n).padStart(2,'0');
const equipmentTables={};
for(const name of ['Item','ItemAppearance','ItemModifiedAppearance','ItemDisplayInfo','ModelFileData','ComponentModelFileData','NpcModelItemSlotDisplayInfo','TextureFileData'])equipmentTables[name]=await table(name);
const resolver=equipmentResolver(equipmentTables);
const equipmentIds=new Set([...Object.values(templates).map(t=>t.equipment),...Object.values(tiles).flatMap(rows=>rows.map(r=>r[11]).filter(id=>id>0))]);
const equipment=Object.fromEntries([...equipmentIds].filter(id=>id>0).map(id=>[id,resolver.hands(database.equipment[id]??[])]));
const appearances={},missingDisplays=[],unsupportedHumanoids=[];
const neededDisplays=new Set([...Object.values(templates).flatMap(t=>t.displays),...Object.values(tiles).flatMap(rows=>rows.map(row=>row[10]).filter(Boolean))]);
for(const id of neededDisplays){
  const d=displays.get(id),m=models.get(Number(d?.ModelID));
  if(!d||!Number(m?.FileDataID)){missingDisplays.push(id);continue;}
  const extra=Number(d.ExtendedDisplayInfoID)||0,e=extras.get(extra);
  const a={model:Number(m.FileDataID),scale:(Number(d.CreatureModelScale)||1)*(Number(m.ModelScale)||1),textures:[0,1,2].map(i=>Number(d['TextureVariationFileDataID_'+i])||0),extra};
  if(extra){
    a.bakeTexture=bakes.get(Number(e?.BakeMaterialResourcesID))||0;
    const prefix=`${e?.DisplayRaceID}/${e?.DisplaySexID}/`,hair=hairs.get(prefix+e?.HairStyleID),face=faces.get(prefix+e?.FacialHairID);
    if(!a.bakeTexture||!e||!hair||!face){unsupportedHumanoids.push(id);continue;}
    const outfit=resolver.outfit(e);
    a.equipment=outfit.equipment;
    const head=outfit.helmet?[]:[Number(hair.GeosetID)];for(let i=0;i<3;i++)if(Number(face['Geoset_'+i])>0)head.push((i+1)*100+Number(face['Geoset_'+i]));
    a.visibleGeosets=[...new Set([0,...head,...outfit.bodyGeosets])];
    const race=races[Number(e.DisplayRaceID)],sex=Number(e.DisplaySexID)===1?'female':'male';
    a.hairTexture=names.get(`character/${race}/hair00_${pad(e.HairColorID)}.blp`)||0;
    if(race==='tauren')a.furTexture=names.get(`character/tauren/${sex}/tauren${sex}skin00_${pad(e.SkinID)}_extra.blp`)||0;
    a.appearanceMode='native-bake-equipment';
  }
  appearances[id]=a;
}
const limits=new Map(sqlTable(sql,'pool_template').map(p=>[p.entry,p.max_limit])),poolMembers=new Map(),inactivePools={};
for(const rows of Object.values(tiles))for(const row of rows)if(row[9]&&!row[8]){const group=poolMembers.get(row[9])??[];group.push(row[0]);poolMembers.set(row[9],group);}
for(const [id,guids]of poolMembers){guids.sort((a,b)=>(Math.imul(a,2654435761)>>>0)-(Math.imul(b,2654435761)>>>0));for(const guid of guids.slice(limits.get(id)||1))inactivePools[guid]=true;}
const uniqueSpawns=new Set(Object.values(tiles).flatMap(rows=>rows.map(r=>r[0]))).size;
const {patrols,diagnostics:patrolDiagnostics}=importPatrols(sql,mapId,tiles,templates,coverage);
const catalog={version:2,mapId,build,creatureBuild:build,
 source:{repository:'https://github.com/cmangos/wotlk-db',revision,file,sha256:createHash('sha256').update(sql).digest('hex'),note:'Pinned community Wrath world snapshot; base phase only, restricted to prepared mainland coverage. Client appearance IDs resolved against the pinned Wrath Classic build.'},
 columns:['guid','entries','x','y','z','orientation','wanderRadius','movementType','event','pool','displayOverride','equipmentOverride','patrol','spawnFlags'],
 templates,appearances,equipment,patrols,spawnCount:uniqueSpawns,inactivePools,renderModels:{},creatureFiles:{},tiles:Object.fromEntries(Object.entries(tiles).map(([key,rows])=>[key,rows.length])),
 diagnostics:{missingDisplays,unsupportedHumanoids,waypointsImported:true,equipmentImported:true,...patrolDiagnostics,unresolvedEquipment:[...resolver.unresolved]}};
const directory=resolve(root,'public/data/continents/'+mapId+'/creatures');await mkdir(directory,{recursive:true});
for(const [key,spawns]of Object.entries(tiles))await writeFile(resolve(directory,key.replaceAll('/','-')+'.json'),JSON.stringify({build,key,spawns})+'\n');
await writeFile(resolve(directory,'catalog.json.tmp'),JSON.stringify(catalog)+'\n');await rename(resolve(directory,'catalog.json.tmp'),resolve(directory,'catalog.json'));
const licenses=resolve(root,'public/data/licenses');await mkdir(licenses,{recursive:true});
for(const name of ['LICENSE.md','COPYRIGHT.md','AUTHORS'])await writeFile(resolve(licenses,'wotlk-db-'+name),await cached('wotlk-db-'+name,base+name));
const current=JSON.parse(await readFile(packPath,'utf8'));if(current.terrain.build!==build)throw Error('Map build changed during NPC preparation');
current.creatures={catalog:'creatures/catalog.json',build};
current.preparation.npcSpawns=uniqueSpawns;
current.preparation.npcPatrols=Object.keys(patrols).length;
await writeFile(packPath+'.npcs.tmp',JSON.stringify(current,null,2)+'\n');await rename(packPath+'.npcs.tmp',packPath);
console.log(JSON.stringify({mapId,patrols:Object.keys(patrols).length,equipmentSets:Object.keys(equipment).length,equippedAppearances:Object.values(appearances).filter(a=>a.equipment?.length).length,unresolvedEquipment:resolver.unresolved.size,spawns:current.preparation.npcSpawns,tiles:Object.keys(tiles).length,templates:Object.keys(templates).length,appearances:Object.keys(appearances).length,missingDisplays:missingDisplays.length,unsupportedHumanoids:unsupportedHumanoids.length},null,2));

}
