import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {spawnSync,spawn} from 'node:child_process';
import {csvRecords,wdtTiles,zoneForArea,mainlandZone,diffuseIds,ZONES,pngRGBA} from '../scripts/outland-catalog.mjs';
import {createContinentPack} from '../public/continent-pack.js';
import {inflateSync} from 'node:zlib';
import {pathToFileURL} from 'node:url';
import {ZONES as NORTHREND_ZONES,zoneForArea as northrendZone,wdtTiles as northrendWdt} from '../scripts/northrend-catalog.mjs';

const chunk=(tag,data)=>{const b=Buffer.alloc(data.length+8);b.write([...tag].reverse().join(''));b.writeUInt32LE(data.length,4);data.copy(b,8);return b;};
const u32=n=>{const b=Buffer.alloc(4);b.writeUInt32LE(n);return b;};
const ab=b=>b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);
function wdt(){const main=Buffer.alloc(4096*8),maid=Buffer.alloc(4096*32),index=30*64+30;main.writeUInt32LE(1,index*8);for(const [offset,id]of [[0,100],[4,101],[12,102],[28,103]])maid.writeUInt32LE(id,index*32+offset);return Buffer.concat([chunk('MVER',u32(18)),chunk('MPHD',u32(4)),chunk('MAIN',main),chunk('MAID',maid)]);}

