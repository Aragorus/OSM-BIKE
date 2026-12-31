import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../public/vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {Cover as C,coverCode,coverSound,rasterCover,mapCover,ROCK_FEATHER_METRES} from '../public/earth-cover.js?v=alpine-realism1';
import {mediterranean} from '../public/mallorca-sea.js';
import {LiquidRenderer} from '../public/water.js?v=0.1.0-alpha.3-outland';
import {soullandTrees} from '../public/dolomites-trees.js';
import {METRES_PER_WORLD_UNIT as M} from '../public/units.js';
import {readFile} from 'node:fs/promises';

test('live tile subclasses and explicit surfaces win over their broad class',()=>{
  for(const [name,sub,code] of [
    ['sand','beach',C.sand],['sand','dune',C.dune],['grass','scrub',C.scrub],
    ['grass','meadow',C.meadow],['farmland','orchard',C.orchard],['farmland','vineyard',C.vineyard],
    ['rock','scree',C.gravel],['rock','bare_rock',C.rock],['ice','glacier',C.ice],
    ['wetland','wetland',C.wetland],['wetland','reedbed',C.reedbed],['wetland','saltmarsh',C.saltmarsh],
    ['wetland','tidalflat',C.mud],['wetland','bog',C.peat],['wetland','mangrove',C.swamp]
  ])assert.equal(coverCode('landcover',{class:name,subclass:sub}),code,sub);
  assert.equal(coverCode('landuse',{class:'pitch'}),0);
  assert.equal(coverCode('landuse',{class:'pitch',surface:'sand'}),C.sand);
  assert.equal(coverCode('landcover',{class:'sand',subclass:'beach',surface:'pebblestone'}),C.gravel);
  assert.equal(coverCode('water',{class:'ocean'}),C.ocean);
  assert.equal(coverCode('water',{class:'lake'}),C.water);
  assert.equal(coverCode('water',{class:'swimming_pool'}),C.pool);
  assert.equal(coverSound(C.dune),'sand');
  assert.equal(coverSound(C.ice),'snow');
  assert.equal(coverSound(C.ocean),'water');
});

const rect=(l,r,b=0,t=256)=>[[l,b],[l,t],[r,t],[r,b]];
const zone=(code,...rings)=>({code,rings});
const grid=()=>({east:0,north:0,values:new Float32Array(4225).fill(3)});
test('beach beats residential and park overlays, water respects holes and produces no spurious classes',()=>{
  const zones=[zone(C.ocean,rect(0,125.3),rect(35,51,25,55)),zone(C.sand,rect(0,188.4)),
    zone(C.urban,rect(0,256)),zone(C.grass,rect(0,205))];
  const a=rasterCover(zones,256,256,1,256);
  assert.deepEqual(a,rasterCover(zones.reverse(),256,256,1,256));
  assert.deepEqual(new Set(a),new Set([C.ocean,C.sand,C.grass,C.urban]));
  assert.equal(a[215*256+213],C.sand);
  assert.equal(a[215*256+223],C.ocean);
});

test('adjacent beaches share seabed elevation, wet sand tapers and a cycleway retains sand beneath it',()=>{
  const zones=[zone(C.ocean,rect(0,255)),zone(C.sand,rect(0,512)),zone(C.asphalt,rect(270,282))];
  const a=grid(),b=grid();
  mapCover(a,zones,512,256,256,M);
  mapCover(b,zones,256,256,256,M);
  assert.equal(a.hasOcean,false);
  assert.equal(b.hasOcean,true);
  for(let i=0;i<65;i++)assert.equal(a.values[i*65+64],b.values[i*65]);
  assert.ok(b.values[32*65+10]<0);
  assert.ok(a.damp[255]>a.damp[253]&&a.damp[253]>a.damp[240]);
  assert.ok(a.cover.every(c=>c===C.sand));
  assert.equal(a.hardscape.length,1);
  assert.ok(a.land.includes(C.asphalt));
});

test('the sand substrate continues beneath a shared path edge without spreading into open ground',()=>{
  const a=grid();
  mapCover(a,[zone(C.sand,rect(0,120)),zone(C.asphalt,rect(120,124))],256,256,256,M);
  assert.equal(a.cover[135],C.sand);
  assert.equal(a.cover[134],C.sand);
  assert.equal(a.cover[133],0);
  assert.equal(a.cover[131],0);
});

test('a diagonal paved cutout blends with sand, preserving explicit grass beyond the path',()=>{
  const a=grid(),band=(l,r)=>[[l,0],[l+50,256],[r+50,256],[r,0]];
  mapCover(a,[zone(C.sand,band(0,100)),zone(C.asphalt,band(100.3,104)),zone(C.grass,band(104,180))],256,256,256,M);
  for(let y=1;y<255;y++){
    const edge=100.15+50*(256-y-.5)/256;
    const x=Math.floor(256-edge-.5);
    for(const i of [x,x+1])assert.equal(a.materials[2*((y+1)*258+i+1)],C.sand);
    assert.equal(a.cover[256*y+x-6],C.grass);
  }
});

