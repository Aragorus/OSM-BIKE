import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Cover as C} from '../public/earth-cover.js?v=alpine-realism1';
import {readDetail,vegetationKind,plantMeta,streetscapeQuery} from '../public/osm-detail.js';
import {forestLeafType,coniferForm,broadleafForm} from '../public/tree-species.js';
import {mergeVegetationZones,forestTreeSite,standTagsAt} from '../public/forest-stands.js';
import {treeClimate,treeForm} from '../public/tree-habitat.js';
import {procSpeciesAt} from '../public/proctree-vegetation.js?v=alpine-realism1';
import {woodlandLibrary} from '../public/woodland.js?v=nvidia-bark-1';
import * as T from '../public/vendor/three.module.js?v=0.1.0-alpha.3-outland';
const grid={latitude:57.6,longitude:10.4,east:0,north:0};
const zone=(tags,bounds=[-400,-400,0,0],holes=[])=>({code:C.wood,t:{landuse:'forest',...tags},bounds,rings:[[[bounds[0],bounds[1]],[bounds[2],bounds[1]],[bounds[2],bounds[3]],[bounds[0],bounds[3]]],...holes]});
const climate=treeClimate(grid);
function render(point,g=grid){const [x,z,y,h,k,inferred,exp,meta]=forestTreeSite(point,g,C.wood);const form=treeForm(climate,x,z,y,h,k,inferred,exp,meta,true);return [form,procSpeciesAt(form.kind,meta,g,climate,x,z,C.wood,y)];}
test('modern and legacy OSM leaf tags and tagged polygons survive both detail providers',()=>{
 for(const [t,leaf,k] of [[{leaf_type:'needleleaved'},'needleleaved',0],[{wood:'coniferous'},'needleleaved',0],[{wood:'deciduous'},'broadleaved',1],[{leaf_type:'mixed'},'mixed',undefined]]){
  assert.equal(forestLeafType(t),leaf);assert.equal(vegetationKind(t),k);assert.equal(plantMeta(t).leafType,leaf);
  const ring=zone(t).rings[0];const detail=readDetail([{type:'way',id:10,tags:{landuse:'forest',...t},geometry:[...ring,ring[0]].map(([lat,lon])=>({lat,lon}))}],{project:p=>p});
  assert.equal(detail.vegetation.length,1);assert.equal(forestLeafType(detail.vegetation[0].t),leaf);
 }
 assert.equal(forestLeafType({leaf_cycle:'deciduous'}),undefined);
 assert.match(streetscapeQuery('0,0,1,1'),/wr\[natural=wood\].*wr\[landuse=forest\]/);
});
test('tagged stands are taxonomically constrained and mixed stands select both leaf groups',()=>{
 const points=Array.from({length:350},(_,i)=>[-10-i%19*19,-10-Math.floor(i/19)*19,30,10,i%2,true,false]);
 for(const leaf of ['needleleaved','broadleaved','mixed']){
  const g={...grid,vegetationZones:[zone({leaf_type:leaf})]};
  const result=points.map(point=>render(point,g));
  const tags=new Set(result.map(([,s])=>s.tags.includes('conifer')?'conifer':'broadleaf'));
  if(leaf==='mixed')assert.deepEqual(tags,new Set(['conifer','broadleaf']));
  else assert.deepEqual(tags,new Set([leaf==='needleleaved'?'conifer':'broadleaf']));
  assert.ok(result.every(([f,s])=>s.kind==='tree'&&s.regions.includes('europe')&&(s.tags.includes('conifer')?coniferForm(f.kind):broadleafForm(f.kind))));
  assert.deepEqual(result,points.map(point=>render(point,g)));
 }
});
test('detail wins over generalized vector stands, holes and mapped individual species are respected',()=>{
 const vector=zone({leaf_type:'broadleaved'}),detail=zone({leaf_type:'needleleaved'},[-200,-200,-10,-10],[[[-100,-100],[-50,-100],[-50,-50],[-100,-50]]]);
 const g={...grid,vegetationZones:mergeVegetationZones([detail],[vector])};
 assert.equal(standTagsAt(g.vegetationZones,-20,-20).leaf_type,'needleleaved');assert.equal(standTagsAt(g.vegetationZones,-70,-70).leaf_type,'broadleaved');
 const mapped=[-20,-20,12,17,1,false,false,{surveyed:true,individual:true,species:'Quercus robur',mapped:true}];
 assert.equal(forestTreeSite(mapped,g,C.wood),mapped);assert.equal(render(mapped,g)[1].name,'English Oak');
 const mappedGenus=[-20,-20,12,17,0,false,false,{individual:true,species:'Larix',leafType:'needleleaved'}];assert.match(render(mappedGenus,g)[1].botanicalName,/^Larix /);
 const shrubs=[-20,-20,12,2,2,true,false];assert.equal(forestTreeSite(shrubs,g,C.wood),shrubs);
});
test('late forest metadata reclassifies existing hillside sites and legacy impostors without moving them',()=>{
 const point=[-20,-20,12,10,1,true,false];const g={...grid,vegetationZones:[],cover:new Uint8Array(65536).fill(C.wood)};
 const base=forestTreeSite(point,g,C.wood);assert.equal(base,point);
 g.vegetationZones=[zone({leaf_type:'needleleaved',height:'12'})];const late=forestTreeSite(point,g,C.wood);
 assert.deepEqual(late.slice(0,3),point.slice(0,3));assert.equal(late[3],12);assert.equal(late[4],0);
 const library=woodlandLibrary(),root=new T.Group();library.populate(root,[point],g,true);
 assert.equal(root.children.length,1);assert.match(root.children[0].name,/Fir/i);library.dispose();
});
