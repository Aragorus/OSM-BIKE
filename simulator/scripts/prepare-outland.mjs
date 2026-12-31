import {readFile,writeFile,mkdir,rename,copyFile} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {createInterface} from 'node:readline';
import {resolve,dirname} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {decodeBLTE,parseADT,TILE_SIZE} from '../public/adt.js';
import {decodeBLP} from '../public/blp.js';
import {parseTextureADT} from '../public/terrain-textures.js';
import {parseObjectADT,parseM2Info,parseWMORoot,parseStaticM2,parseWMOGroup,classifyObject} from '../public/object-formats.js';
import {csvRecords,wdtTiles,mainlandZone,zoneForArea,diffuseIds,pngRGBA} from './outland-catalog.mjs';
import {createContinentPack} from '../public/continent-pack.js';
import {createSourceFetcher} from './source-requests.mjs';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const arg=name=>process.argv.find(a=>a.startsWith('--'+name+'='))?.slice(name.length+3);

export async function attachPreparedCreatures(catalog,target){
  let creatures;
  try{creatures=JSON.parse(await readFile(resolve(target,'creatures/catalog.json'),'utf8'));}
  catch(error){if(error.code==='ENOENT')return;throw error;}
  if(creatures.mapId!==catalog.mapId||creatures.build!==catalog.terrain.build||creatures.creatureBuild!==catalog.terrain.build)return;
  catalog.creatures={catalog:'creatures/catalog.json',build:creatures.build};
  catalog.preparation.npcPatrols=Object.keys(creatures.patrols??{}).length;
  catalog.preparation.npcSpawns=creatures.spawnCount??Object.entries(creatures.tiles).reduce((total,[key,count])=>{
    const [,x,y]=key.split('/').map(Number);
    return total+(catalog.terrain.tiles.some(tile=>tile.x===x&&tile.y===y)?count:0);
  },0);
}

export async function attachPreparedEnvironment(catalog,target){
  let environment;
  try{environment=JSON.parse(await readFile(resolve(target,'environment/catalog.json'),'utf8'));}
  catch(error){if(error.code==='ENOENT')return;throw error;}
  if(environment.mapId===catalog.mapId&&environment.build===catalog.terrain.build){
    catalog.environment={catalog:'environment/catalog.json',build:environment.build};
    for(const texture of catalog.terrain.textures??[])if(environment.textureNames?.[texture.fileDataID])texture.name=environment.textureNames[texture.fileDataID];
  }
}

