import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../public/vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {roofField,detailedBuildings} from '../public/osm-buildings.js';
import {buildingAttributes,readDetail,boundsOf} from '../public/osm-detail.js';
import {buildInfrastructure} from '../public/osm-infrastructure-job.js';
import {localHeights} from '../public/building-context.js';
import {parkingRoads,planParking} from '../public/parking-access.js';
import {localFeatures} from '../public/osm-world.js';
import {groundSections,roadside} from '../public/mallorca-roadside.js?v=alpine-realism1';
import {liveSegments} from '../public/live-roads.js';

const rect=(x,z,w=12,d=12)=>[[x,z],[x+w,z],[x+w,z+d],[x,z+d]];
const home=(id,x,z,t={})=>{
 const p=rect(x,z);
 return {id,p,bounds:boundsOf(p),holes:[],...buildingAttributes(t)};
};
const ray=(root,p,dir)=>new T.Raycaster(new T.Vector3(...p),new T.Vector3(...dir)).intersectObjects(root.children,true)[0]?.distance;
const frame={project:p=>p};
const points=p=>p.map(([lat,lon])=>({lat,lon}));
test('local height mean uses known heights and levels across a tile border, preserving small outbuildings',()=>{
 const houses=[home(1,-10,-20),home(2,-40,-20,{height:12}),home(3,-60,-20,{building:'shed'})];
 const raw=[...houses,home(4,20,-20,{'building:levels':6}),home(5,200,-20,{height:100}),home(6,10,-10,{building:'garage',height:3})];
 const result=localHeights(houses,raw,[[40,10,5,50,false],[10,10,30,51,false]]);
 assert.equal(result[0].h,15);
 assert.equal(result[1].h,12);
 assert.equal(result[2].h,3.1);
 assert.equal(localHeights([{...houses[0],renderHeight:6}],[],[[12,-10,14,9,false]])[0].h,14);
});
test('courtyards stay open, large apartment blocks have walls, small and explicitly pitched roofs still slope',()=>{
 const h=home(1,0,0,{height:12});
 assert.ok(roofField(h.p,h).rise>0);
 assert.equal(roofField(rect(0,0,60,35),h).shape,'flat');
 h.holes=[rect(3,3,6,6)];
 assert.equal(roofField(h.p,h).shape,'flat');
 assert.ok(roofField(h.p,{...h,roofShape:'hipped'}).rise>0);
 const root=new T.Group();
 detailedBuildings(root,[h],()=>0);
 assert.equal(ray(root,[6,20,6],[0,-1,0]),undefined);
 assert.equal(ray(root,[2,20,2],[0,-1,0]),8);
});
const drive={a:[-34,-50],b:[-34,-36],c:'service',id:21,station:0,tunnel:true,tags:{service:'driveway',tunnel:'yes'}};
test('garage approach clips to an actual wall opening and keeps the lintel above a recessed barrier',()=>{
 const h=home(1,-40,-40,{height:11});
 const tail={...drive,a:drive.b,b:[-34,-33]};
 const ways=[drive,tail];
 const detail={rail:()=>false,tags:new Map([[2,drive.tags]])};
 const {local,houses}=buildInfrastructure({sources:[detail,{ways}],east:0,north:0,size:100,vectorHouses:[h]});
 const result=parkingRoads(ways,structuredClone(local.parkingEdits));
 assert.equal(result.length,1);
 assert.deepEqual(result[0].b,[-34,-40]);
 const rows=liveSegments(result,0,0,{service:3},()=>0,detail);
 assert.ok(rows.length&&rows.every(r=>!r.tunnel&&!r.bridge));
 const root=new T.Group();
 detailedBuildings(root,houses,()=>0);
 assert.ok(ray(root,[-34,1.67,-45],[0,0,1])>6);
 assert.ok(ray(root,[-34,1,-45],[0,0,1])<5.4);
 assert.equal(ray(root,[-34,2.85,-45],[0,0,1]),5);
 assert.equal(ray(root,[-37,1.67,-45],[0,0,1]),5);
});
test('through tunnels, building passages, bridges, courtyard paths and connected streets remain untouched',()=>{
 const h=home(1,-40,-40);
 for(const ways of [[{...drive,b:[-34,-18]}],[{...drive,tags:{tunnel:'building_passage'}}],[{...drive,bridge:true}],[drive,{...drive,a:drive.b,b:[-34,-20]}],[{...drive,c:'path'}]]){
  assert.equal(planParking([h],[],ways,null,[]).edits.size,0);
 }
 assert.equal(planParking([{...h,holes:[rect(-37,-37,6,6)]}],[],[drive],null,[]).edits.size,0);
});
test('mapped walls, fencing and hedges keep connected segments and leave gaps at gates and surface driveways',()=>{
 const detail=readDetail([
  {type:'way',id:1,tags:{barrier:'wall',height:'160 cm',width:'.4'},geometry:points([[1,10],[29,10]])},
  {type:'way',id:2,tags:{barrier:'hedge'},geometry:points([[1,20],[29,20]])},
  {type:'relation',id:3,tags:{barrier:'fence'},members:[{ref:4,geometry:points([[1,25],[29,25]])}]},
  {type:'node',id:4,tags:{barrier:'gate',width:4},lat:10,lon:10}
 ],frame);
 const vectors=[{id:10,t:{barrier:'wall'},p:[[29,10],[1,10]]},{id:75,t:{barrier:'wall'},p:[[29,10],[29,15]]}];
 const ways=[{c:'service',a:[22,1],b:[22,29]},{c:'service',a:[5,1],b:[5,29],bridge:true}];
 const data=localFeatures(detail,vectors,30,30,30,ways);
 const {lines}=data;
 assert.equal(lines.length,8);
 assert.equal(lines[0][5],1.6);
 assert.ok(lines.every(([,x,,u])=>x>22||u<22));
 assert.ok(lines.some(([k,x,,u])=>k==='hedge'&&x<5&&u>5));
 assert.ok(!lines.some(([k,x,,u])=>k==='wall'&&x<10&&u>10));
 const root=new T.Group();
 roadside(root,data,(x,z)=>Math.sin(x)+z/10,[],{east:30,north:30});
 assert.equal(root.children.length,3);
 assert.equal(root.children.filter(m=>m.userData.treegenHedge).length,1);
 for(const mesh of root.children)assert.ok(mesh.geometry.attributes.position.array.every(Number.isFinite));
});
test('ground sections sample short runs and refine over a bank, leaving power spans alone',()=>{
 const height=x=>Math.abs(x-10.5)*.8;
 for(const k of ['wall','hedge','fence','guard_rail','retaining_wall','handrail','line']){
  const rows=[...groundSections([[k,0,0,30,0,1]],(x,z)=>[x,z,height(x)])];
  if(k==='line'){assert.equal(rows.length,1);continue;}
  assert.ok(rows.length>10);
  for(const [,a,c] of rows){
   assert.ok(c[0]-a[0]<=3.001);
   assert.equal(a[2],height(a[0]));
   assert.ok(Math.abs((a[2]+c[2])/2-height((a[0]+c[0])/2))<=.12);
  }
 }
});

