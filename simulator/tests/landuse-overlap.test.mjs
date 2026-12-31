import test from 'node:test';
import assert from 'node:assert/strict';
import {mergeBuildings} from '../public/osm-footprints.js';
import {Cover as C,coverCode,mapCover} from '../public/earth-cover.js?v=alpine-realism1';
import {readDetail} from '../public/osm-detail.js';
import {hillside} from '../public/hillside.js?v=alpine-realism1';
import {decodeVectors} from '../public/earth-stream.js?v=alpine-realism1';
import {Pbf} from '../public/vendor/geo.js';
import {detailedBuildings} from '../public/osm-buildings.js';
import {Group} from '../public/vendor/three.module.js?v=0.1.0-alpha.3-outland';

const rect=(l,b,r,t)=>[[l,b],[r,b],[r,t],[l,t]];
const house=(id,l,extra={})=>({id,p:rect(l,10,l+20,30),bounds:[l,10,l+20,30],...extra});
test('slightly different copies across a tile seam have a single owner and retain distinct floors',()=>{
  const a=house(1,89.8),b=house(2,90.2,{explicitHeight:true,h:12});
  const floor=house(3,90.2,{base:12,h:18,part:true});
  const wing=house(4,110.2);
  const left=mergeBuildings([a,b,wing],null,100,100,100);
  const right=mergeBuildings([wing,b,a],null,200,100,100);
  assert.deepEqual([...left,...right].map(h=>h.id).sort(),[2,4]);
  const detail={buildings:[a,b,floor,wing]};
  const both=[100,200].flatMap(e=>mergeBuildings([house(50,89.9)],detail,e,100,100));
  assert.deepEqual(both.map(h=>h.id).sort(),[2,3,4]);
});

test('remove buried volumes while retaining courtyard buildings and upper floors',()=>{
  const outer=house(1,10,{h:14});
  const inner={id:2,p:rect(14,14,18,18),bounds:[14,14,18,18],h:8};
  const upper={...inner,id:3,base:14,h:20};
  const ids=list=>mergeBuildings(list,null,100,100,100).map(b=>b.id).sort();
  assert.deepEqual(ids([inner,upper,outer]),[1,3]);
  assert.deepEqual(ids([inner,{...outer,holes:[rect(12,12,22,22)]}]),[1,2]);
});

test('a shared wall only extends above the neighbouring flat roof for either winding',()=>{
  for(const reversed of [true,false]){
    const root=new Group(),right=rect(10,0,20,10);
    detailedBuildings(root,[{p:rect(0,0,10,10),flat:true,h:8,levels:2},
      {p:reversed?right.reverse():right,flat:true,h:14,levels:4}],()=>0);
    const pos=root.children[0].geometry.attributes.position;
    const shared=[];
    for(let i=0;i<pos.count;i+=3){
      const indices=[i,i+1,i+2];
      if(indices.every(j=>pos.getX(j)===10))shared.push(...indices.map(j=>pos.getY(j)));
    }
    assert.equal(shared.length,6);
    assert.equal(Math.min(...shared),8);
    assert.equal(Math.max(...shared),14);
  }
});

test('vector 2D shells marked hide_3d are not extruded alongside their parts',()=>{
  const bytes=new Pbf();
  bytes.writeMessage(3,(_,layer)=>{
    layer.writeStringField(1,'building');layer.writeVarintField(15,2);
    layer.writeStringField(3,'hide_3d');
    layer.writeMessage(4,(_,value)=>value.writeBooleanField(7,true),null);
    for(const id of [1,2])layer.writeMessage(2,(_,f)=>{
      f.writeVarintField(1,id);if(id===1)f.writePackedVarint(2,[0,0]);
      f.writeVarintField(3,3);f.writePackedVarint(4,[9,20,20,26,40,0,0,40,39,0,15]);
    },null);
  },null);
  const grid={world:(x,z)=>[x*4096,z*4096],at:(x,z)=>[x/4096,z/4096]};
  assert.deepEqual(decodeVectors(bytes.finish(),grid,0,0).houses.map(h=>h.id),[2]);
});

test('mapped fields and orchards override a coarse forest while water and holes survive',()=>{
  const points=p=>p.map(([lat,lon])=>({lat,lon}));
  const field=readDetail([{type:'way',id:80,tags:{landuse:'farmland'},
    geometry:points([...rect(10,10,240,240),[10,10]])}],{project:p=>p});
  const zones=[{code:C.wood,rings:[rect(0,0,256,256)]},...field.areas,
    {code:C.orchard,rings:[rect(20,20,40,40)]},{code:C.water,rings:[rect(55,55,77,77)]}];
  field.areas[0].rings.push(rect(80,80,100,100));
  for(const list of [zones,zones.slice().reverse()]){
    const grid={};mapCover(grid,list,256,256,256,1);
    const code=i=>grid.cover[(255-i)*257];
    assert.equal(code(30),C.orchard);assert.equal(code(60),C.water);
    assert.equal(code(90),C.wood);assert.equal(code(110),C.farm);
  }
  assert.equal(coverCode('landuse',{class:'farmland',surface:'grass'}),C.farm);
});

test('satellite-inferred hillside trees respect the fine parcel boundary',()=>{
  const grid={east:0,north:0,land:new Uint8Array(4096).fill(C.wood),
    satellite:{forest:new Float32Array(4096).fill(1)},cover:new Uint8Array(256**2).fill(C.farm)};
  const trees=[];
  hillside(grid,grid.land,[],[],trees,()=>50);
  assert.equal(trees.length,0);
  grid.cover.fill(C.wood);hillside(grid,grid.land,[],[],trees,()=>50);
  assert.ok(trees.length>0);
});