async function main(){
  if(process.argv.includes('--help')){
    console.log('Prepare Outland for the existing streaming loaders.\n'+
      '  --build=3.4.3.54261      pinned source build (default)\n'+
      '  --listfile=PATH         community-listfile.csv\n'+
      '  --source=PATH           optional local <FileDataID>.bin cache and Map.csv/AreaTable.csv\n'+
      '  --offline               never contact the network; require every source file\n'+
      '  --output=PATH           destination catalog directory (default: public/data/continents/530)\n'+
      '  --terrain-only          explicit terrain/minimap preview, without scenery\n'+
      '  --catalog-only          publish map references (default); stream nearby assets\n'+
      '  --validate-assets       optional exhaustive asset validation\n'+
      '  --tile=X,Y              prepare one tile (or a square with --radius=N)\n'+
      '  --preview               install a separate local preview; use --tile\n'+
      '  --help                  show this help\n'+
      'No existing catalogs are changed unless preparation and validation succeed.');return;
  }
  const build=arg('build')??'3.4.3.54261';
  if(!/^\d+\.\d+\.\d+\.\d+$/.test(build))throw Error('Use an exact four-part client build');
  const offline=process.argv.includes('--offline'),terrainOnly=process.argv.includes('--terrain-only'),catalogOnly=process.argv.includes('--catalog-only')||(!process.argv.includes('--validate-assets')&&!process.argv.includes('--preview')&&!terrainOnly);
  const cache=arg('source')?resolve(arg('source')):resolve(root,'.outland-cache',build);
  const preview=process.argv.includes('--preview');
  if(preview&&catalogOnly)throw Error('Use --catalog-only for the full map or --preview for a local sample');
  const tileArg=arg('tile'),radius=Number(arg('radius')??0);
  let selectedTile=null;
  if(tileArg!==undefined){
    if(!/^\d{1,2},\d{1,2}$/.test(tileArg))throw Error('Use --tile=X,Y with coordinates 0-63');
    selectedTile=tileArg.split(',').map(Number);
    if(selectedTile.some(n=>n>63))throw Error('Tile coordinates must be 0-63');
  }
  if(!Number.isInteger(radius)||radius<0||radius>3)throw Error('Preview radius must be 0-3');
  if(preview&&!selectedTile)throw Error('--preview requires --tile=X,Y');
  const target=arg('output')?resolve(arg('output')):resolve(root,'public/data/continents/530',preview?'preview':'');
  await mkdir(cache,{recursive:true});await mkdir(target,{recursive:true});
  console.log(`Preparing Outland from ${build}; ${terrainOnly?'terrain preview':'terrain and scenery'}. Cache: ${cache}`);
  let notBefore=0;
  try{const state=JSON.parse(await readFile(resolve(cache,'rate-limit.json'),'utf8'));if(Number.isFinite(state.until))notBefore=state.until;}catch(e){if(e.code!=='ENOENT'&&!(e instanceof SyntaxError))throw e;}
  const sourceFetch=createSourceFetcher({notBefore,onWait:console.log,
    onCooldown:until=>writeFile(resolve(cache,'rate-limit.json'),JSON.stringify({until}))});
  if(notBefore>Date.now())console.log(`Resuming Wago cooldown: ${Math.ceil((notBefore-Date.now())/1000)} seconds remaining.`);
  async function cached(name,url){
    const path=resolve(cache,name);
    try{return await readFile(path);}catch(e){if(e.code!=='ENOENT')throw e;}
    if(offline)throw Error('Offline source is missing '+path);
      try{
        const data=await sourceFetch(url,async r=>{
          if(Number(r.headers.get('content-length'))>64*1024*1024)throw Error('Asset exceeds 64 MiB');
          const reader=r.body.getReader(),parts=[];let size=0;
          try{
            for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>64*1024*1024){await reader.cancel();throw Error('Asset exceeds 64 MiB');}parts.push(value);}
          }finally{reader.releaseLock();}
          const data=Buffer.concat(parts);
          if(!data.length || /^\s*</.test(data.subarray(0,100).toString()))throw Error('Asset service returned empty data or HTML');
          return data;
        });
        await writeFile(path+'.tmp',data);await rename(path+'.tmp',path);return data;
      }catch(e){
        if(e.cause?.code==='ENOTFOUND')throw Error(`Cannot resolve ${new URL(url).hostname}. Run this command in your regular Windows terminal, or provide --source and --offline.`,{cause:e});
        throw e;
      }
  }
  const loaded=new Map();
  async function asset(id){
    if(!Number.isInteger(id)||id<1)throw Error('Invalid FileDataID');
    // Deduplicate concurrent dependencies; release bytes after each processing stage.
    let task=loaded.get(id);
    if(!task){task=(async()=>{const b=await cached(id+'.bin',`https://wago.tools/api/casc/${id}?version=${build}`),ab=b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);return b.toString('ascii',0,4)==='BLTE'?decodeBLTE(ab,64*1024*1024):ab;})();loaded.set(id,task);}
    return task;
  }
  const maps=csvRecords((await cached('Map.csv',`https://wago.tools/db2/Map/csv?build=${build}`)).toString());
  const map=maps.find(m=>Number(m.ID)===530);
  if(map?.Directory?.toLowerCase()!=='expansion01')throw Error('Build Map table does not identify map 530 as Expansion01');
  const areaRows=csvRecords((await cached('AreaTable.csv',`https://wago.tools/db2/AreaTable/csv?build=${build}`)).toString());
  if(!areaRows.some(a=>Object.hasOwn(a,'ParentAreaID')))throw Error('AreaTable is missing ParentAreaID');
  const areas=new Map(areaRows.map(a=>[Number(a.ID),a]));
  for(const id of [3483,3521,3519,3518,3522,3523,3520])if(!areas.has(id))throw Error('AreaTable is missing mainland zone '+id);
  const listfile=arg('listfile')?resolve(arg('listfile')):resolve(root,'../..','WOW Bike Forever/community-listfile.csv');
  const names=new Map(),idNames=new Map();
  for await(const line of createInterface({input:createReadStream(listfile),crlfDelay:Infinity})){
    const split=line.indexOf(';');if(split<0)continue;const id=Number(line.slice(0,split)),name=line.slice(split+1).toLowerCase().replaceAll('\\','/');
    if(!Number.isInteger(id)||id<1)continue;
    if(name.startsWith('tileset/')||name==='world/maps/expansion01/expansion01.wdt')names.set(name,id);
    if(/\.(m2|wmo)$/.test(name))idNames.set(id,name);
  }
  const wdt=names.get('world/maps/expansion01/expansion01.wdt');
  if(!wdt)throw Error('Listfile has no Expansion01 WDT');
  const allCandidates=wdtTiles(await asset(wdt));loaded.clear();
  const candidates=selectedTile?allCandidates.filter(t=>Math.abs(t.x-selectedTile[0])<=radius&&Math.abs(t.y-selectedTile[1])<=radius):allCandidates;
  if(!candidates.length)throw Error('Requested tile window contains no WDT terrain');
  console.log(`WDT ${wdt}: ${candidates.length} candidate tiles. Checking AreaIDs to exclude the starting islands.`);
  const tiles=[],textures=new Set(),minimaps={},objectTiles={},files={},needed=new Map(),labels=new Map(),places=[];
  const pixels=new Uint8Array(1024*1024*4);
  const allow=(id,kind)=>{if(id)files[id]={kind,maxBytes:kind==='group'||kind==='model'?32*1024*1024:8*1024*1024};};
  let scanned=0;
  // Sequential tile processing bounds memory and avoids saturating the public service.
  for(const tile of candidates){
    const terrain=parseADT(await asset(tile.fileDataID)),zone=mainlandZone(terrain.chunks,areas);
    if(zone){
      if(!tile.objectId||!tile.textureId||!tile.minimapId)throw Error(`Incomplete mainland WDT references at ${tile.x}/${tile.y}`);
      const tex=await asset(tile.textureId),ids=diffuseIds(tex,names),parsed=parseTextureADT(tex,tile.terrainFlags,ids);
      if(parsed.chunks.length!==terrain.chunks.length)throw Error(`Geometry/texture chunk mismatch at ${tile.x}/${tile.y}`);
      for(const id of ids)if(id)textures.add(id);
      const key=`530/${tile.x}/${tile.y}`;
      objectTiles[key]=tile.objectId;allow(tile.objectId,'placements');
      if(!terrainOnly)for(const p of parseObjectADT(await asset(tile.objectId)))needed.set(p.file,{type:p.type,name:idNames.get(p.file)??`native/${p.file}.${p.type==='wmo'?'wmo':'m2'}`});
      // Even previews validate placement format, preventing a false readiness report.
      else parseObjectADT(await asset(tile.objectId));
      const image=decodeBLP(await asset(tile.minimapId));
      for(let y=0;y<16;y++)for(let x=0;x<16;x++){
        const from=(Math.floor(y*image.height/16)*image.width+Math.floor(x*image.width/16))*4;
        pixels.set(image.data.subarray(from,from+4),((tile.y*16+y)*1024+tile.x*16+x)*4);
      }
      minimaps[key]=tile.minimapId;
      const {objectId,textureId,minimapId,...entry}=tile;
      tiles.push({...entry,zone,texture:{fileDataID:textureId,diffuseIDs:ids}});
      const members=labels.get(zone)??[];members.push(tile);labels.set(zone,members);
      const city=terrain.chunks.find(c=>c.areaId===3703);
      if(city&&!places.length)places.push({name:'Shattrath City',x:city.east-TILE_SIZE/32,z:city.north-TILE_SIZE/32});
    }
    loaded.clear();if(++scanned%10===0)console.log(`Checked ${scanned}/${candidates.length}; ${tiles.length} mainland tiles.`);
  }
  if(!tiles.length)throw Error('No mainland terrain matched AreaTable');
  console.log(`Validating ${textures.size} ground textures and ${needed.size} scenery models.`);
  if(!catalogOnly)for(const id of textures){decodeBLP(await asset(id));loaded.clear();}
  const models={};let count=0;
  for(const [id,entry]of (catalogOnly?[]:needed)){
    const raw=await asset(id),info=entry.type==='wmo'?parseWMORoot(raw):parseM2Info(raw),category=classifyObject(entry.name,entry.type);
    if(entry.type==='wmo'){
      for(const group of info.groups){parseWMOGroup(await asset(group.file));allow(group.file,'group');}
      for(const m of info.materials)if(m.texture){decodeBLP(await asset(m.texture));allow(m.texture,'texture');}
      info.allGroups=true;
    }else{
      info.skin=info.skins[0];parseStaticM2(raw,await asset(info.skin));allow(id,'model');allow(info.skin,'skin');
      for(const texture of info.textures)if(texture){decodeBLP(await asset(texture));allow(texture,'texture');}
    }
    models[id]={...entry,...info,vegetation:category==='vegetation',scenery:category==='scenery',bridge:category==='bridge',city:category==='city',passage:category==='passage'};
    loaded.clear();if(++count%25===0)console.log(`Validated ${count}/${needed.size} models.`);
  }
  const zoneLabels=[...labels].map(([name,members])=>{
    const cx=members.reduce((n,t)=>n+t.x,0)/members.length,cy=members.reduce((n,t)=>n+t.y,0)/members.length;
    const tile=members.reduce((a,b)=>Math.hypot(a.x-cx,a.y-cy)<Math.hypot(b.x-cx,b.y-cy)?a:b);
    return {name,x:(31.5-tile.x)*TILE_SIZE,z:(31.5-tile.y)*TILE_SIZE};
  });
  const areaCatalog=Object.fromEntries(areaRows.filter(a=>zoneForArea(Number(a.ID),areas)).map(a=>[a.ID,{id:Number(a.ID),map:530,name:a.AreaName_lang??a.AreaName??zoneForArea(Number(a.ID),areas),parent:Number(a.ParentAreaID)||0}]));
  const catalog={schema:1,mapId:530,scope:'mainland',format:'split-adt-v18',delivery:preview?'local':'wago-casc',relayFallback:false,
    source:`Wago Tools exact-build requests; Expansion01 WDT ${wdt}; mainland membership from root ADT AreaIDs and AreaTable parents`,
    revision:'pending',overview:'overview.png',
    terrain:{build,tileSize:TILE_SIZE,tiles,textures:[...textures].sort((a,b)=>a-b).map(fileDataID=>({fileDataID}))},
    minimap:{build,tiles:minimaps},objects:{build,tiles:objectTiles,models,files,...catalogOnly?{pending:Object.fromEntries(needed)}:{}},labels:{zones:zoneLabels,places},areas:areaCatalog,
    preparation:{terrainOnly:terrainOnly||catalogOnly,catalogOnly,preview,tiles:tiles.length,models:Object.keys(models).length,build,wdtFileDataID:wdt}};
  await attachPreparedCreatures(catalog,target);
  await attachPreparedEnvironment(catalog,target);
  catalog.revision='wago-'+createHash('sha256').update(JSON.stringify(catalog)).digest('hex').slice(0,20);
  createContinentPack(530,catalog);
  if(preview){
    const localDir=resolve(target,'assets');await mkdir(localDir,{recursive:true});
    const ids=new Set([...textures,...Object.keys(files).map(Number),...Object.values(minimaps)]);
    for(const tile of tiles){ids.add(tile.fileDataID);ids.add(tile.texture.fileDataID);}
    for(const id of ids)await copyFile(resolve(cache,id+'.bin'),resolve(localDir,id+'.bin'));
  }
  // Immutable overview name lets the manifest switch atomically without mismatched artwork.
  catalog.overview=`overview-${catalog.revision}.png`;
  await writeFile(resolve(target,catalog.overview),pngRGBA(1024,1024,pixels));
  try{await copyFile(resolve(target,'manifest.json'),resolve(target,'manifest.previous.json'));}catch(e){if(e.code!=='ENOENT')throw e;}
  await writeFile(resolve(target,'manifest.json.tmp'),JSON.stringify(catalog,null,2)+'\n');
  await rename(resolve(target,'manifest.json.tmp'),resolve(target,'manifest.json'));
  console.log(`Installed ${tiles.length} tiles, ${textures.size} textures, ${Object.keys(models).length} models. Start the app and choose Outland in the Map Editor.`);
  if(catalogOnly)console.log('Full Outland map catalog installed. Ground assets stream directly in the browser. Scenery definitions pending: '+needed.size);
  if(preview)console.log('Local preview installed. Open http://127.0.0.1:4173/?preview=530 and select Outland in the Map Editor.');
  if(terrainOnly)console.log('This is a terrain preview. Run again without --terrain-only to add scenery.');
}

if(process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href)main().catch(e=>{console.error('Outland preparation failed:',e.message);process.exitCode=1;});
