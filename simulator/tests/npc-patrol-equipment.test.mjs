import test from 'node:test';
import assert from 'node:assert/strict';
import {patrolPosition,npcTemplateKey} from '../public/npc-patrols.js';
import {creatureCandidates} from '../public/creature-spawns.js';
import {importPatrols} from '../scripts/npc-patrol-catalog.mjs';
import {equipmentResolver} from '../scripts/npc-equipment.mjs';
import {AmbientNPCs} from '../public/ambient-npcs.js';
import {Scene} from '../public/vendor/three.module.js';

const route={speed:2,points:[[0,0,0,0,0],[10,0,0,3,1]]};
test('patrols interpolate, wait at waypoints, close their loop and resume deterministically',()=>{
 assert.equal(patrolPosition(route,2).x,4);
 const stop=patrolPosition(route,6);assert.equal(stop.x,10);assert.equal(stop.state,'idle');assert.equal(stop.heading,Math.PI+1);
 assert.equal(patrolPosition(route,10).x,6);assert.equal(patrolPosition(route,13).x,0);
 assert.deepEqual(patrolPosition(route,123,42),patrolPosition(route,123,42));
 assert.equal(patrolPosition({points:[[0,0,0],[0,0,0]],speed:2},0),null);
});
const sqlTable=(name,cols,values)=>'CREATE TABLE `'+name+'` (\n'+cols.map(c=>'`'+c+'` text').join(',\n')+'\n) ENGINE=MyISAM;\nINSERT INTO `'+name+'` VALUES '+values+';\n';
test('per-spawn patrols override template paths, sort points and convert native coordinates',()=>{
 const sql=sqlTable('creature_movement',['Id','Point','PositionX','PositionY','PositionZ','WaitTime','Orientation','ScriptId'],'(7,2,100,800,3,2000,1,123),(7,1,100,100,3,0,0,0)')+
  sqlTable('creature_movement_template',['Entry','PathId','Point','PositionX','PositionY','PositionZ','WaitTime','Orientation','ScriptId'],'(10,0,1,100,200,3,0,0,0),(10,0,2,100,300,3,0,0,0)');
 const row=[7,[10],100,3,100,0,0,2,0,0,0,-1],tiles={'571/31/31':[row]},coverage=new Set(['571/31/31','571/30/31']);
 const result=importPatrols(sql,571,tiles,{10:{walkSpeed:1}},coverage);
 assert.equal(row[12],'7');assert.deepEqual(result.patrols[7].points[0],[100,3,100,0,0]);
 assert.ok(tiles['571/30/31'].some(r=>r[0]===7));assert.deepEqual(result.diagnostics.unexecutedWaypointScripts,[123]);
});
test('routes crossing unavailable tiles are excluded instead of teleporting through missing terrain',()=>{
 const sql=sqlTable('creature_movement',['Id','Point','PositionX','PositionY','PositionZ'],'(7,1,100,100,3),(7,2,100,1500,3)');
 const tiles={'571/31/31':[[7,[10],100,3,100,0,0,2]]};
 const result=importPatrols(sql,571,tiles,{10:{walkSpeed:1}},new Set(['571/31/31']));
 assert.deepEqual(result.patrols,{});assert.deepEqual(result.diagnostics.outsideCoveragePatrols,[7]);
});
test('equipment overrides distinguish NPCs sharing a display and explicit zero removes held equipment',()=>{
 const catalog={templates:{10:{displays:[20],equipment:5}},appearances:{20:{model:30,equipment:[{slot:11,model:40}]}},equipment:{5:[{slot:1,model:50}],6:[{slot:0,model:60}]}};
 const candidate=override=>creatureCandidates([{spawns:[[1,[10],0,0,0,0,0,0,0,0,0,override]]}],catalog,0,0,90)[0];
 assert.equal(candidate(-1).appearance.equipment.length,2);
 assert.equal(candidate(0).appearance.equipment.length,1);
 assert.equal(candidate(6).appearance.equipment[1].model,60);
 assert.notEqual(npcTemplateKey(candidate(-1)),npcTemplateKey(candidate(6)));
});
test('equipment resolves race/sex helmets, both shoulder sides and item-to-display hand models',()=>{
 const tables={Item:[{ID:1,InventoryType:14}],ItemAppearance:[{ID:2,ItemDisplayInfoID:3}],ItemModifiedAppearance:[{ItemID:1,ItemAppearanceModifierID:0,ItemAppearanceID:2}],ItemDisplayInfo:[{ID:3,ModelResourcesID_0:30,ModelMaterialResourcesID_0:300},{ID:4,ModelResourcesID_0:40},{ID:5,ModelResourcesID_0:50,ModelResourcesID_1:50}],ModelFileData:[{ModelResourcesID:30,FileDataID:31},{ModelResourcesID:40,FileDataID:41},{ModelResourcesID:40,FileDataID:42},{ModelResourcesID:50,FileDataID:51},{ModelResourcesID:50,FileDataID:52}],ComponentModelFileData:[{ID:41,RaceID:1,GenderIndex:0,PositionIndex:-1},{ID:42,RaceID:1,GenderIndex:1,PositionIndex:-1},{ID:51,RaceID:0,GenderIndex:2,PositionIndex:0},{ID:52,RaceID:0,GenderIndex:2,PositionIndex:1}],NpcModelItemSlotDisplayInfo:[{NpcModelID:6,ItemSlot:0,ItemDisplayInfoID:4},{NpcModelID:6,ItemSlot:1,ItemDisplayInfoID:5}],TextureFileData:[{UsageType:0,MaterialResourcesID:300,FileDataID:301}]};
 const resolver=equipmentResolver(tables),outfit=resolver.outfit({ID:6,DisplayRaceID:1,DisplaySexID:1});
 assert.equal(outfit.helmet,true);assert.deepEqual(outfit.equipment.map(e=>[e.slot,e.model]),[[11,42],[6,51],[5,52]]);
 assert.equal(resolver.hands([1,0,0])[0].slot,0);assert.equal(resolver.hands([1,0,0])[0].texture,301);
 resolver.hands([999,0,0]);assert.ok(resolver.unresolved.has('item:999'));
});
test('nearby patrol candidates use their current route position, with duplicate route tiles deduplicated',()=>{
 const npcs=new AmbientNPCs(new Scene(),{x:0,z:0},{}),row=[1,[10],9000,0,9000,0,0,2,0,0,0,-1,'1'];
 npcs.catalog={templates:{10:{displays:[20]}},appearances:{20:{model:30}},patrols:{1:route}};
 npcs.tiles.set('a',{spawns:[row],controller:new AbortController()});npcs.tiles.set('b',{spawns:[row],controller:new AbortController()});
 const candidates=npcs.patrolCandidates(0,0,0);assert.equal(candidates.length,1);assert.ok(candidates[0].distance<10);assert.equal(candidates[0].row[0],1);
 npcs.dispose();
});
