import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from '../public/vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {mergeFacadeDetails,createArchitectureLibrary} from '../public/architecture.js';
import {buildingColours} from '../public/building-colours.js';
import {METRES_PER_WORLD_UNIT as M} from '../public/units.js';
import {buildingDesign} from '../public/building-generator.js';
import {detailedBuildings} from '../public/osm-buildings.js';
import {facadeDetailPlan,ivySlot,laundrySlot,intersectsFacade,streetLaundryLines,planterBox} from '../public/facade-details.js';
const json=name=>JSON.parse(readFileSync(new URL('../public/assets/retro-architecture/'+name,import.meta.url)));
const base=json('regional-materials.json'),details=json('facade-details.json'),manifest=mergeFacadeDetails(base,details);
const grid={latitude:39.921334,longitude:15.763695},rect=(x=0,z=0,w=18,h=15)=>[[x,z],[x+w,z],[x+w,z+h],[x,z+h]];
const houses=()=>Array.from({length:60},(_,i)=>({id:100+i,osmId:100+i,p:rect((i%10)*24,Math.floor(i/10)*20),h:10,levels:3,kind:'house'}));
test('supplemental facade atlas has unique padded entries and real ProcThreeTree plant cards',()=>{
 assert.equal(manifest.pages.length,6);
 assert.equal(new Set(manifest.materials.map(m=>m.id)).size,manifest.materials.length);
 assert.equal(details.materials.filter(m=>m.source==='ProcThreeTree MIT').length,5);
 for(const [i,m] of details.materials.entries()){
  const [x,y,w,h]=m.rectPx;
  assert.ok(x>=16&&y>=16&&x+w<=1008&&y+h<=1008);
  assert.deepEqual(m.uvRect,[x/1024,1-(y+h)/1024,w/1024,h/1024]);
  for(const n of details.materials.slice(i+1)){const [a,b,c,d]=n.rectPx;assert.ok(x+w+16<=a||a+c+16<=x||y+h+16<=b||b+d+16<=y);}
 }
 assert.ok(details.groups.flowers.every(id=>id.startsWith('proc-')));
 assert.equal(readFileSync(new URL('../public/assets/retro-architecture/'+details.page.file,import.meta.url)).subarray(1,4).toString(),'PNG');
});
test('Italian material and colour variation is stable even for string IDs, and explicit colour/material win',()=>{
 const arch=createArchitectureLibrary(manifest,{loadTexture:async()=>new T.Texture()});
 const results=houses().map(h=>{h.osmId='way/'+h.osmId;h.design=buildingDesign(h,grid,{landUse:'residential'});return [h,buildingColours(h,grid),arch.select(h,buildingColours(h,grid),false)];});
 assert.ok(new Set(results.map(r=>r[1].wall)).size>=30);
 assert.ok(new Set(results.map(r=>r[2].wall.id)).size>=9);
 assert.ok(new Set(results.map(r=>r[0].design.wall)).size>=2);
 const h={...results[0][0],wallColor:'#aabbcc',wallMaterial:'stone'};
 assert.equal(buildingColours(h,grid).wall,'#aabbcc');
 assert.equal(arch.select(h,buildingColours(h,grid),false).wall.category,'masonry');
 assert.deepEqual(arch.select(h,buildingColours(h,grid),false),arch.select({...h,id:99},buildingColours(h,grid),false));
});
test('only suitable houses are eligible; slots are between windows and outside blocked rectangles',()=>{
 const home={id:115,p:rect(),design:{family:'italian',archetype:'house'}};
 assert.ok(facadeDetailPlan(home,details.groups).groups);
 for(const h of [{...home,roadClipped:true},{...home,part:true},{...home,design:{family:'industrial',archetype:'industrial'}},{...home,design:{family:'italian',archetype:'utility'}}])assert.equal(facadeDetailPlan(h,details.groups).groups,null);
 const windows=[{d:2,y:4,w:1.6,h:1.5,level:1},{d:5,y:4,w:1.6,h:1.5,level:1}];
 const entry={runtimeSize:[128,32]},clear=(d,y,w,h)=>!intersectsFacade(d,y,w,h,windows,.06);
 const laundry=laundrySlot(windows,entry,7,clear);assert.ok(laundry);assert.ok(clear(laundry.d,laundry.y,laundry.w,laundry.h));
 assert.equal(laundrySlot(windows,entry,7,()=>false),null);
 assert.ok(ivySlot(10,0,6,{runtimeSize:[128,128]},()=>true,77));
 assert.equal(ivySlot(10,0,6,{runtimeSize:[128,128]},()=>false,77),null);
});
test('details use one extra batch, no rectangular decal shadows, very low triangle budget; roads suppress details',async()=>{
 const arch=createArchitectureLibrary(manifest,{loadTexture:async()=>new T.Texture()}),g=new T.Group();
 detailedBuildings(g,houses(),()=>0,[],false,grid,arch);await arch.ready();
 assert.equal(g.children.length,2);
 const [building,decor]=g.children,counts=building.userData.facadeDetails;
 assert.ok(counts.laundry>0&&counts.ivy>0&&counts.flowers>0);
 assert.equal(decor.castShadow,false);
 assert.equal(decor.geometry.attributes.position.count/3,2*(counts.laundry+counts.ivy+counts.flowers));assert.ok(decor.geometry.attributes.position.count/3<=384);
 assert.ok(decor.geometry.attributes.archMeta.array.every((v,i)=>i%2===0?v===5:v===6));
 const blocked=new T.Group();
 detailedBuildings(blocked,houses(),()=>0,[],false,{...grid,clearRoad:()=>false},arch);
 assert.equal(blocked.children.length,1);assert.deepEqual(blocked.children[0].userData.facadeDetails,{laundry:0,ivy:0,flowers:0});
 for(const m of [...g.children,...blocked.children]){m.geometry.dispose();m.material.dispose();}
});

