import test from 'node:test';
import assert from 'node:assert/strict';
import {sqlTable,joinCreatureDatabase} from '../scripts/world-database.mjs';
import {AmbientNPCs} from '../public/ambient-npcs.js';
import {Scene} from '../public/vendor/three.module.js';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {attachPreparedCreatures} from '../scripts/prepare-outland.mjs';

const table=(name,columns,rows)=>`CREATE TABLE \`${name}\` (\n${columns.map(c=>'  `'+c+'` text').join(',\n')}\n) ENGINE=MyISAM;\ninsert  into \`${name}\`(${columns.map(c=>'`'+c+'`').join(',')}) values ${rows};\n`;
const sql=table('creature_template',['Entry','Name','SubName','DisplayId1','Scale','CreatureType','NpcFlags','InhabitType','MovementType','Rank'],"(100,'Test, Talbuk','',123,1,1,0,1,1,0)")+
 table('creature',['guid','id','map','spawnMask','phaseMask','position_x','position_y','position_z','orientation','spawndist','MovementType'],"(1,100,530,1,1,'-100','200','50',1.5,5,1),(2,100,530,1,2,-100,200,50,0,0,0),(3,100,571,1,1,10,20,30,0,0,0)");

test('Wrath INSERT statements with column lists and quoted commas parse without executing SQL',()=>{
 const rows=sqlTable(sql,'creature_template');assert.equal(rows.length,1);assert.equal(rows[0].Name,'Test, Talbuk');
 assert.throws(()=>sqlTable(sql,'creature; DROP TABLE'),/Invalid SQL table/);
});
test('Wrath spawn import selects map and base phase and converts WoW coordinates',()=>{
 const data=joinCreatureDatabase(sql,{maps:[530]});assert.equal(data.all.length,1);
 assert.deepEqual(data.templates[100].displays,[123]);
 assert.deepEqual(data.all[0].row.slice(0,8),[1,[100],200,50,-100,1.5,5,1]);
 assert.equal(joinCreatureDatabase(sql).all.length,0);
 assert.equal(joinCreatureDatabase(sql,{maps:[571]}).all[0].row[0],3);
});
test('ambient renderer loads a continent NPC catalog and registers direct creature files',async t=>{
 const catalog={mapId:530,build:'3.4.3.54261',creatureBuild:'3.4.3.54261',templates:{},tiles:{},appearances:{1:{model:123,textures:[456],extra:0}},renderModels:{},creatureFiles:{}};
 t.mock.method(globalThis,'fetch',async()=>Response.json(catalog));
 const registered=[],pack={terrain:{build:catalog.build},creatureCatalogUrl:'https://wowbike.test/creatures/catalog.json',registerAssetFiles:ids=>registered.push(...ids),assetUrl:id=>'https://wago.tools/api/casc/'+id};
 const npcs=new AmbientNPCs(new Scene(),{x:0,z:0},{});
 await npcs.setLocation({mapId:530},pack);
 assert.equal(npcs.catalog.mapId,530);assert.ok(npcs.creatureModels);assert.ok(registered.includes(123));assert.ok(registered.includes(456));
 assert.equal(npcs.creatureDirectory.href,'https://wowbike.test/creatures/');
 await npcs.setLocation({mapId:571},{terrain:pack.terrain,creatureCatalogUrl:null});
 assert.equal(npcs.catalog,null);assert.equal(npcs.creatureModels,null);npcs.dispose();
});

test('map rebuild retains only a matching prepared NPC catalog and counts covered tiles',async t=>{
 const directory=await mkdtemp(join(tmpdir(),'wowbike-npcs-'));
 t.after(()=>rm(directory,{recursive:true,force:true}));
 const catalog={mapId:530,terrain:{build:'3.4.3.54261',tiles:[{x:18,y:36}]},preparation:{}};
 await attachPreparedCreatures(catalog,directory);assert.equal(catalog.creatures,undefined);
 await mkdir(join(directory,'creatures'));
 const path=join(directory,'creatures/catalog.json');
 const npc={mapId:530,build:catalog.terrain.build,creatureBuild:catalog.terrain.build,tiles:{'530/18/36':50,'530/19/36':20}};
 await writeFile(path,JSON.stringify(npc));await attachPreparedCreatures(catalog,directory);
 assert.deepEqual(catalog.creatures,{catalog:'creatures/catalog.json',build:npc.build});assert.equal(catalog.preparation.npcSpawns,50);
 delete catalog.creatures;await writeFile(path,JSON.stringify({...npc,build:'1.2.3.4'}));
 await attachPreparedCreatures(catalog,directory);assert.equal(catalog.creatures,undefined);
});
