import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../public/vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {buildingDesign,buildingContextResolver,buildingEnvironment,prepareBuildingDesign} from '../public/building-generator.js';
import {buildingAttributes,readDetail,boundsOf,inside} from '../public/osm-detail.js';
import {clearBuildingRoads,earthRoadWidths} from '../public/building-road-clearance.js';
import {roofField,detailedBuildings} from '../public/osm-buildings.js';
import {prepareRoof} from '../public/roof-plan.js';
import {structuredRoof} from '../public/roof-surfaces.js';
import {buildInfrastructure,infrastructureSender,infrastructureReceiver} from '../public/osm-infrastructure-job.js';
import {createArchitectureLibrary} from '../public/architecture.js';
import {readFileSync} from 'node:fs';
const rect=(x,z,w,d)=>[[x,z],[x+w,z],[x+w,z+d],[x,z+d]];
const home=(id,p,t={})=>({id,p,bounds:boundsOf(p),holes:[],...buildingAttributes(t)});
const env={latitude:55.7,longitude:12.5,elevation:30,relief:8};
const rural={landUse:'rural',density:2,frontEdge:0};
const manifest=JSON.parse(readFileSync(new URL('../public/assets/retro-architecture/regional-materials.json',import.meta.url)));
test('context-aware rules distinguish use, apartment blocks, utilities and explicit tags',()=>{
 const p=rect(0,0,20,13),h=home(1,p,{building:'yes',height:'8'});
 for(const [landUse,type] of [['industrial','industrial'],['commercial','commercial'],['residential','house'],['rural','farmhouse']]){
  assert.equal(buildingDesign(h,env,{landUse,density:10}).archetype,type);
 }
 assert.equal(buildingDesign({...h,h:18},env,rural).archetype,'block');
 assert.equal(buildingDesign(home(2,rect(0,0,3,4),{building:'yes',height:'3'}),env,rural).archetype,'utility');
 assert.equal(buildingDesign(home(3,p,{building:'house',height:'8'}),env,{landUse:'industrial'}).archetype,'house');
 const tagged=home(4,p,{building:'house',height:'8','roof:shape':'skillion','roof:height':'1.4','building:material':'brick','addr:country':'DK'});
 const design=buildingDesign(tagged,{...env,latitude:46,longitude:11},rural);
 assert.equal(design.region,'danish');assert.equal(design.roofShape,'skillion');
 assert.equal(tagged.wallMaterial,'brick');assert.equal(roofField(p,{...tagged,design}).rise,1.4);
});
test('climate and measured terrain change architectural family and silhouette deterministically',()=>{
 const h=home(100,rect(0,0,12,8),{building:'house',height:'8'});
 const flat=buildingDesign(h,{latitude:46.5,longitude:11.5,elevation:400,relief:8},rural);
 const high=buildingDesign(h,{latitude:46.5,longitude:11.5,elevation:1450,relief:180},rural);
 const desert=buildingDesign(h,{latitude:25.2,longitude:55.3,elevation:40,relief:4},rural);
 const tropic=buildingDesign(h,{latitude:13.8,longitude:100.5,elevation:40,relief:4},rural);
 assert.notEqual(flat.family,high.family);assert.equal(high.family,'alpine');assert.equal(high.upperWood,true);
 assert.equal(desert.family,'arid');assert.equal(desert.roofShape,'flat');assert.equal(desert.parapet,true);
 assert.equal(tropic.family,'tropical');assert.notEqual(tropic.roofShape,'flat');assert.ok(tropic.eave>desert.eave);
 assert.deepEqual(tropic,buildingDesign(structuredClone(h),{latitude:13.8,longitude:100.5,elevation:40,relief:4},rural));
 const heights=Float32Array.from({length:4225},(_,i)=>i/65*4+800);
 assert.ok(buildingEnvironment(46,11,heights).relief>150);
});
test('mapped land-use polygons with holes and road frontage drive context',()=>{
 const p=rect(10,10,12,8),h=home(1,p,{building:'yes'});
 const zones=[{rings:[rect(-50,-50,200,200)],t:{landuse:'residential'}},
  {osmId:'way/3',rings:[rect(0,0,50,50)],t:{landuse:'commercial'}}];
 const road={a:[-5,25],b:[60,25],c:'minor'};
 let context=buildingContextResolver(zones,[h],[road])(h);
 assert.equal(context.landUse,'commercial');assert.equal(context.landUseSource,'mapped');assert.equal(context.frontEdge,2);
 zones[1].rings.push(rect(5,5,30,30));
 context=buildingContextResolver(zones,[h],[road])(h);assert.equal(context.landUse,'residential');
});
test('inferred courtyard roof follows wings and does not fill the interior',()=>{
 const p=rect(0,0,40,26),hole=rect(8,7,24,12),h={...home(10,p,{building:'apartments',height:14}),holes:[hole]};
 const planned=prepareRoof(prepareBuildingDesign(h,env,{landUse:'residential',density:20}));
 assert.equal(planned.design.roofShape,'hipped');
 assert.ok(planned.roofPlan);const field=roofField(p,planned);
 const shape=structuredRoof(planned,field,14-field.rise);assert.ok(shape);
 const group=new T.Group();detailedBuildings(group,[planned],()=>0,[],false,env);
 assert.equal(group.children.length,1);group.updateMatrixWorld(true);
 assert.equal(new T.Raycaster(new T.Vector3(20,30,13),new T.Vector3(0,-1,0)).intersectObjects(group.children).length,0);
 const bbox=group.children[0].geometry; bbox.computeBoundingBox();assert.ok(bbox.boundingBox.max.y<=14.001);
});
test('road clearance clips only the conflicting solid to the generated width; retains grade separations',()=>{
 const p=rect(0,0,18,14),h=home(1,p,{building:'house',height:7});
 const way={id:80,a:[-10,7],b:[30,7],c:'minor',tags:{width:'6'}};
 const parts=clearBuildingRoads([h],[way],{},new Map());
 assert.equal(parts.length,2);
 assert.ok(parts.every(q=>q.roadClipped&&q.h===7&&q.id===1));
 assert.ok(parts.every(q=>q.p.every(v=>v[1]<=3.841||v[1]>=10.159)));
 for(const pass of [{tunnel:true},{bridge:true},{layer:1},{tags:{tunnel:'building_passage'}},{tags:{covered:'yes'}},{tags:{location:'underground'}}])
  assert.deepEqual(clearBuildingRoads([h],[{...way,...pass}],{},new Map()),[h]);
 assert.deepEqual(clearBuildingRoads([{...h,base:4}],[way],{},new Map()),[{...h,base:4}]);
 const outside={...way,a:[-5,-2],b:[25,-2],tags:{width:'4'}};
 const [trim]=clearBuildingRoads([h],[outside],{},new Map());assert.ok(trim.p.every(q=>q[1]>=.159));
 assert.ok(earthRoadWidths.minor===5);
});
test('worker carries land context and late tags replace inferred facade and roof without losing surveyed data',()=>{
 const p=rect(10,10,20,12),vector=home(500,p,{building:'yes'}),zones=[{rings:[rect(0,0,90,90)],bounds:[0,0,90,90],t:{landuse:'industrial'}}];
 const tile={ways:[],objects:[],zones};
 const input={sources:[null,tile],east:100,north:100,size:100,vectorHouses:[vector],heightSamples:[],environment:env,widths:earthRoadWidths};
 const send=infrastructureSender(),receive=infrastructureReceiver();
 const initial=receive(structuredClone(send(input)));
 assert.equal(initial.houses[0].design.archetype,'industrial');
 const raw=readDetail([{type:'way',id:50,tags:{building:'house',height:11,'roof:shape':'gabled','roof:height':3,'building:material':'stone'},geometry:[...p,p[0]].map(([lat,lon])=>({lat,lon}))}],{project:p=>p});
 const late=receive(structuredClone(send({...input,sources:[raw,tile],upgrade:true})));
 assert.equal(late.houses[0].design.archetype,'house');assert.equal(late.houses[0].h,11);
 assert.equal(late.houses[0].roofShape,'gabled');assert.equal(late.houses[0].wallMaterial,'stone');
 assert.deepEqual(late.houses,buildInfrastructure({...input,sources:[raw,tile]}).houses);
});
test('architecture details stay batched, within height and decorative geometry budget',async()=>{
 const arch=createArchitectureLibrary(manifest,{loadTexture:async()=>new T.Texture()});
 const group=new T.Group(),h=home(100,rect(0,0,12,9),{building:'house',height:'8','building:levels':'2'});
 detailedBuildings(group,[h],()=>0,[],false,{...env,buildingEnvironment:{latitude:46.5,longitude:11.5,elevation:1400,relief:200}},arch);
 await arch.ready();assert.equal(group.children.length,1);
 const mesh=group.children[0],g=mesh.geometry;g.computeBoundingBox();
 assert.ok(g.boundingBox.max.y<=8.001);assert.ok(g.attributes.position.count/3<220);
 assert.ok(g.attributes.position.array.every(Number.isFinite));
 assert.equal(mesh.userData.buildingArchetypes['alpine/farmhouse'],1);
 assert.equal(g.attributes.archUV.count,g.attributes.position.count);
 mesh.material.dispose();mesh.geometry.dispose();
});
test('new facade details never intrude into a tall mapped storefront',()=>{
 const h={...home(70,rect(0,0,12,12),{building:'apartments',height:10,'building:levels':5,'roof:shape':'flat'}),shops:[{edge:0,x:6,width:8,style:'retail',name:'Mapped shop'}]};
 const root=new T.Group();detailedBuildings(root,[h],()=>0,[],false,env);
 const pos=root.children[0].geometry.attributes.position;
 const lower=[],upper=[];
 for(let i=0;i<pos.count;i++){
  const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i);
  if(x>2&&x<10&&z<-.035&&z>-.12){if(y<3)lower.push(y);else upper.push(y);}
 }
 assert.equal(lower.length,0);assert.ok(upper.length);
});
