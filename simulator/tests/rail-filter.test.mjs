import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../public/vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {Pbf} from '../public/vendor/geo.js';
import {decodeVectors} from '../public/earth-stream.js?v=alpine-realism1';
import {readDetail} from '../public/osm-detail.js';
import {infrastructure} from '../public/osm-infrastructure.js';

// Tiny transportation tile with a two-point line for each property set.
function transport(rows){
  const tile=new Pbf();
  tile.writeMessage(3,(rows,layer)=>{
    layer.writeStringField(1,'transportation');
    layer.writeVarintField(15,2);
    let k=0;
    for(const [id,t] of rows.entries()){
      const tags=[];
      for(const [key,value] of Object.entries(t)){
        layer.writeStringField(3,key);
        layer.writeMessage(4,(value,v)=>v.writeStringField(1,value),value);
        tags.push(k,k);k++;
      }
      layer.writeMessage(2,(_,f)=>{
        f.writeVarintField(1,id+1);f.writePackedVarint(2,tags);
        f.writeVarintField(3,2);f.writePackedVarint(4,[9,20,20,10,40,0]);
      },null);
    }
  },rows);
  return tile.finish();
}

test('vector tunnel flags are checked before rail attributes are discarded',()=>{
  const bytes=transport([
    {class:'rail',subclass:'rail',brunnel:'tunnel'},
    {class:'transit',subclass:'subway'},
    {class:'transit',subclass:'metro'},
    {class:'rail',subclass:'light_rail',layer:'-1'},
    {class:'rail',subclass:'rail',brunnel:'bridge',layer:'-1'},
    {class:'transit',subclass:'tram'},
    {class:'rail',subclass:'light_rail'},
    {class:'secondary',brunnel:'tunnel'}
  ]);
  const {objects,ways}=decodeVectors(bytes,{world:(x,z)=>[x*4096,z*4096]},0,0);
  assert.deepEqual(objects.map(f=>f.id),[5,6,7]);
  assert.equal(objects[0].t.bridge,'yes');
  assert.equal(objects[0].t.layer,'-1');
  assert.equal(ways.length,1);assert.equal(ways[0].tunnel,true);
});

test('OSM detail omits buried rail but keeps surface tracks, shared roads and guard rails',()=>{
  const geometry=[{lat:0,lon:0},{lat:0,lon:20}];
  const elements=[
    {railway:'rail',location:'underground'},{railway:'tram',level:'-2'},
    {railway:'subway'},{railway:'rail',tunnel:'yes'},
    {railway:'light_rail',tunnel:'no'},{railway:'rail',bridge:'yes'},
    {barrier:'guard_rail'},{railway:'tram',highway:'secondary',tunnel:'yes'}
  ].map((tags,id)=>({id,type:'way',tags,geometry}));
  const data=readDetail(elements,{project:p=>p});
  assert.deepEqual(data.features.filter(f=>f.t.railway).map(f=>f.id),[4,5]);
  assert.ok(data.features.some(f=>f.t.barrier==='guard_rail'));
  assert.ok(data.roads.has(7));
});

test('prepared underground rail creates no ballast, sleepers or rails',()=>{
  const root=new T.Group(),p=[[0,0],[10,10]];
  infrastructure(root,[{kind:'rail_subway',t:{},p},{kind:'rail_rail',t:{layer:-1},p}],()=>assert.fail('sampled hidden track'),{});
  assert.equal(root.children.length,0);
});

test('dedicated cycleway does not imply a track on both sides',()=>{
  const bytes=transport([{class:'path',subclass:'cycleway',surface:'paved'}]);
  const {ways}=decodeVectors(bytes,{world:(x,z)=>[x*4096,z*4096]},0,0);
  assert.equal(ways.length,1);
  assert.equal(ways[0].subclass,'cycleway');
  assert.equal(ways[0].tags.cycleway,undefined);
});
