import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {SegmentStore,createSegmentHandler,validateEffort} from '../server/segments.mjs';
import {leaderboardCells,completionDescription,renderSegmentLeaderboard} from '../public/segment-leaderboard.js';
import {Segments,renderSegmentResults} from '../public/segments-client.js';
import {summaryLocationName,defaultRideName} from '../public/ride-summary-labels.js';

test('segment API returns only the fastest ten efforts for the requested segment, with stable ties and nullable telemetry',async()=>{
 const sqlite=new DatabaseSync(':memory:');
 try{
  sqlite.exec('CREATE TABLE segment_efforts(id TEXT,segment_id TEXT,player TEXT,rider_weight REAL,duration REAL,speed REAL,average_power REAL,average_heart_rate REAL,created INTEGER)');
  for(let i=12;i>=1;i--)sqlite.prepare('INSERT INTO segment_efforts VALUES(?,?,?,?,?,?,?,?,?)').run(String(i),'climb','Rider '+i,70,i===2?1:i,20,i===1?null:200,i===1?null:150,i);
  sqlite.prepare('INSERT INTO segment_efforts VALUES(?,?,?,?,?,?,?,?,?)').run('other','other','Other',70,.1,20,250,160,1);
  const adapter={prepare(sql){return{bind(...values){const stmt=sqlite.prepare(sql);return{async first(){return stmt.get(...values)??null;},async all(){return {results:stmt.all(...values)};}};}};}};
  const handler=createSegmentHandler(new SegmentStore(adapter),{segments:[{id:'climb'},{id:'empty'}]});
  const response=await handler(new Request('http://localhost/segments.php?segment=climb')),body=await response.json();
  assert.equal(response.status,200);assert.equal(body.results.length,10);assert.equal(body.results[0].player,'Rider 1');assert.equal(body.results[1].player,'Rider 2');
  assert.equal(body.results[0].rider_weight,70);assert.equal(body.results[0].average_power,null);assert.equal(body.results[0].average_heart_rate,null);
  assert.deepEqual((await (await handler(new Request('http://localhost/segments.php?segment=empty'))).json()).results,[]);
  assert.equal((await handler(new Request('http://localhost/segments.php?segment=missing'))).status,404);
  assert.equal((await (await handler(new Request('http://localhost/segments.php'))).json()).leaders[0].winner.player,'Rider 1');
 }finally{sqlite.close();}
});
test('completion fields show distance, gradient, time, watts and heart rate with missing sensor placeholders',()=>{
 assert.match(completionDescription({distance:1234,averageGradient:4.5}),/1.23 km.*4.5%/);
 const cells=leaderboardCells({player:'Rider',duration:65,average_power:210.2,average_heart_rate:144.8},1);
 assert.deepEqual(cells,['1','Rider','0:01:05','210 W','145 bpm']);
 assert.equal(leaderboardCells({player:'Rider',rider_weight:75.5,duration:20},1)[1],'Rider (75.5 kg)');
 assert.equal(leaderboardCells({player:'Rider',duration:20,average_power:null,average_heart_rate:null},2)[3],'—');
});
function dom(){
 class Element{constructor(){this.children=[];this.hidden=true;this.textContent='';}append(...children){this.children.push(...children);}replaceChildren(){this.children=[];}get firstChild(){return this.children[0];}setAttribute(){}getBoundingClientRect(){return {width:0,height:0};}}
 const elements=new Map();return {elements,getElementById(id){if(!elements.has(id))elements.set(id,new Element());return elements.get(id);},createElement(){return new Element();}};
}
test('completion saves before fetching top ten; closing ignores late responses; Auto pilot also posts',async()=>{
 const previous=globalThis.document;globalThis.document=dom();
 try{
  const base={name:'Test climb',segmentId:'climb',duration:65,distance:1234,speed:30,averageGradient:4.5,averagePower:210,averageHeartRate:null};
  const make=practice=>{
   const segment=Object.create(Segments.prototype);Object.assign(segment,{running:true,lastSample:0,attemptOrigin:0,results:[],identity:{player:'Rider'},onChange(){},notify(){},onTrialEnd(){},attempt:{samples:[],push(){this.result={...base,practice};}}});return segment;
  };
  const calls=[],segment=make(false);segment.api=async(input,query)=>{calls.push(input?'POST':query);return input?{}:{segmentId:'climb',results:[{player:'Rider',duration:65,average_power:210,average_heart_rate:null}]};};
  segment.update(1000,{x:0,y:0,z:0,power:200},true);await new Promise(setImmediate);
  assert.deepEqual(calls,['POST','?segment=climb']);assert.equal(document.getElementById('segment-leaderboard-rows').children.length,1);
  assert.equal(segment.results[0].status,'Saved');
  let release;segment.api=()=>new Promise(resolve=>release=resolve);const pending=segment.loadLeaderboard(segment.completedResult);segment.closeLeaderboard();release({segmentId:'climb',results:[]});await pending;assert.equal(document.getElementById('segment-leaderboard').hidden,true);
  const practice=make(true),practiceCalls=[];practice.api=async(input,query)=>{practiceCalls.push(input?'POST':query);return {segmentId:'climb',results:[]};};practice.update(1000,{x:0,y:0,z:0,practice:true},true);await new Promise(setImmediate);assert.deepEqual(practiceCalls,['POST','?segment=climb']);assert.equal(practice.results[0].practice,false);
 }finally{globalThis.document=previous;}
});
test('summary always offers completed segments and removes generic Map point names',()=>{
 const previous=globalThis.document;globalThis.document=dom();try{
  renderSegmentResults([]);assert.equal(document.getElementById('summary-segments').hidden,false);assert.equal(document.getElementById('summary-segments-empty').hidden,false);
  renderSegmentResults([{name:'Climb',distance:1000,duration:60,averagePower:200,averageHeartRate:150}]);assert.equal(document.getElementById('summary-segment-results').children.length,1);assert.equal(document.getElementById('summary-segment-count').textContent,'1');
  assert.equal(summaryLocationName({label:'Map point'}),'');assert.equal(summaryLocationName({label:'Felwood'}),'Felwood');assert.equal(defaultRideName({mapId:530,label:'Map point'}),'Outland ride');
 }finally{globalThis.document=previous;}
});
test('leaderboard rendering caps rows at ten and treats rider names as text',()=>{
 const previous=globalThis.document;globalThis.document=dom();try{
  renderSegmentLeaderboard({name:'Climb',distance:2000,averageGradient:2},Array.from({length:12},()=>({player:'<Rider>',duration:10})), 'Top 10');
  const rows=document.getElementById('segment-leaderboard-rows').children;assert.equal(rows.length,10);assert.equal(rows[0].children[1].textContent,'<Rider>');
 }finally{globalThis.document=previous;}
});
test('5 kg efforts are rejected and a mid-trial weight change cancels the attempt before updating the recorded weight',()=>{
 assert.throws(()=>validateEffort({token:'a'.repeat(64),id:'b'.repeat(32),player:'Rider',riderWeight:5},{segments:[]}),/weight/);
 const segment=Object.create(Segments.prototype);let cancelled=false;
 Object.assign(segment,{running:true,identity:{riderWeight:75},attempt:{},cancel(){cancelled=true;this.attempt=null;},notify(){}});
 segment.setRiderWeight(70);assert.equal(cancelled,true);assert.equal(segment.identity.riderWeight,70);
});

test('Node validation ranks Auto pilot recordings with legacy flags',()=>{
 const segment={id:'climb',name:'Climb',mapId:0,points:[[0,0,0],[100,0,0]],distance:91.44,averageGradient:0,gateWidth:24,corridor:15};
 const result=validateEffort({id:'b'.repeat(32),token:'a'.repeat(64),player:'Rider',riderWeight:75,segmentId:'climb',samples:[[0,-5,0,0,220,155,1],[1,5,0,0,220,155,1],[5,40,0,0,220,155,1],[10,80,0,0,220,155,1],[13,105,0,0,220,155,1]]},{segments:[segment]});
 assert.ok(result.duration>0);assert.equal(result.average_power,220);
});
