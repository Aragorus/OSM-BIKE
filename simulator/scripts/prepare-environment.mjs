import {readFile,writeFile,mkdir,rename} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {createInterface} from 'node:readline';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {parseCSV} from '../public/classic-lighting.js';
import {createSourceFetcher} from './source-requests.mjs';
import {parseWMORoot} from '../public/object-formats.js';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..'),build='3.4.3.54261';
const directory=resolve(root,'.outland-cache/environment',build);await mkdir(directory,{recursive:true});
const names=['Light','LightParams','LightData','LightSkybox','ZoneLight','ZoneLightPoint','AreaTable','ZoneMusic','SoundAmbience','ZoneIntroMusicTable','WMOAreaTable','SoundKit','SoundKitEntry','GroundEffectTexture','GroundEffectDoodad','LiquidType'];
const get=createSourceFetcher({interval:2500,onWait:console.log}),tables={},hashes={};
for(const name of names){
 const path=resolve(directory,name+'.csv');let raw;
 try{raw=await readFile(path,'utf8');}catch(error){
  if(error.code!=='ENOENT'||process.argv.includes('--offline'))throw error;
  raw=await get(`https://wago.tools/db2/${name}/csv?build=${build}`,r=>r.text());await writeFile(path,raw);
 }
 tables[name]=parseCSV(raw);hashes[name]=createHash('sha256').update(raw).digest('hex');
}
const fileNames=new Map();
for await(const line of createInterface({input:createReadStream(resolve(root,'../../WOW Bike Forever/community-listfile.csv')),crlfDelay:Infinity})){
 const split=line.indexOf(';'),name=line.slice(split+1).toLowerCase().replaceAll('\\','/');
 if(split>=0&&(name.startsWith('environments/')||name.startsWith('textures/')||name.startsWith('tileset/')))fileNames.set(name,Number(line.slice(0,split)));
}
const idNames=new Map([...fileNames].map(([name,id])=>[id,name]));
const normalizedSky=tables.LightSkybox.map(s=>({...s,SkyboxFileDataID:s.SkyboxFileDataID||fileNames.get(String(s.Name).toLowerCase().replaceAll('\\','/').replace(/\.mdx$/,'.m2'))||0}));
for(const mapId of [530,571]){
 const packPath=resolve(root,`public/data/continents/${mapId}/manifest.json`),pack=JSON.parse(await readFile(packPath,'utf8'));
 if(pack.terrain.build!==build)throw Error('Environment build does not match map '+mapId);
 for(const texture of pack.terrain.textures)if(idNames.has(texture.fileDataID))texture.name=idNames.get(texture.fileDataID);
 const lights=tables.Light.filter(l=>l.ContinentID===mapId||l.ContinentID===0&&l.GameCoords_0===0&&l.GameCoords_1===0&&l.GameCoords_2===0);
 const paramIds=new Set(lights.map(l=>l.LightParamsID_0)),params=tables.LightParams.filter(p=>paramIds.has(p.ID)),skyIds=new Set(params.map(p=>p.LightSkyboxID));
 const skyboxes=normalizedSky.filter(s=>skyIds.has(s.ID)),zones=tables.ZoneLight.filter(z=>z.MapID===mapId),zoneIds=new Set(zones.map(z=>z.ID));
 const lighting=[lights,params,tables.LightData.filter(d=>paramIds.has(d.LightParamID)),skyboxes,zones,tables.ZoneLightPoint.filter(p=>zoneIds.has(p.ZoneLightID))];
 const areas=Object.fromEntries(tables.AreaTable.filter(a=>a.ContinentID===mapId).map(a=>[a.ID,{id:a.ID,name:a.AreaName_lang,map:mapId,parent:a.ParentAreaID,music:a.ZoneMusic,ambience:a.AmbienceID,intro:a.IntroSound}]));
 const wmo=tables.WMOAreaTable.filter(a=>!a.AreaTableID||areas[a.AreaTableID]).map(a=>({root:a.WMOID,nameSet:a.NameSetID,group:a.WMOGroupID,area:a.AreaTableID,music:a.ZoneMusic,ambience:a.AmbienceID,intro:a.IntroSound}));
 const regionEntries=[...Object.values(areas),...wmo],musicIds=new Set(regionEntries.map(a=>a.music)),ambientIds=new Set(regionEntries.map(a=>a.ambience)),introIds=new Set(regionEntries.map(a=>a.intro));
 const music={},ambience={},intros={},wanted=new Set();
 for(const m of tables.ZoneMusic)if(musicIds.has(m.ID)){music[m.ID]={name:m.SetName,day:m.Sounds_0,night:m.Sounds_1,min:[m.SilenceIntervalMin_0,m.SilenceIntervalMin_1],max:[m.SilenceIntervalMax_0,m.SilenceIntervalMax_1]};wanted.add(m.Sounds_0);wanted.add(m.Sounds_1);}
 for(const a of tables.SoundAmbience)if(ambientIds.has(a.ID)){ambience[a.ID]={day:a.AmbienceID_0,night:a.AmbienceID_1};wanted.add(a.AmbienceID_0);wanted.add(a.AmbienceID_1);}
 for(const i of tables.ZoneIntroMusicTable)if(introIds.has(i.ID)){intros[i.ID]={name:i.Name,kit:i.SoundID,priority:i.Priority,cooldown:i.MinDelayMinutes*60};wanted.add(i.SoundID);}
 const kits=Object.fromEntries(tables.SoundKit.filter(k=>wanted.has(k.ID)).map(k=>[k.ID,{volume:k.VolumeFloat,flags:k.Flags,entries:[]}])),files={};
 for(const e of tables.SoundKitEntry)if(kits[e.SoundKitID]&&e.FileDataID&&!e.PlayerConditionID){kits[e.SoundKitID].entries.push({file:e.FileDataID,weight:e.Frequency||1,volume:e.Volume});files[e.FileDataID]={maxBytes:16*1024*1024};}
 const audio={version:1,build,areas,wmo,music,ambience,intros,kits,files,roots:{}};
 for(const [id,model]of Object.entries(pack.objects.models))if(model.type==='wmo'){
  if(Number.isInteger(model.wmoId)){audio.roots[id]=model.wmoId;continue;}
  try{const b=await readFile(resolve(root,'.outland-cache',build,id+'.bin'));audio.roots[id]=parseWMORoot(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)).wmoId;}
  catch(error){if(error.code!=='ENOENT')throw error;}
 }
 const effects=Object.fromEntries(tables.GroundEffectTexture.map(e=>[e.ID,{density:e.Density,doodads:[0,1,2,3].map(i=>[e['DoodadID_'+i],e['DoodadWeight_'+i]]).filter(([id,w])=>id&&w>0)}]));
 const used=new Set(Object.values(effects).flatMap(e=>e.doodads.map(([id])=>id)));
 const doodads=Object.fromEntries(tables.GroundEffectDoodad.filter(d=>used.has(d.ID)&&d.ModelFileID).map(d=>[d.ID,{file:d.ModelFileID,minScale:d.Size_variation_min??.8,maxScale:d.Size_variation_max??1.2,minRotation:d.Rotation_variation_min??0,maxRotation:d.Rotation_variation_max??360}]));
 const groundDetail={source:{build,tables:['GroundEffectTexture','GroundEffectDoodad']},effects,doodads};
 const sky={clouds:{fileDataID:130633},sun:{fileDataID:186220},moon:{fileDataID:186179},stars:{fileDataID:130628},regionalFiles:Object.fromEntries(skyboxes.filter(s=>s.SkyboxFileDataID).map(s=>[s.SkyboxFileDataID,{maxBytes:32*1024*1024,dynamic:true}]))};
 const liquidTypes=Object.fromEntries(tables.LiquidType.map(l=>[l.ID,{name:l.Name,kind:l.SoundBank===1?'ocean':l.SoundBank===2?'magma':l.SoundBank===3?'slime':'river'}]));
 const environment={schema:1,mapId,build,source:{provider:'Wago Tools exact-build DB2 tables',build,sha256:hashes},lighting,sky,audio,groundDetail,textureNames:Object.fromEntries(pack.terrain.textures.map(t=>[t.fileDataID,t.name??''])),liquidTypes,diagnostics:{unresolvedSkyboxes:skyboxes.filter(s=>!s.SkyboxFileDataID).map(s=>s.Name),weather:'Existing simulator snowfall extended to snow-covered Northrend regions; no server-controlled weather simulation.'}};
 const target=resolve(root,`public/data/continents/${mapId}/environment`);await mkdir(target,{recursive:true});
 await writeFile(resolve(target,'catalog.json.tmp'),JSON.stringify(environment)+'\n');await rename(resolve(target,'catalog.json.tmp'),resolve(target,'catalog.json'));
 pack.environment={catalog:'environment/catalog.json',build};
 await writeFile(packPath+'.environment.tmp',JSON.stringify(pack,null,2)+'\n');await rename(packPath+'.environment.tmp',packPath);
 console.log(JSON.stringify({mapId,lights:lights.length,skyboxes:Object.keys(sky.regionalFiles).length,unresolvedSkyboxes:environment.diagnostics.unresolvedSkyboxes,areas:Object.keys(areas).length,audioFiles:Object.keys(files).length,groundModels:new Set(Object.values(doodads).map(d=>d.file)).size}));
}
