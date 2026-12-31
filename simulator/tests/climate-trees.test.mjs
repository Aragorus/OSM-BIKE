import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../public/vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {treeClimate,treeForm,canopyTint} from '../public/tree-habitat.js';
import {speciesForm} from '../public/tree-species.js';
import {woodlandLibrary} from '../public/woodland.js?v=nvidia-bark-1';
import {readDetail,vegetationKind,plantMeta} from '../public/osm-detail.js';
import {localFeatures} from '../public/osm-world.js';
import {fieldCrop,agriculture} from '../public/osm-agriculture.js';
import {waterwayZones,fitChannels} from '../public/osm-water.js';
import {flights,vessels,trafficGeometry,liveTraffic} from '../public/live-traffic.js';
import {earthFrame} from '../public/earth-track.js?v=2';

const mallorca=treeClimate({latitude:39.6,longitude:2.7});
test('climate, elevation and stable exposure patches change canopy without moving mapped trees',()=>{
  const alps=treeClimate({latitude:46,longitude:11});
  const humid=treeClimate({latitude:5,longitude:115});
  assert.equal(treeClimate({latitude:34,longitude:-118.5}).zone,'mediterranean');
  assert.equal(treeClimate({latitude:66,longitude:22}).zone,'boreal');
  assert.equal(treeClimate({latitude:25,longitude:42}).zone,'dry');
  const sites=(profile,y)=>Array.from({length:400},(_,i)=>treeForm(profile,i*5,i*13,y,12,1,true,false)).filter(Boolean);
  assert.deepEqual(sites(mallorca,230),sites(mallorca,230));
  assert.deepEqual(new Set(sites(mallorca,230).map(p=>p.kind)),new Set([6,9]));
  assert.ok(sites(mallorca,1700).some(p=>p.kind===12));
  assert.ok(sites(alps,1750).some(p=>p.kind===0));
  assert.ok(sites(alps,2200).length<sites(alps,1600).length);
  assert.ok(!sites(alps,2700).length&&sites(humid,2700).length>300);
  const sparse=treeForm(alps,20,20,320,12,1,true,false,{species:'Fagus'});
  const old=treeForm(alps,20,20,320,12,1,true,false,{species:'Fagus',oldGrowth:true},true);
  assert.ok(old.h>sparse.h*1.6);
  assert.equal(treeForm(alps,0,0,3000,4,1,false,true,{mapped:true,species:'Olea europaea'}).h,4);
});
test('OSM trees, palms, crops and taxon labels take priority over climate',()=>{
  for(const [label,k] of [['Olea europaea',3],['Cupressus sempervirens',7],['Quercus ilex',9],['Pinus pinea',6],
    ['Pinus halepensis',12],['Betula pendula',14],['Washingtonia robusta',15],['Cocos nucifera',16],['Larix',21]]){
    assert.equal(speciesForm(label),k);
    const t={taxon:label,height:'5.5 m',diameter_crown:'4.2'};
    const form=treeForm(mallorca,0,0,3300,5.5,vegetationKind(t),true,false,plantMeta(t));
    assert.deepEqual([form.kind,form.h],[k,5.5]);
  }
  const detail=readDetail([{type:'node',id:1,lat:5,lon:9,tags:{natural:'tree',genus:'Washingtonia'}}],{project:p=>p});
  assert.equal(localFeatures(detail,[],100,100,100,[]).palms[0].meta.species,'Washingtonia');
});
test('a late photo changes tint in place and the two-triangle sprite shares it',()=>{
  const grid={east:0,north:0,latitude:39,longitude:3};
  const lib=woodlandLibrary(),root=new T.Group();
  const update=lib.populate(root,[[-4,-4,40,11,3]],grid);
  update(0,0);
  const [near,far]=root.children,before=near.instanceColor.array.slice(),m=near.instanceMatrix.array.slice();
  const photo=new Uint8Array(66*66*4);
  const fill=color=>{for(let i=0;i<photo.length;i+=4)photo.set(color,i);};
  for(const c of [[40,100,180,255],[206,130,86,255],[10,10,9,255],[40,100,30,1]]){
    fill(c);assert.deepEqual(canopyTint(new T.Color(),photo,.5,.5).toArray(),[1,1,1]);
  }
  fill([55,94,46,242]);grid.satellite={rgb:photo};update(0,0);
  assert.notDeepEqual(before,near.instanceColor.array);
  assert.deepEqual(m,near.instanceMatrix.array);
  update(0,135);
  assert.deepEqual([near.count,far.count],[1,1]);assert.equal(far.geometry.index.count,6);
  assert.deepEqual(near.instanceColor.array,far.instanceColor.array);
  assert.ok(far.material.map.image.data.some((v,i)=>i%4===3&&v>0));
  update(0,800);assert.deepEqual([near.count,far.count],[0,1]);
  update(0,1450);assert.equal(far.count,1);update(0,1670);assert.equal(far.count,0);
  lib.dispose();
});
test('pooled stream stations remove false uphill sections across OSM segments',()=>{
  const channels=waterwayZones([[0,50],[50,94],[94,170]].map(([a,b])=>({kind:'water_stream',p:[[a,0],[b,0]],t:{}})));
  const profiles=fitChannels(channels,x=>100-.07*x+3.4*Math.sin(x*.15),300,200);
  const h=Array.from(profiles.values()).flatMap(p=>p.points.map(v=>v.h));
  assert.ok(h.length>22&&h[0]>h.at(-1)+8);
  assert.ok(h.every((v,i)=>!i||v<=h[i-1]));
});
test('unlabelled agricultural cover gets cereals, tagged cropland respects boundaries and exclusions',()=>{
  assert.equal(fieldCrop({produce:'maize'},0,0),'corn');
  assert.equal(fieldCrop({crop:'wheat'},0,0),'wheat');
  assert.equal(fieldCrop({crop:'fallow'},0,0),null);
  const grid={east:0,north:0,cover:new Uint8Array(65536).fill(2),clearRoad:x=>x< -220};
  grid.cover.fill(17,0,32768);
  const g=new T.Group();agriculture(g,grid,()=>3);
  assert.ok(g.children.length>0&&g.children.every(m=>m.name==='Field wheat'||m.name==='Field corn'));
  for(const m of g.children){
    assert.ok(m.isInstancedMesh&&m.count>0);
    for(let i=0;i<m.count;i++){
      assert.ok(m.instanceMatrix.array[16*i+12]<-220);
      assert.ok(m.instanceMatrix.array[16*i+14]<-243);
    }
  }
});
test('traffic accepts fresh airborne and AIS reports, rejects stale fixes, uses measured sizes and releases models',async t=>{
  const now=1797877002,frame=earthFrame([39.56,2.63]);
  const ac={hex:'plane',category:'A3',alt_geom:9675,lat:39.56,lon:2.63,gs:258,track:68};
  const planes={now:now*1000,ac:[ac,{...ac,alt_baro:'ground'},{...ac,seen_pos:150}]};
  const ship={geometry:{type:'Point',coordinates:[2.63,39.56]},properties:{mmsi:123,course:80,speed:5,vesselType:71,length:162,lastHeardAt:new Date(now*1000).toISOString()}};
  const sea={features:[ship]};
  const a=flights(planes,frame,now);
  assert.equal(a.length,1);assert.equal(a[0].y,9675*.3048);
  assert.equal(vessels(sea,frame,now)[0].length,162);assert.equal(vessels(sea,frame,now+700).length,0);
  for(const k of ['plane','boat','cargo'])assert.ok(trafficGeometry(k).attributes.position.array.every(Number.isFinite));
  const root=new T.Group(),calls=[];
  t.mock.method(globalThis,'fetch',async url=>{
    calls.push(url);if(url.includes('adsb.lol'))throw new TypeError('CORS');
    return Response.json(url.startsWith('./flight')?planes:sea);
  });
  const coast={offshore:()=>true};
  const traffic=liveTraffic(root,frame,new Map(),coast,()=>{});
  traffic.update(0,0,true,now);await new Promise(resolve=>setImmediate(resolve));traffic.update(0,0,true,now+1);
  assert.equal(root.children.length,2);
  assert.ok(calls.some(u=>u.startsWith('./flight-snapshot.php')));
  const boat=root.children.find(m=>m.name==='Live cargo');
  assert.equal(boat.count,1);coast.offshore=()=>false;
  traffic.update(0,0,true,now+2);assert.equal(boat.count,0);
  traffic.update(0,0,false,now+3);assert.ok(root.children.every(m=>!m.visible));
  traffic.dispose();assert.equal(root.children.length,0);
});