test('CSV preserves quoted names, CRLF and escaped quotes',()=>{
  assert.deepEqual(csvRecords('\uFEFFID,Name\r\n1,"one, two"\r\n2,"say ""hi"""\r\n'),[{ID:'1',Name:'one, two'},{ID:'2',Name:'say "hi"'}]);
  assert.throws(()=>csvRecords('ID,Name\n1,"bad'),/Unclosed/);
  assert.throws(()=>csvRecords('<html>error</html>'),/ID column/);
});
test('WDT membership and offsets match the existing Forever resolver',()=>{
  assert.deepEqual(wdtTiles(ab(wdt())),[{mapId:530,x:30,y:30,fileDataID:100,objectId:101,textureId:102,minimapId:103,terrainFlags:4}]);
  assert.throws(()=>wdtTiles(ab(wdt().subarray(0,200))),/Truncated/);
});
test('mainland follows parent AreaIDs and excludes islands and cycles',()=>{
  const areas=new Map([[123,{ParentAreaID:'3483'}],[456,{ParentAreaID:'123'}],[6457,{ParentAreaID:'3430'}],[7,{ParentAreaID:'8'}],[8,{ParentAreaID:'7'}]]);
  assert.equal(zoneForArea(456,areas),'Hellfire Peninsula');assert.equal(zoneForArea(6457,areas),null);assert.equal(zoneForArea(7,areas),null);
  assert.equal(zoneForArea(3703,areas),'Terokkar Forest');
  assert.equal(mainlandZone([{areaId:456},{areaId:3521},{areaId:3521}],areas),'Zangarmarsh');
});
test('texture IDs support modern MDID and filename MTEX',()=>{
  assert.deepEqual(diffuseIds(ab(chunk('MDID',u32(104))),new Map()),[104]);
  assert.deepEqual(diffuseIds(ab(chunk('MTEX',Buffer.from('Tileset\\test.blp\0'))),new Map([['tileset/test.blp',104]])),[104]);
  assert.throws(()=>diffuseIds(ab(chunk('MTEX',Buffer.from('missing.blp\0'))),new Map()),/no texture ID/);
});
test('overview PNG retains RGBA pixels',()=>{
  const b=pngRGBA(1,1,new Uint8Array([10,20,30,255]));assert.equal(b.toString('ascii',1,4),'PNG');
  assert.deepEqual([...inflateSync(b.subarray(41,b.length-16))],[0,10,20,30,255]);
});
test('Northrend uses map 571 and its own area hierarchy',()=>{
  assert.equal(northrendWdt(ab(wdt()))[0].mapId,571);
  assert.equal(northrendZone(123,new Map([[123,{ParentAreaID:'3537'}]])),'Borean Tundra');
  assert.equal(northrendZone(4395,new Map()),'Dalaran');
  assert.equal(northrendZone(4201,new Map()),'Grizzly Hills');
  assert.equal(northrendZone(3483,new Map()),null);
  assert.equal(northrendZone(3979,new Map()),null);
});
for(const config of [
  {mapId:530,directory:'Expansion01',areaId:3483,zones:ZONES,script:'outland'},
  {mapId:571,directory:'Northrend',areaId:3537,zones:NORTHREND_ZONES,script:'northrend'}
])test(`${config.directory}: offline preparation validates terrain/scenery and preserves catalog on failure`,async()=>{
  const {mapId,directory,areaId,zones,script}=config;
  const dir=await mkdtemp(join(tmpdir(),'wow-outland-test-')),output=join(dir,'output');
  try{
    await writeFile(join(dir,'Map.csv'),`ID,Directory\n${mapId},${directory}\n`);
    await writeFile(join(dir,'AreaTable.csv'),'ID,ParentAreaID,AreaName_lang\n'+[...zones].map(([id,name])=>`${id},0,${name}`).join('\n'));
    const code=directory.toLowerCase();
    await writeFile(join(dir,'listfile.csv'),`1;world/maps/${code}/${code}.wdt\n104;tileset/test.blp\n`);
    await writeFile(join(dir,'1.bin'),wdt());
    const header=Buffer.alloc(128);header.writeUInt32LE(areaId,52);header.writeFloatLE(2*1600/3,104);header.writeFloatLE(2*1600/3,108);
    await writeFile(join(dir,'100.bin'),Buffer.concat([chunk('MVER',u32(18)),chunk('MCNK',Buffer.concat([header,chunk('MCVT',Buffer.alloc(580))]))]));
    await writeFile(join(dir,'101.bin'),chunk('MVER',u32(18)));
    await writeFile(join(dir,'102.bin'),Buffer.concat([chunk('MVER',u32(18)),chunk('MDID',u32(104)),chunk('MCNK',chunk('MCLY',Buffer.alloc(16)))]));
    const blp=Buffer.alloc(152);blp.write('BLP2');blp.writeUInt32LE(1,4);blp[8]=3;blp[9]=8;blp.writeUInt32LE(1,12);blp.writeUInt32LE(1,16);blp.writeUInt32LE(148,20);blp.writeUInt32LE(4,84);blp.set([3,2,1,255],148);
    await writeFile(join(dir,'103.bin'),blp);await writeFile(join(dir,'104.bin'),blp);
    const args=[`scripts/prepare-${script}.mjs`,'--offline','--terrain-only','--source='+dir,'--listfile='+join(dir,'listfile.csv'),'--output='+output];
    const run=spawnSync(process.execPath,args,{cwd:resolve('.'),encoding:'utf8'});
    assert.equal(run.status,0,run.stdout+run.stderr);
    let installed=await readFile(join(output,'manifest.json'),'utf8');const pack=JSON.parse(installed);
    assert.equal(createContinentPack(mapId,pack).tiles.size,1);assert.equal(pack.terrain.build,'3.4.3.54261');assert.equal(pack.preparation.terrainOnly,true);
    assert.equal(pack.terrain.tiles[0].mapId,mapId);
    assert.deepEqual(Object.keys(pack.minimap.tiles),[`${mapId}/30/30`]);
    assert.equal((await readFile(join(output,pack.overview))).toString('ascii',1,4),'PNG');
    const placement=Buffer.alloc(64);placement.writeUInt32LE(105);placement.writeUInt16LE(8,56);
    await writeFile(join(dir,'101.bin'),Buffer.concat([chunk('MVER',u32(18)),chunk('MODF',placement)]));
    const mohd=Buffer.alloc(64);mohd.writeUInt32LE(1,4);
    await writeFile(join(dir,'105.bin'),Buffer.concat([chunk('MVER',u32(17)),chunk('MOHD',mohd),chunk('MOGI',Buffer.alloc(32)),chunk('GFID',u32(106))]));
    await writeFile(join(dir,'106.bin'),chunk('MOGP',Buffer.alloc(68)));
    const full=spawnSync(process.execPath,args.filter(a=>a!=='--terrain-only').concat('--validate-assets'),{cwd:resolve('.'),encoding:'utf8'});
    assert.equal(full.status,0,full.stdout+full.stderr);
    assert.equal(await readFile(join(output,'manifest.previous.json'),'utf8'),installed);
    installed=await readFile(join(output,'manifest.json'),'utf8');
    const fullPack=JSON.parse(installed);assert.equal(createContinentPack(mapId,fullPack).objects.models[105].groups[0].file,106);
    assert.equal(fullPack.preparation.terrainOnly,false);
    const previewDir=join(output,'preview');
    const previewArgs=args.filter(a=>!a.startsWith('--output=')).concat(['--preview','--tile=30,30','--output='+previewDir]);
    const preview=spawnSync(process.execPath,previewArgs,{cwd:resolve('.'),encoding:'utf8'});
    assert.equal(preview.status,0,preview.stdout+preview.stderr);
    const previewManifest=JSON.parse(await readFile(join(previewDir,'manifest.json'),'utf8'));
    assert.equal(previewManifest.delivery,'local');
    assert.equal(previewManifest.preparation.preview,true);
    assert.equal(await readFile(join(output,'manifest.json'),'utf8'),installed);
    const loaded=createContinentPack(mapId,previewManifest,{baseUrl:pathToFileURL(join(previewDir,'manifest.json'))});
    assert.equal((await readFile(new URL(loaded.assetUrl(104)))).toString('ascii',0,4),'BLP2');
    assert.equal((await readFile(new URL(loaded.overviewUrl))).toString('ascii',1,4),'PNG');
    await writeFile(join(dir,'104.bin'),Buffer.from('invalid BLP'));
    const failed=spawnSync(process.execPath,args,{cwd:resolve('.'),encoding:'utf8'});
    assert.equal(failed.status,1);assert.equal(await readFile(join(output,'manifest.json'),'utf8'),installed);
    const catalogDir=join(output,'catalog');
    const catalogArgs=args.filter(a=>a!=='--terrain-only'&&!a.startsWith('--output=')).concat(['--output='+catalogDir]);
    const refs=spawnSync(process.execPath,catalogArgs,{cwd:resolve('.'),encoding:'utf8'});
    assert.equal(refs.status,0,refs.stdout+refs.stderr);
    const refPack=JSON.parse(await readFile(join(catalogDir,'manifest.json'),'utf8'));
    assert.equal(createContinentPack(mapId,refPack).tiles.size,1);
    assert.equal(refPack.relayFallback,false);assert.equal(refPack.objects.pending[105].type,'wmo');
    assert.equal(Object.keys(refPack.objects.models).length,0);
    assert.throws(()=>createContinentPack(mapId,{...pack,overview:'../../escape.png'}),/overview filename/);
  }finally{await rm(dir,{recursive:true,force:true});}
});
test('local server serves app, Outland road network and rejects unknown pack assets',async()=>{
  const child=spawn(process.execPath,['scripts/serve.mjs'],{cwd:resolve('.'),env:{...process.env,PORT:'0'},stdio:['ignore','pipe','pipe']});
  let errors='';child.stderr.on('data',d=>errors+=d);
  try{
    const url=await new Promise((ok,fail)=>{let output='';const timer=setTimeout(()=>fail(Error('Server startup timed out: '+errors)),15000);child.stdout.on('data',d=>{output+=d;const match=output.match(/http:\/\/127\.0\.0\.1:\d+/);if(match){clearTimeout(timer);ok(match[0]);}});child.on('exit',code=>{clearTimeout(timer);fail(Error('Server exited '+code+': '+errors));});});
    assert.equal((await fetch(url+'/')).status,200);
    const network=await fetch(url+'/shared-roads.php?network=530');assert.equal(network.status,200,await network.clone().text());assert.equal((await network.json()).graph.mapId,530);
    const north=await fetch(url+'/shared-roads.php?network=571');assert.equal(north.status,200,await north.clone().text());assert.equal((await north.json()).graph.mapId,571);
    assert.equal((await fetch(url+'/relay.php?path=/api/continent/530/file/999&build=test&revision=test')).status,404);
    assert.equal((await fetch(url+'/continents.php')).status,404);
    assert.equal((await fetch(url+'/.wowbike-data/road-patches.json')).status,404);
    assert.equal((await fetch(url+'/multiplayer.php')).status,200);
  }finally{child.kill();}
});