test('street laundry spans opposing facades only with clearance on narrow roads',()=>{
 const width=5,span=8,depth=12,root=0;
 const grid={east:0,north:0,laundryRoads:[Object.assign([-4/M,0,-4/M,-12/M,width/M],{roadClass:'minor'})]};
 const h=(id,x,w)=>({h:{id,p:rect(x,0,w,depth),design:{family:'mallorcan',archetype:'house'}},eave:7.3,floor:root});
 let pair,lines;
 for(let i=1;i<80;i++){pair=[h(i,-10,10),h(i+100,span,10)];lines=streetLaundryLines(pair,grid,()=>0);if(lines.length)break;}
 assert.equal(lines.length,1);const line=lines[0];
 assert.ok(line.span===span&&line.top-line.sag-line.drop>=line.clearance);
 assert.equal(streetLaundryLines([pair[0]],grid,()=>0).length,0);
 assert.equal(streetLaundryLines(pair,grid,()=>3).length,0);
 assert.equal(streetLaundryLines(pair,{...grid,laundryRoads:[Object.assign([...grid.laundryRoads[0]],{roadClass:'primary'})]},()=>0).length,0);
});
test('window planter includes two end walls, base, soil and a centred planting position',()=>{
 const faces=[],box=planterBox({quad:(...args)=>faces.push(args)},(d,y,depth)=>[d,y,depth],0,1,3);
 assert.equal(faces.length,10);
 assert.ok(faces.some(f=>f.slice(0,4).every(p=>p[0]===0)));
 assert.ok(faces.some(f=>f.slice(0,4).every(p=>p[0]===1)));
 assert.ok(faces.some(f=>f.slice(0,4).every(p=>p[1]===3)));
 assert.ok(box.centreDepth>.06&&box.centreDepth<.33&&box.soilY<3.2);
});
test('ivy root follows actual ground, even below the building floor',()=>{
 const slot=ivySlot(10,4,10,{runtimeSize:[128,128]},()=>true,123,()=>2.8);
 assert.ok(slot&&Math.abs(slot.y-2.81)<.00001);
 assert.equal(ivySlot(10,4,10,{runtimeSize:[128,128]},()=>false,123,()=>2.8),null);
});