test('sand grades through mean sea level and continues into transparent shallows across tiles',()=>{
  const a=grid(),b=grid(),span=487.68;
  const zones=[zone(C.sand,rect(0,span,-80,600)),zone(C.ocean,rect(-span,0,-80,600))];
  a.values.fill(0);b.values.fill(0);
  mapCover(a,zones,span,span,span,M);
  mapCover(b,zones,0,span,span,M);
  const mid=32*65;
  assert.equal(a.values[mid+64],0);
  assert.equal(b.values[mid],0);
  assert.ok(a.values[mid+63]*M>.4&&a.values[mid+63]*M<.7);
  assert.ok(b.values[mid+1]*M<-.4&&b.values[mid+1]*M>-.7);
  assert.equal(a.surf[128*256+255],1);
  assert.equal(a.surf[128*256+240],0);
  assert.equal(b.cover[128*256],C.ocean);
  assert.equal(b.materials[2*(129*258+1)],C.sand);
  for(let y=1;y<=256;y++)for(const x of [0,1]){
    const i=2*(258*y+256+x),j=2*(258*y+x);
    assert.deepEqual(a.materials.subarray(i,i+2),b.materials.subarray(j,j+2));
  }
});

test('live ocean only covers mapped coast and follows streaming and water controls',async()=>{
  const scene=new T.Scene();
  scene.fog=new T.Fog(0xffffff,500,16000);
  const renderer=new LiquidRenderer(scene,{x:0,z:0});
  const ocean=renderer.materials.get('ocean');
  const sea=mediterranean(ocean,async()=>({mask:new Uint8Array(16),width:4,east:10,north:10,span:20}));
  const inland=grid();
  inland.values.fill(-5);
  mapCover(inland,[zone(C.water,rect(0,120)),zone(C.wetland,rect(120,256))],256,256,256,M);
  assert.ok(inland.values.every(h=>h===-5));
  const loaded=new Map([['32/32',{data:{grid:inland}}]]);
  sea.update(0,0,loaded);
  assert.equal(sea.mesh.visible,false);
  const coast=grid();
  mapCover(coast,[zone(C.ocean,rect(0,128)),zone(C.sand,rect(128,256))],256,256,256,M);
  loaded.set('32/32',{data:{grid:coast}});
  await Promise.resolve();
  sea.invalidate();sea.update(0,0,loaded);
  assert.equal(sea.mesh.visible,true);
  assert.equal(sea.mesh.position.y,0);
  const uniforms=sea.mesh.material.uniforms;
  renderer.setSettings({waveHeight:.33});
  assert.equal(uniforms.uWaveHeight.value,.33/M);
  const {data,width}=uniforms.uOceanMap.value.image;
  const centre=Math.floor(width/2)*(width+1);
  assert.equal(data[centre-20],0);
  assert.equal(data[centre+20],255);
  loaded.clear();sea.invalidate();sea.update(0,0,loaded);
  assert.equal(sea.mesh.visible,false);
  sea.dispose();renderer.dispose();
});

test('marsh grass uses the catalogue grass model at reed height',async()=>{
  const {models}=JSON.parse(await readFile(new URL('../public/data/objects-manifest.json',import.meta.url)));
  for(const island of [false,true]){
    const p=soullandTrees(models,island)({broad:8,x:1,y:0,z:1,h:1.15,id:'grass'});
    assert.match(models[p.file].name,/marshgrass/);
    assert.ok(Math.abs(p.crownHeight*M-1.15)<1e-6);
  }
});

test('mountain rock has a broad continuous visual feather without changing cover or height',()=>{
  const span=487.68,pixel=span/256,a=grid(),b=grid();
  const zones=[zone(C.meadow,rect(-span,span,-100,span+100)),
    zone(C.rock,rect(0,span,-100,span+100))];
  mapCover(a,zones,span,span,span,M);
  mapCover(b,zones,0,span,span,M);
  assert.equal(ROCK_FEATHER_METRES,30);
  assert.equal(a.rockFeather,true);assert.equal(b.rockFeather,true);
  assert.ok(a.cover.every(c=>c===C.rock));
  assert.ok(b.cover.every(c=>c===C.meadow));
  assert.ok(a.values.every(h=>h===3)&&b.values.every(h=>h===3));
  const read=(g,x,y=128)=>g.materials[2*((y+1)*258+x+1)+1];
  for(let y=0;y<256;y++){
    assert.equal(read(a,255,y),read(b,-1,y));
    assert.equal(read(a,256,y),read(b,0,y));
  }
  assert.ok(read(a,255)>128&&read(a,255)<150);
  assert.ok(read(b,0)<128&&read(b,0)>105);
  const mid=Math.round(15/pixel);
  assert.ok(read(a,255-mid)>190&&read(a,255-mid)<240);
  assert.ok(read(b,mid)>15&&read(b,mid)<65);
  assert.equal(read(a,230),255);assert.equal(read(b,25),0);
  // A mapped rock just outside the tile must still feather inward.
  const nearby=grid();
  mapCover(nearby,[zone(C.rock,rect(8,span,-100,span+100))],0,span,span,M);
  assert.ok(read(nearby,0)>0);assert.equal(nearby.cover[0],0);
  // Non-natural classes never interpret the rock byte as moisture or crops.
  const other=grid();
  mapCover(other,[...zones,zone(C.farm,rect(-15,0,-100,span+100)),zone(C.sand,rect(0,15,-100,span+100))],span,span,span,M);
  assert.equal(other.cover[128*256+255],C.sand);assert.equal(read(other,255),0);
});
