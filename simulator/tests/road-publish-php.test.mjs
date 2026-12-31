import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,copyFile,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,sep} from 'node:path';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
const php=process.env.PHP_BINARY;
test('PHP publishing saves Start anywhere roads on both expansion maps and preserves validation', {skip:!php,timeout:30000},async()=>{
 const directory=await mkdtemp(join(tmpdir(),'wowbike-road-php-'));let server;
 try{
  for(const name of ['shared-roads.php','continents.php','shared-time-trials.php'])await copyFile(new URL('../public/'+name,import.meta.url),join(directory,name));
  await mkdir(join(directory,'data'),{recursive:true});await copyFile(new URL('../public/data/continents.json',import.meta.url),join(directory,'data','continents.json'));
  await writeFile(join(directory,'data','road-patches.json'),JSON.stringify({version:1,build:'1.60.1.70862',roads:[]}));
  const roads=[];
  for(const mapId of [530,571]){
   const manifest=JSON.parse(await readFile(new URL('../public/data/continents/'+mapId+'/manifest.json',import.meta.url),'utf8'));
   await mkdir(join(directory,'data','continents',String(mapId)),{recursive:true});
   await writeFile(join(directory,'data','continents',String(mapId),'manifest.json'),JSON.stringify(manifest));
   const tile=manifest.terrain.tiles[0],x=(31.5-tile.x)*1600/3,z=(31.5-tile.y)*1600/3;
   roads.push({id:'first-'+mapId,mapId,points:[[x,120,z],[x+1,120,z],[x+2,120,z]]});
  }
  const socket=createServer();await new Promise(r=>socket.listen(0,'127.0.0.1',r));const port=socket.address().port;await new Promise(r=>socket.close(r));
  server=spawn(php,['-n','-S','127.0.0.1:'+port,'-t',directory],{windowsHide:true,env:{...process.env,ROAD_EDITOR_PASSWORD:'php-test-editor'}});
  await new Promise((ok,fail)=>{const timer=setTimeout(()=>fail(Error('PHP startup timed out')),10000);server.once('error',e=>{clearTimeout(timer);fail(e);});server.stderr.on('data',data=>{if(String(data).includes('Development Server')){clearTimeout(timer);ok();}});});
  const endpoint='http://127.0.0.1:'+port+'/shared-roads.php';
  const post=(packet,token)=>fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json',...(token&&{Authorization:'Bearer '+token})},body:JSON.stringify(packet)});
  const login=await post({action:'admin on',password:'php-test-editor'});assert.equal(login.status,200);const {token}=await login.json();
  for(const road of roads){
   assert.equal((await post({action:'publish',road,allowUnanchored:true})).status,403);
   const blocked=await post({action:'publish',road},token);assert.equal(blocked.status,400);assert.match((await blocked.json()).error,/existing shared road/);
   assert.equal((await post({action:'publish',road,allowUnanchored:'true'},token)).status,400);
   const saved=await post({action:'publish',road,allowUnanchored:true},token);assert.equal(saved.status,200,await saved.clone().text());assert.deepEqual((await saved.json()).road,road);
   assert.equal((await post({action:'publish',road,allowUnanchored:true},token)).status,200);
   const network=await (await fetch(endpoint+'?network='+road.mapId)).json();assert.deepEqual(network.roads.find(r=>r.id===road.id),road);
   const disconnected={...road,id:road.id+'-second',points:road.points.map(([x,y,z])=>[x+20,y,z])};assert.equal((await post({action:'publish',road:disconnected,allowUnanchored:true},token)).status,200);
   const invalid={...road,id:road.id+'-invalid',points:[[17999,0,17999],[17998,0,17999]]};assert.equal((await post({action:'publish',road:invalid,allowUnanchored:true},token)).status,400);
  }
 }finally{
  if(server&&server.exitCode===null){const exited=new Promise(r=>server.once('exit',r));server.kill();await exited;}
  const target=resolve(directory),root=resolve(tmpdir())+sep;
  if(!target.startsWith(root)||!target.includes('wowbike-road-php-'))throw Error('Unexpected temporary test path');
  await rm(target,{recursive:true,force:true});
 }
});
