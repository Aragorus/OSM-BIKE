import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {ClassicLighting,LIGHTING_TABLES,parseCSV} from '../public/classic-lighting.js';
import {ClassicSky,tintSunlightToHorizon} from '../public/sky.js';
import {AreaAudio,resolveAreaAudio} from '../public/area-audio.js';
import {createContinentPack} from '../public/continent-pack.js';
import {Color,Scene,Fog,DirectionalLight,HemisphereLight,PerspectiveCamera} from '../public/vendor/three.module.js';
import {LiquidRenderer} from '../public/water.js';
import {regionalSnowfall} from '../public/snowfall.js';
import {attachPreparedEnvironment} from '../scripts/prepare-outland.mjs';
import {volumetricSunProfile,volumetricLightColor} from '../public/atmosphere.js';

const environment=async map=>JSON.parse(await readFile(new URL(`../public/data/continents/${map}/environment/catalog.json`,import.meta.url)));
test('pinned expansion tables supply distinct regional skies, water palettes and playable ambient kits',async()=>{
 for(const [map,area]of [[530,3483],[571,3537]]){
  const data=await environment(map),lighting=ClassicLighting.fromTables(data.lighting,map);
  const manifest=JSON.parse(await readFile(new URL(`../public/data/continents/${map}/manifest.json`,import.meta.url)));
  const samples=manifest.labels.zones.map(p=>lighting.sample(p.z,p.x,100,1440));
  assert.ok(samples.every(Boolean));assert.ok(new Set(samples.map(s=>s.SkySmogColor.join(','))).size>3);
  assert.ok(samples.some(s=>s.skyboxLayers.length));assert.ok(samples.some(s=>s.RiverCloseColor.some(c=>c>0)));
  const profile=resolveAreaAudio(data.audio,area,null,false,map);
  assert.ok(data.audio.kits[profile.musicKit].entries.length);assert.ok(data.audio.kits[profile.ambienceKit].entries.length);
  assert.equal(data.build,manifest.terrain.build);assert.equal(data.diagnostics.unresolvedSkyboxes.length,0);
 }
});
test('sunlight blends 50 percent toward the regional horizon without changing luminance',()=>{
 const horizon=new Color('#338f3a'),luma=c=>.2126*c.r+.7152*c.g+.0722*c.b;
 for(const source of ['#ffe1af','#ffffff','#ffad54']){
  const color=new Color(source),before=luma(color),expected=color.clone().lerp(horizon.clone().multiplyScalar(before/luma(horizon)),.5);tintSunlightToHorizon(color,horizon);
  assert.ok(color.equals(expected));
  assert.ok(color.g>new Color(source).g);assert.ok(Math.abs(luma(color)-before)<1e-9);
 }
 const color=new Color('#ffe1af'),expected=color.clone();
 assert.ok(tintSunlightToHorizon(color,new Color('black')).equals(expected));
});
test('volumetric canopy rays follow the regional hue at dawn and midday; fallback stays native',()=>{
 const sky={currentDefinition:{},targetSkylineColor:new Color('#228833')};
 for(const elevation of [2,35,90]){
  const color=volumetricLightColor(volumetricSunProfile(elevation),sky);assert.ok(color.g>color.r&&color.g>color.b);
 }
 assert.ok(volumetricLightColor(volumetricSunProfile(90),null).equals(new Color('white')));
});
test('installed Felwood lighting gives green sunlight at the screenshot times and throughout daylight',async()=>{
 const tables=await Promise.all(LIGHTING_TABLES.map(async name=>parseCSV(await readFile(new URL('../public/data/lighting/'+name+'.csv',import.meta.url),'utf8'))));
 const scene=new Scene();scene.fog=new Fog('white',10,500);const sky=new ClassicSky(scene),sun=new DirectionalLight(),ambient=new HemisphereLight();
 sky.lighting=ClassicLighting.fromTables(tables,1);
 for(const minute of [315,658,665,720,1080]){
  sky.applyLocation(5400,-650,240,sun,ambient,minute);
  assert.ok(sky.currentDefinition.blends.some(b=>b.lightID===215));
  assert.ok(sun.color.g>sun.color.r&&sun.color.g>sun.color.b,'green sunlight at minute '+minute);
  const rays=volumetricLightColor(volumetricSunProfile(35),sky);assert.ok(rays.g>rays.r&&rays.g>rays.b);
 }
 sky.dispose();
});
test('regional sunlight is shared with water reflections and moonlight keeps its cool tint',()=>{
 const scene=new Scene();scene.fog=new Fog('white',10,500);const sky=new ClassicSky(scene),sun=new DirectionalLight(),ambient=new HemisphereLight();
 const sample={DirectColor:[1,.7,.3],SunColor:[1,.7,.3],AmbientColor:[.5,.5,.5],SkyTopColor:[.1,.4,.1],SkyMiddleColor:[.1,.4,.1],SkyBand1Color:[.1,.4,.1],SkyBand2Color:[.1,.4,.1],SkySmogColor:[.1,.8,.2],SkyFogColor:[.1,.8,.2],CloudSunColor:[.2,.7,.3],CloudLayer1AmbientColor:[.1,.3,.1],CloudDensity:.3,RiverCloseColor:[.1,.5,.2],RiverFarColor:[.1,.2,.3],OceanCloseColor:[.2,.3,.4],OceanFarColor:[.1,.2,.3],skyboxLayers:[],params:{}};
 sky.lighting={sample:()=>structuredClone(sample)};sky.applyLocation(0,0,0,sun,ambient,665);
 assert.ok(sun.color.g>sun.color.r);assert.deepEqual(sky.currentDefinition.regionalSunColor,sun.color.toArray());
 const water=new LiquidRenderer(scene,{x:0,z:0},sky.uniforms);water.update(.1,new PerspectiveCamera(),sky.currentDefinition,sky.uniforms.uSunDirection.value);
 assert.deepEqual(water.materials.get('river').uniforms.uSun.value.toArray(),sun.color.toArray());
 assert.ok(water.materials.get('river').uniforms.uNear.value.g>water.materials.get('river').uniforms.uNear.value.r);
 sky.applyLocation(0,0,0,sun,ambient,0);assert.ok(sun.color.b>sun.color.g);water.dispose();sky.dispose();
});
test('expansion audio uses the continent asset source and classic audio restores its original routing',async()=>{
 const data=await environment(530),calls=[],audio=new AreaAudio({createBikeAudio:null,fetcher:async url=>{calls.push(url);return new Response(new Uint8Array([79,103,103,83]));}});
 const registered=[];await audio.load(data.build,{catalog:data.audio,assetUrl:id=>'https://wago.tools/api/casc/'+id+'?version='+data.build,register:ids=>registered.push(...ids)});
 audio.context={decodeAudioData:async bytes=>({length:bytes.byteLength}),close:()=>Promise.resolve()};
 const kit=resolveAreaAudio(data.audio,3483,null,false,530).ambienceKit,result=await audio.decode(kit,new AbortController().signal);
 assert.ok(result?.buffer.length);assert.ok(calls[0].includes('version=3.4.3.54261'));assert.ok(registered.includes(result.file));
 await audio.load('classic',{catalog:{...data.audio,build:'classic'}});calls.length=0;await audio.decode(kit,new AbortController().signal);
 assert.match(calls[0],/^\/api\/audio\//);audio.dispose();
});
test('a late audio catalog from the previous map cannot overwrite the current environment',async()=>{
 let finish;const audio=new AreaAudio({createBikeAudio:null,fetcher:()=>new Promise(resolve=>finish=resolve)});
 const previous=audio.load('old'),current={build:'new',files:{}};await audio.load('new',{catalog:current});
 finish(Response.json({build:'old',files:{}}));await previous;assert.equal(audio.manifest,current);audio.dispose();
});
test('continent environment hydration registers native assets and ground detail once',async t=>{
 const manifest=JSON.parse(await readFile(new URL('../public/data/continents/530/manifest.json',import.meta.url))),data=await environment(530);let calls=0;
 t.mock.method(globalThis,'fetch',async()=>{calls++;return Response.json(data);});const pack=createContinentPack(530,manifest);
 const [a,b]=await Promise.all([pack.loadEnvironment(),pack.loadEnvironment()]);assert.equal(a,b);assert.equal(calls,1);
 assert.ok(pack.terrain.groundDetail.effects);assert.ok(pack.assetUrl(data.sky.stars.fileDataID));
 const file=Object.values(data.groundDetail.doodads)[0].file;assert.ok(pack.objects.pending[file].groundEffect);
});
test('terrain rebuild preserves matching environment metadata and rejects another build',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'wowbike-environment-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 await mkdir(join(dir,'environment'));const catalog={mapId:571,terrain:{build:'3.4.3.54261'}};
 await writeFile(join(dir,'environment/catalog.json'),JSON.stringify({mapId:571,build:'different'}));await attachPreparedEnvironment(catalog,dir);assert.equal(catalog.environment,undefined);
 await writeFile(join(dir,'environment/catalog.json'),JSON.stringify({mapId:571,build:catalog.terrain.build}));await attachPreparedEnvironment(catalog,dir);assert.equal(catalog.environment.build,catalog.terrain.build);
});
test('Northrend snow follows snowy parent regions while warm expansion regions remain clear',()=>{
 assert.equal(regionalSnowfall(571,999,{999:{parent:67}}),.7);assert.equal(regionalSnowfall(571,3537,{}),0);assert.equal(regionalSnowfall(530,3483,{}),0);assert.equal(regionalSnowfall(1,618,{}),.85);
});
