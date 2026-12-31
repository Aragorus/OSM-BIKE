import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,copyFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,dirname,sep} from 'node:path';
import {spawn,spawnSync} from 'node:child_process';
import {createServer} from 'node:net';
const php=process.env.PHP_BINARY;
test('PHP segment completion stores the new effort before returning a top-ten table with power and heart rate',{skip:!php,timeout:30000},async()=>{
 const directory=await mkdtemp(join(tmpdir(),'wowbike-segment-php-'));let server;
 try{
  for(const name of ['segments.php','segment-validation.php','continents.php','shared-time-trials.php'])await copyFile(new URL('../public/'+name,import.meta.url),join(directory,name));
  await mkdir(join(directory,'data'));await copyFile(new URL('../public/data/continents.json',import.meta.url),join(directory,'data','continents.json'));
  await writeFile(join(directory,'data','segments.json'),JSON.stringify({segments:[{id:'climb',name:'Test climb',mapId:0,points:[[0,0,0],[100,0,0]],distance:91.44,averageGradient:0,gateWidth:24,corridor:15}]}));
  const flags=['-n','-d','extension_dir='+join(dirname(php),'ext'),'-d','extension=pdo_sqlite'];
  const prepare=spawnSync(php,[...flags,'-r',"$db=new PDO('sqlite:'.$argv[1]);$db->exec('CREATE TABLE segment_efforts(id TEXT PRIMARY KEY,segment_id TEXT,owner TEXT,player TEXT,rider_weight REAL,duration REAL,speed REAL,average_gradient REAL,average_power REAL,average_heart_rate REAL,created INTEGER)');$q=$db->prepare('INSERT INTO segment_efforts VALUES(?,?,?,?,?,?,?,?,?,?,?)');for($i=1;$i<=15;$i++)$q->execute([(string)$i,'climb','old','Rider '.$i,70,100+$i,20,0,$i===1?null:200,$i===1?null:150,$i]);",join(directory,'segments.sqlite')],{windowsHide:true,encoding:'utf8'});
  assert.equal(prepare.status,0,prepare.stderr+prepare.stdout);
  const socket=createServer();await new Promise(r=>socket.listen(0,'127.0.0.1',r));const port=socket.address().port;await new Promise(r=>socket.close(r));
  server=spawn(php,[...flags,'-S','127.0.0.1:'+port,'-t',directory],{windowsHide:true,env:{...process.env,WOWBIKE_DATA_DIR:directory}});
  await new Promise((ok,fail)=>{const timer=setTimeout(()=>fail(Error('PHP startup timed out')),10000);server.once('error',error=>{clearTimeout(timer);fail(error);});server.stderr.on('data',data=>{if(String(data).includes('Development Server')){clearTimeout(timer);ok();}});});
  const endpoint='http://127.0.0.1:'+port+'/segments.php';
  const light=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:'c'.repeat(32),token:'a'.repeat(64),segmentId:'climb',player:'Light Rider',riderWeight:5,samples:[]})});assert.equal(light.status,400);assert.match((await light.json()).error,/weight/);
  const saved=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:'b'.repeat(32),token:'a'.repeat(64),segmentId:'climb',player:'New Rider',riderWeight:70,samples:[[0,-5,0,0,220,155,1],[1,5,0,0,220,155,0],[5,40,0,0,220,155,0],[10,80,0,0,220,155,0],[13,105,0,0,220,155,0]]})});
  assert.equal(saved.status,201,await saved.clone().text());
  const response=await fetch(endpoint+'?segment=climb'),data=await response.json();assert.equal(response.status,200);assert.equal(data.results.length,10);
  assert.equal(data.results[0].player,'New Rider');assert.equal(data.results[0].rider_weight,70);assert.equal(data.results[0].average_power,220);assert.equal(data.results[0].average_heart_rate,155);
  assert.equal(data.results[1].average_power,null);assert.equal(data.results[1].average_heart_rate,null);
  assert.equal((await fetch(endpoint+'?segment=missing')).status,404);
  assert.equal((await (await fetch(endpoint)).json()).leaders[0].winner.player,'New Rider');
 }finally{
  if(server&&server.exitCode===null){const exited=new Promise(r=>server.once('exit',r));server.kill();await exited;}
  const target=resolve(directory);assert.ok(target.startsWith(resolve(tmpdir())+sep)&&target.includes('wowbike-segment-php-'));await rm(target,{recursive:true,force:true});
 }
});
