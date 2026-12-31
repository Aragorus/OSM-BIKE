import http from 'node:http';
import {readFile,mkdir,readdir} from 'node:fs/promises';
import {appendFileSync} from 'node:fs';
import {resolve,dirname,extname,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {DatabaseSync} from 'node:sqlite';
import {createHandler} from '../server/relay.mjs';
import {createPresenceHandler,MemoryPresenceStore,MULTIPLAYER_MAX_BYTES} from '../server/presence.mjs';
import {RouteStore,createRouteHandler,MAX_ROUTE_BYTES} from '../server/routes.mjs';
import {ChatStore,createChatHandler} from '../server/chat.mjs';
import {SegmentStore,createSegmentHandler} from '../server/segments.mjs';
import {createSharedRoadHandler} from '../server/shared-roads.mjs';
import {readWorldClock} from '../server/shared-world-clock.mjs';
import {continentAssetRequest} from '../public/asset-sources.js';
import {createContinentPack} from '../public/continent-pack.js';

const project=resolve(dirname(fileURLToPath(import.meta.url)),'..'),root=resolve(project,'public');
const json=async path=>JSON.parse(await readFile(resolve(root,path),'utf8'));
await mkdir(resolve(project,'.local'),{recursive:true});
const database=new DatabaseSync(resolve(project,'.local/wow-bike.sqlite'));
database.exec('CREATE TABLE IF NOT EXISTS local_migrations (name TEXT PRIMARY KEY)');
for(const name of (await readdir(resolve(project,'drizzle'))).filter(n=>n.endsWith('.sql')).sort()){
  if(database.prepare('SELECT name FROM local_migrations WHERE name=?').get(name))continue;
  const sql=(await readFile(resolve(project,'drizzle',name),'utf8'))
    .replace(/CREATE TABLE (?!IF NOT EXISTS)/gi,'CREATE TABLE IF NOT EXISTS ')
    .replace(/CREATE (UNIQUE )?INDEX (?!IF NOT EXISTS)/gi,'CREATE $1INDEX IF NOT EXISTS ');
  database.exec('BEGIN');
  try{database.exec(sql);database.prepare('INSERT INTO local_migrations(name) VALUES(?)').run(name);database.exec('COMMIT');}
  catch(e){database.exec('ROLLBACK');throw e;}
}
const adapter={prepare(sql){return {bind(...args){const s=database.prepare(sql);return {async all(){return {results:s.all(...args)};},async first(){return s.get(...args)??null;},async run(){return s.run(...args);}};}};},async batch(statements){database.exec('BEGIN');try{const results=await Promise.all(statements.map(s=>s.all()));database.exec('COMMIT');return results;}catch(e){database.exec('ROLLBACK');throw e;}}};
const [terrain,objects,minimap,audio,mounts,segments]=await Promise.all(['classic-manifest','objects-manifest','minimap-manifest','audio-manifest','mount-files','segments'].map(n=>json('data/'+n+'.json')));
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml','.glb':'model/gltf-binary','.csv':'text/csv','.wav':'audio/wav','.wasm':'application/wasm'};
const staticAsset=async path=>{
  const file=resolve(root,path);
  if(!file.startsWith(root+sep)||path.split(/[\\/]/).some(s=>s.startsWith('.'))||extname(file)==='.php')return null;
  try{return {body:await readFile(file),type:mime[extname(file)]??'application/octet-stream'};}catch(e){if(e.code==='ENOENT'||e.code==='EISDIR')return null;throw e;}
};
const readBase=async map=>[530,571].includes(map)?{version:1,mapId:map,nodes:[],edges:[],settlements:[]}:json('data/roads-'+map+'.json');
const handler=createHandler(terrain,staticAsset,createPresenceHandler(new MemoryPresenceStore(),Date.now,()=>readWorldClock(adapter)),objects,minimap,createRouteHandler(new RouteStore(adapter)),audio,createChatHandler(new ChatStore(adapter)),createSegmentHandler(new SegmentStore(adapter),segments,{shared:true}),createSharedRoadHandler({database:adapter,password:process.env.ROAD_EDITOR_PASSWORD,centralNetwork:true,baseTrials:segments,readBase,readDefaults:async()=>(await json('data/road-patches.json')).roads}),mounts);
const aliases=new Map([['/multiplayer.php','/api/multiplayer'],['/routes.php','/api/routes'],['/chat.php','/api/chat'],['/segments.php','/api/segments'],['/shared-roads.php','/api/shared-roads']]);
let active=0;
async function packedAsset(url,method){
  const request=continentAssetRequest(url);
  if(!request)return new Response('Invalid continent asset request',{status:400});
  let catalog;
  try{catalog=await json(`data/continents/${request.mapId}/manifest.json`);createContinentPack(request.mapId,catalog);}catch{return new Response('Continent catalog unavailable',{status:404});}
  if(catalog.delivery!=='wago-casc'||catalog.terrain.build!==request.build||catalog.revision!==request.revision)return new Response('Continent revision mismatch',{status:404});
  const ids=new Map();
  for(const t of catalog.terrain.tiles){ids.set(t.texture.fileDataID,'file');ids.set(t.fileDataID,'terrain');}
  for(const t of catalog.terrain.textures)ids.set(t.fileDataID,'file');
  for(const id of Object.keys(catalog.objects.files))ids.set(Number(id),'file');
  for(const id of Object.values(catalog.minimap.tiles))ids.set(id,'file');
  if(ids.get(request.id)!==request.kind)return new Response('Asset outside continent catalog',{status:404});
  if(active>=4)return new Response('Asset relay busy',{status:429,headers:{'Retry-After':'2'}});
  active++;
  try{
    const r=await fetch(`https://wago.tools/api/casc/${request.id}?version=${encodeURIComponent(request.build)}`,{signal:AbortSignal.timeout(45000)});
    if(!r.ok)return new Response('Upstream asset HTTP '+r.status,{status:r.status===429?429:502});
    const reader=r.body.getReader(),parts=[];let size=0;
    for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>64*1024*1024){await reader.cancel();throw Error('Asset too large');}parts.push(value);}
    return new Response(method==='HEAD'?null:Buffer.concat(parts),{headers:{'Content-Type':'application/octet-stream','Cache-Control':'no-store'}});
  }finally{active--;}
}
const server=http.createServer(async(req,res)=>{
  try{
    const url=new URL(req.url,'http://127.0.0.1');
    if(aliases.has(url.pathname))url.pathname=aliases.get(url.pathname);
    else if(url.pathname==='/relay.php' && !url.searchParams.get('path')?.startsWith('/api/continent/'))url.pathname=url.searchParams.get('path')??'/invalid';
    const parts=[];let size=0;
    for await(const part of req){size+=part.length;if(size>Math.max(MAX_ROUTE_BYTES,MULTIPLAYER_MAX_BYTES)){res.writeHead(413);res.end('Request too large');return;}parts.push(part);}
    const method=req.method,body=['GET','HEAD'].includes(method)?undefined:Buffer.concat(parts);
    url.host=req.headers.host??'127.0.0.1';
    if(url.pathname==='/api/gpu-material-trace'&&method==='POST'){
      if(!body||body.length>8192){res.writeHead(413);res.end();return;}
      if(req.headers.origin&&req.headers.origin!==`http://${req.headers.host}`){res.writeHead(403);res.end();return;}
      const record=JSON.parse(body.toString('utf8'));
      if(typeof record.run!=='string'||!/^[a-z0-9-]{1,48}$/.test(record.run)||typeof record.event!=='string'){res.writeHead(400);res.end();return;}
      appendFileSync(resolve(project,'.local','gpu-material-trace.jsonl'),JSON.stringify(record)+'\n');res.writeHead(204);res.end();return;
    }
    const out=url.pathname==='/relay.php'
      ?(['GET','HEAD'].includes(method)?await packedAsset(url,method):new Response('Method not allowed',{status:405}))
      :await handler(new Request(url,{method,headers:req.headers,body}));
    res.writeHead(out.status,Object.fromEntries(out.headers));res.end(Buffer.from(await out.arrayBuffer()));
  }catch(e){res.writeHead(500,{'Content-Type':'application/json'});res.end(JSON.stringify({error:e.message}));}
});
server.listen(Number(process.env.PORT??4173),'127.0.0.1',()=>console.log(`WOW Bike Outland: http://127.0.0.1:${server.address().port}`));
