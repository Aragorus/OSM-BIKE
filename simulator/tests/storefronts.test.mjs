import test from 'node:test';
import assert from 'node:assert/strict';
import {business,planStorefronts} from '../public/storefront-plan.js';
import {readDetail,detailQuery} from '../public/osm-detail.js';
import {buildInfrastructure,infrastructureSender,infrastructureReceiver} from '../public/osm-infrastructure-job.js';
import {Pbf} from '../public/vendor/geo.js';
import {decodeVectors} from '../public/earth-stream.js?v=alpine-realism1';
const house={id:100,osmId:10,bounds:[5,5,25,15],p:[[5,5],[25,5],[25,15],[5,15]],h:8};
const road={a:[0,19],b:[30,19],c:'minor'};
const cafe=(x,z,name='Café Æble')=>({id:x,name,type:'cafe',style:'cafe',p:[[x,z]]});
const plan=(pois,h=house)=>planStorefronts([h],pois,[road],[])[0].shops??[];
test('real shop names survive character normalization, and vacant, elevated and unnamed shops are excluded',()=>{
 assert.equal(business({shop:'bakery',name:'  Bäckerei   Süd '}).name,'Bäckerei Süd');
 assert.equal(business({amenity:'pharmacy',name:'Φαρμακείο'}).style,'pharmacy');
 for(const tags of [{shop:'bakery'},{shop:'vacant',name:'Vacant'},{shop:'clothes',name:'Upstairs',level:'2'},{amenity:'bench',name:'Seat'}])assert.equal(business(tags),undefined);
 assert.ok(detailQuery('1,2,3,4').includes('nwr[shop][name]'));
});
test('both polygon windings select the same street-facing wall and reject isolated points, courtyards and upper parts',()=>{
 for(const p of [house.p,house.p.slice().reverse()]){
  const [shop]=plan([cafe(12,10)],{...house,p});
  assert.equal(p[shop.edge][1],15);assert.equal(p[(shop.edge+1)%4][1],15);
 }
 assert.equal(plan([cafe(30,10)]).length,0);
 assert.equal(plan([cafe(12,10)],{...house,base:3}).length,0);
 assert.equal(plan([cafe(12,10)],{...house,holes:[[[10,8],[14,8],[14,12],[10,12]]]}).length,0);
});
test('multiple shops fit the same frontage with one name per store and no source mutation',()=>{
 const shops=plan([cafe(10,14),{...cafe(11,14),vector:true},cafe(19,14,'Bistro')]);
 assert.equal(shops.length,2);
 assert.equal(shops[0].edge,shops[1].edge);
 assert.ok(Math.abs(shops[0].x-shops[1].x)>(shops[0].width+shops[1].width)/2);
 assert.equal(house.shops,undefined);
});
test('building tags, sign name and mapped entrance survive the worker path and tile reloads',()=>{
 const detail=readDetail([{type:'way',id:10,tags:{building:'retail',shop:'bicycle',name:'Cicli di Vigo'},geometry:house.p.concat([house.p[0]]).map(([lat,lon])=>({lat,lon}))},
  {type:'node',id:1,tags:{entrance:'main'},lat:16,lon:15}],{project:p=>p});
 const job={east:40,north:40,size:40,vectorHouses:[],sources:[detail,{ways:[road]}]};
 const send=infrastructureSender(),receive=infrastructureReceiver();
 for(let i=0;i<2;i++){
  const result=receive(structuredClone(send(job)));
  assert.deepEqual(result,buildInfrastructure(job));
  const [shop]=result.houses[0].shops;
  assert.equal(shop.name,'Cicli di Vigo');assert.equal(shop.style,'bike');assert.ok(shop.door!=null);
 }
});
test('named vector POIs supply fallback stores when Overpass detail is unavailable',()=>{
 const pbf=new Pbf();
 pbf.writeMessage(3,(_,layer)=>{
  layer.writeStringField(1,'poi');layer.writeVarintField(15,2);
  for(const [k,v] of [['class','shop'],['subclass','florist'],['name','Fiori']]){
   layer.writeStringField(3,k);layer.writeMessage(4,(str,b)=>b.writeStringField(1,str),v);
  }
  layer.writeMessage(2,(_,f)=>{f.writeVarintField(1,99);f.writePackedVarint(2,[0,0,1,1,2,2]);f.writeVarintField(3,1);f.writePackedVarint(4,[9,20,28]);},null);
 },null);
 const tile=decodeVectors(pbf.finish(),{world:(x,z)=>[x*4096,z*4096]},0,0);
 const job={east:40,north:40,size:40,vectorHouses:[house],sources:[null,{...tile,ways:[road]}]};
 const [shop]=buildInfrastructure(job).houses[0].shops;
 assert.equal(shop.style,'florist');assert.equal(shop.name,'Fiori');
});
import {drawShop} from '../public/storefronts.js';
test('door decals leave the display clear while cafe names stay on fascias',()=>{
 for(const style of ['fashion','salon','optics','cafe']){
  const text=[];
  const ctx=new Proxy({measureText:()=>({width:75}),fillText:(name,x,y)=>text.push({name,x,y}),
   createLinearGradient:()=>({addColorStop(){}}),createRadialGradient:()=>({addColorStop(){}})},
   {get:(o,k)=>o[k]??(()=>{})});
  const result=drawShop(ctx,{name:'Atelier A',style});
  assert.equal(result.sticker,style!=='cafe');
  assert.ok(text.length&&text.every(t=>style==='cafe'?t.y<32:t.y>144));
 }
});
import {shopGlassMaterial} from '../public/storefronts.js';
import * as T from '../public/vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {attachHouseFade} from '../public/vista-material.js';
test('glass shares live sky uniforms through building fade and excludes decal geometry',()=>{
 const sky={uTime:{value:4},uHorizon:{value:new T.Color('red')},uClouds:{value:null}};
 const mat=shopGlassMaterial(null,sky),mesh=new T.Mesh(new T.BufferGeometry(),mat);
 attachHouseFade(mesh,{value:new T.Vector3()});
 const shader={...T.ShaderLib.lambert,uniforms:{}};
 mat.onBeforeCompile(shader);
 assert.equal(shader.uniforms.uShopClock,sky.uTime);
 assert.equal(shader.uniforms.uClouds,sky.uClouds);
 assert.equal(shader.uniforms.uHorizon,sky.uHorizon);
 assert.match(shader.fragmentShader,/reflect\(-eye,normal\)/);
 assert.match(shader.fragmentShader,/vHouseFade/);
 assert.match(shader.vertexShader,/vShopPane=shopPane/);
 mat.dispose();mesh.geometry.dispose();
});
test('store displays do not draw baked glow or glare gradients',()=>{
 const ctx=new Proxy({measureText:()=>({width:63}),createRadialGradient:()=>assert.fail('lamp'),createLinearGradient:()=>assert.fail('glare')},{get:(o,k)=>o[k]??(()=>{})});
 for(const style of ['cafe','pharmacy','bike','fashion','salon'])drawShop(ctx,{name:'Testing',style});
});
const block={id:102,osmId:10,bounds:[0,0,40,16],p:[[0,0],[40,0],[40,16],[0,16]],h:12};
const streets=[{a:[-5,24],b:[48,24],c:'minor'},{a:[-8,-10],b:[-8,30],c:'minor'}];
const shop=(x,z,name,type,style,number)=>({id:name,name,type,style,number,p:[[x,z]]});
const address=(x,z,number)=>({id:number,p:[[x,z]],t:{'addr:housenumber':number,entrance:'main'}});
test('parametric storefronts reserve space by store size and wrap corner windows without another doorway',()=>{
 const list=[shop(30,14,'Market','supermarket','market'),shop(9,14,'Boutique','clothes','fashion')];
 const [h]=planStorefronts([block],list,streets,[]);
 const m=h.shops.find(p=>p.name==='Market'),b=h.shops.find(p=>p.name==='Boutique');
 assert.ok(m.width>2*b.width);
 assert.ok(Math.abs(m.x-b.x)>(m.width+b.width)/2);
 const corner=[{...shop(2,14,'Corner Cafe','cafe','cafe'),outdoor:'yes'},shop(25,14,'Salon','hairdresser','salon')];
 const [c]=planStorefronts([block],corner,streets,[]);
 const windows=c.shops.find(p=>p.windowOnly);
 assert.equal(windows.name,'Corner Cafe');
 assert.equal(windows.edge,3);
 assert.equal(windows.door,null);
 assert.ok(c.shops.some(s=>s.seats?.length));
 assert.deepEqual(planStorefronts([block],corner.slice().reverse(),streets,[]),[c]);
});
test('shared address has a separate numbered entrance and multiple distinct businesses',()=>{
 const stores=[shop(20,14,'A','clothes','fashion','12'),shop(20,14,'B','cafe','cafe','12'),shop(20,14,'C','florist','florist','12')];
 const [h]=planStorefronts([block],stores,streets,[address(20,16,'12')]);
 assert.equal(h.shops.length,3);
 assert.deepEqual(h.addressDoors,[{edge:2,x:20,width:1.35,number:'12'}]);
 for(const s of h.shops)assert.ok(Math.abs(s.x-20)>(s.width+1.35)/2);
 assert.ok(h.shops.some(s=>s.x<20)&&h.shops.some(s=>s.x>20));
 const [single]=planStorefronts([block],[],streets,[address(27,16,'25A')]);
 assert.deepEqual(single.addressDoors,[{edge:2,x:13,width:1.35,number:'25A'}]);
});
test('outdoor seating observes no-seating tags, narrow pavements and fences',()=>{
 const cafe={...shop(15,14,'Cafe','cafe','cafe'),outdoor:'yes'};
 assert.ok(planStorefronts([block],[cafe],streets,[])[0].shops.some(s=>s.seats?.length));
 assert.ok(!planStorefronts([block],[{...cafe,outdoor:'no'}],streets,[])[0].shops.some(s=>s.seats?.length));
 const narrow=[{a:[-5,19],b:[48,19],c:'minor'}];
 assert.ok(!planStorefronts([block],[cafe],narrow,[])[0].shops.some(s=>s.seats?.length));
 assert.ok(!planStorefronts([block],[cafe],streets,[],[],[['fence',0,17,40,17,1]])[0].shops.some(s=>s.seats?.length));
});
test('address-only OSM nodes are requested and late details can enrich storefronts without rebuilding the streets',()=>{
 const detail=readDetail([{type:'node',id:9,tags:{'addr:housenumber':'28','addr:street':'Test Street'},lat:29,lon:16}],{project:p=>p});
 assert.ok(detailQuery('1,2,3,4').includes('node["addr:housenumber"]'));
 const {houses}=buildInfrastructure({sources:[detail,{ways:streets}],east:50,north:50,size:80,facadeHouses:[block],barriersOnly:true});
 assert.equal(houses[0].addressDoors[0].number,'28');
 assert.equal(houses[0].h,12);
});