test('late regional details only append missing barriers and gates, skipping duplicate vector records',()=>{
 const detail={features:[
  {id:101,t:{barrier:'wall'},p:[[2,1],[25,1]]},
  {id:102,t:{barrier:'fence'},p:[[2,5],[25,5]]},
  {id:103,t:{barrier:'gate'},node:true,p:[[14,5]]},
  {id:104,t:{highway:'street_lamp'},node:true,p:[[10,8]]}
 ]};
 const tile={objects:[{id:1011,t:{barrier:'wall'},p:[[2,1],[25,1]]}],ways:[]};
 const result=buildInfrastructure({sources:[detail,tile],east:30,north:30,size:30,barriersOnly:true});
 assert.deepEqual(result.lines.map(l=>l[0]),['fence','fence']);
 assert.deepEqual(result.props.map(p=>p[0]),['gate']);
 assert.ok(result.lines[0][3]<13&&result.lines[1][1]>15);
});
test('very small buildings and utility types never inherit urban tower heights, explicit heights win',()=>{
 const tiny={...home(8,0,0),p:rect(0,0,4,4),bounds:[0,0,4,4],renderHeight:22};
 const raw=[home(9,20,20,{height:27}),home(10,40,40,{height:30})];
 assert.equal(localHeights([tiny],raw)[0].h,3.8);
 assert.equal(localHeights([{...tiny,h:11,explicitHeight:true}],raw)[0].h,11);
 assert.equal(localHeights([{...home(8,0,0),kind:'toilets'}],raw)[0].h,3.1);
});
