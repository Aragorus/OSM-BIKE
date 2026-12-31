import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFile,readdir} from 'node:fs/promises';
import {createSharedRoadHandler} from '../server/shared-roads.mjs';
import {SharedRoads} from '../public/shared-roads.js';
import {patchedRoadPlanner} from '../public/road-edits.js';
async function fixture(){
 const sqlite=new DatabaseSync(':memory:');
 const migrations=new URL('../drizzle/',import.meta.url);
 for(const name of (await readdir(migrations)).filter(n=>n.endsWith('.sql')).sort())sqlite.exec(await readFile(new URL(name,migrations),'utf8'));
 const database={prepare(sql){return {bind(...args){const s=sqlite.prepare(sql);return {async first(){return s.get(...args)??null;},async all(){return {results:s.all(...args)};},async run(){return s.run(...args);}};}};}};
 const handle=createSharedRoadHandler({database,password:'test-editor-key',readBase:mapId=>({version:1,mapId,nodes:[],edges:[],settlements:[]})});
 const post=(body,token)=>handle(new Request('http://localhost/shared-roads.php',{method:'POST',headers:{'Content-Type':'application/json',...(token&&{Authorization:'Bearer '+token})},body:JSON.stringify(body)}));
 const login=await post({action:'admin on',password:'test-editor-key'}),{token}=await login.json();
 return {sqlite,handle,post,token};
}
const road=(mapId,id='independent',x=0)=>({id,mapId,points:[[x,120,0],[x+1,120,0],[x+2,120,0]]});
test('authenticated Start anywhere roads publish and survive reload on both empty expansion maps',async()=>{
 const f=await fixture();try{
  for(const mapId of [530,571]){
   const incoming=road(mapId,'new-'+mapId),result=await f.post({action:'publish',road:incoming,allowUnanchored:true},f.token);
   assert.equal(result.status,200,JSON.stringify(await result.clone().json()));
   const loaded=await (await f.handle(new Request('http://localhost/shared-roads.php?network='+mapId))).json();
   assert.deepEqual(loaded.roads.find(r=>r.id===incoming.id),incoming);
   assert.equal(patchedRoadPlanner(loaded.graph,loaded.roads,loaded.removed).data.edges.length,1);
   assert.equal((await f.post({action:'publish',road:incoming,allowUnanchored:true},f.token)).status,200);
  }
 }finally{f.sqlite.close();}
});
test('Start anywhere does not bypass authentication, coordinate validation or ordinary anchoring',async()=>{
 const f=await fixture();try{
  assert.equal((await f.post({action:'publish',road:road(530),allowUnanchored:true})).status,403);
  assert.equal((await f.post({action:'publish',road:road(530)},f.token)).status,400);
  assert.equal((await f.post({action:'publish',road:road(530),allowUnanchored:'true'},f.token)).status,400);
  const invalid=road(530);invalid.points[0][0]=20000;
  assert.equal((await f.post({action:'publish',road:invalid,allowUnanchored:true},f.token)).status,400);
  assert.equal((await f.post({action:'publish',road:road(530),allowUnanchored:true},f.token)).status,200);
  assert.equal((await f.post({action:'publish',road:road(530,'connected')},f.token)).status,200);
  assert.equal((await f.post({action:'publish',road:road(530,'other',100),allowUnanchored:true},f.token)).status,200);
 }finally{f.sqlite.close();}
});
test('shared-road client explicitly marks independent roads while legacy publish stays anchored',async()=>{
 const client=new SharedRoads(),packets=[];client.request=async packet=>{packets.push(packet);return {};};
 await client.publish(road(530));await client.publish(road(530),{allowUnanchored:true});
 assert.equal(packets[0].allowUnanchored,undefined);assert.equal(packets[1].allowUnanchored,true);
});
