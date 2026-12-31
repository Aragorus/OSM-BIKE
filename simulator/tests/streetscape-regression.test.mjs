import test from 'node:test';
import assert from 'node:assert/strict';
import {Pbf} from '../public/vendor/geo.js';
import {decodeVectors} from '../public/earth-stream.js?v=alpine-realism1';
import {earthFrame} from '../public/earth-track.js';
import {roadDetails} from '../public/road-details.js';
import {business,planStorefronts} from '../public/storefront-plan.js';
import {readDetail,streetscapeQuery} from '../public/osm-detail.js';
import {buildInfrastructure,infrastructureSender,infrastructureReceiver} from '../public/osm-infrastructure-job.js';
import {localFeatures} from '../public/osm-world.js';
const frame={project:p=>p};
const h={id:100,osmId:10,kind:'apartments',bounds:[0,0,40,16],p:[[0,0],[40,0],[40,16],[0,16]],h:12};
const ways=[{a:[-5,24],b:[48,24],c:'minor'}];
const address=(number,x,z,entrance)=>({node:true,id:number,p:[[x,z]],t:{'addr:housenumber':number,entrance}});
const coffeeTags={amenity:'cafe',name:'Coffee Collective Sankt Hans Torv',level:'-1',outdoor_seating:'yes'};
const points=p=>p.map(([lat,lon])=>({lat,lon}));
test('Coffee Collective is admitted by outdoor seating evidence, but unrelated basement and upper floor shops stay hidden',()=>{
  const cafe=business(coffeeTags);
  assert.equal(cafe.style,'cafe');
  for(const tags of [{level:'-2'},{level:'1'},{outdoor_seating:'no'},{outdoor_seating:undefined},{outdoor_seating:'roof'},{location:'underground'}])
    assert.equal(business({...coffeeTags,...tags}),undefined);
  const detail=readDetail([{type:'node',id:8092337139,tags:coffeeTags,lat:16,lon:14}],frame);
  const [building]=planStorefronts([h],detail.businesses,ways,[address('28',20,16,'main')]);
  assert.ok(building.shops.some(s=>s.name===coffeeTags.name));
  assert.equal(building.addressDoors[0].number,'28');
  assert.ok(building.shops.some(s=>s.seats?.length));
});
test('only explicit street-compatible outdoor seating permits pavement furniture',()=>{
  for(const outdoor of [undefined,'no','roof','balcony','garden','courtyard','separate','terrace','patio']){
    const poi={...business({...coffeeTags,level:'0',outdoor_seating:outdoor}),id:'coffee',p:[[15,14]]};
    assert.ok(!planStorefronts([h],[poi],ways,[])[0].shops.some(s=>s.seats?.length),outdoor);
  }
  for(const outdoor of ['yes','sidewalk','pedestrian_zone']){
    const poi={...business({...coffeeTags,level:'0',outdoor_seating:outdoor}),id:'coffee',p:[[15,14]]};
    assert.ok(planStorefronts([h],[poi],ways,[])[0].shops.some(s=>s.seats?.length),outdoor);
  }
});
test('residential numbers attach to a mapped main entrance and are not swallowed by a shop with the same address',()=>{
  const numbered={...h,number:'28',street:'Street'};
  const shop={...business({shop:'clothes',name:'Clothes','addr:housenumber':'28'}),id:'s',p:[[20,14]]};
  const entrances=[{node:true,id:1,p:[[28,16]],t:{entrance:'main'}}];
  const [building]=planStorefronts([numbered],[shop],ways,entrances);
  assert.deepEqual(building.addressDoors,[{edge:2,x:12,width:1.35,number:'28'}]);
  assert.equal(building.shops.length,1);
});
test('housenumber vector layer supplies numbered residential doors without Overpass, including through the worker',()=>{
  const pbf=new Pbf();
  pbf.writeMessage(3,(_,layer)=>{
    layer.writeStringField(1,'housenumber');layer.writeVarintField(15,2);
    layer.writeStringField(3,'housenumber');
    layer.writeMessage(4,(str,b)=>b.writeStringField(1,str),'27A');
    layer.writeMessage(2,(_,f)=>{f.writeVarintField(1,99);f.writePackedVarint(2,[0,0]);f.writeVarintField(3,1);f.writePackedVarint(4,[9,40,32]);},null);
  },null);
  const tile=decodeVectors(pbf.finish(),{world:(x,z)=>[x*4096,z*4096]},0,0);
  assert.equal(tile.objects[0].t['addr:housenumber'],'27A');
  const job={east:50,north:50,size:80,vectorHouses:[h],sources:[null,{...tile,ways}]};
  const result=infrastructureReceiver()(structuredClone(infrastructureSender()(job)));
  assert.equal(result.houses[0].addressDoors[0].number,'27A');
  const detail=readDetail([{type:'node',id:1,tags:{entrance:'main','addr:housenumber':'27A'},lat:21,lon:16}],frame);
  const extra=buildInfrastructure({...job,sources:[detail,{...tile,ways}],barriersOnly:true,facadeHouses:result.houses});
  assert.deepEqual(extra.houses[0].addressDoors,[{edge:2,x:19,width:1.35,number:'27A'}]);
});
test('boundary supplement requests selected barriers, numbers, and businesses; failed broad response falls back once per region',async()=>{
  const query=streetscapeQuery('1,2,3,4');
  for(const term of ['hedge','wall','retaining_wall','city_wall','fence','chain','node["addr:housenumber"]','node[entrance]','cafe'])assert.ok(query.includes(term),term);
  const f=earthFrame([55.69,12.56]);
  const calls=[];
  const loader={fetch:async(kind,url)=>{
    calls.push(url);
    return new Response(JSON.stringify(calls.length===1?{elements:[],remark:'runtime error: timeout'}:{elements:[
      {type:'way',id:1,tags:{barrier:'hedge'},geometry:[{lat:55.69001,lon:12.56},{lat:55.69008,lon:12.56}]},
      {type:'node',id:2,tags:coffeeTags,lat:55.69005,lon:12.56}
    ]}));
  }};
  const get=roadDetails(f,new AbortController().signal,loader);
  const [first,second]=await Promise.all([get(0,0),get(100,50)]);
  assert.equal(first,second);
  assert.equal(calls.length,2);
  assert.ok(decodeURIComponent(calls[1]).includes('node[entrance]'));
  assert.ok(calls[0].startsWith('https://overpass.private.coffee/'));
  assert.ok(calls[1].startsWith('https://ovp.dresel.systems/api/'));
  assert.equal(first.features[0].t.barrier,'hedge');
  assert.equal(first.businesses[0].name,coffeeTags.name);
});
test('all selected boundaries survive the late path, with chains still spanning mapped crossings',()=>{
  const detail=readDetail([
    {type:'way',id:1,tags:{barrier:'hedge'},geometry:points([[1,2],[29,2]])},
    {type:'way',id:2,tags:{historic:'citywalls'},geometry:points([[1,6],[29,6]])},
    {type:'way',id:3,tags:{barrier:'fence'},geometry:points([[1,10],[29,10]])},
    {type:'way',id:4,tags:{barrier:'chain'},geometry:points([[1,14],[29,14]])},
    {type:'node',id:5,tags:{barrier:'chain',width:4},lat:22,lon:18},
    {type:'relation',id:6,tags:{man_made:'wall'},members:[{ref:7,geometry:points([[1,22],[29,22]])}]}
  ],frame);
  const crossing=[{a:[15,0],b:[15,30],c:'service'}];
  const late=localFeatures(detail,[],30,30,30,crossing,true);
  for(const k of ['hedge','city_wall','fence','chain','wall'])assert.ok(late.lines.some(l=>l[0]===k),k);
  assert.ok(late.lines.some(([k,x,z,u,v])=>k==='chain'&&Math.min(x,u)<15&&Math.max(x,u)>15&&z===14&&v===14));
  assert.equal(late.lines.filter(l=>l[0]==='chain').length,2);
});
