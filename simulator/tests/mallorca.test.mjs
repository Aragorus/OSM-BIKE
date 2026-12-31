import {registerRetail,retailBuild,retailURL} from '../public/retail-vegetation.js';
import {rockTypes,rockPlacement,vegetationChoices} from '../public/osm-vegetation.js?v=alpine-realism1';
import {installRoadbed} from '../scripts/check-road-grades.mjs';
import {mediterranean} from '../public/mallorca-sea.js';
import {LiquidRenderer} from '../public/water.js';
import * as T from '../public/vendor/three.module.js?v=0.1.0-alpha.3-outland';
import fs from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {AutoPilot} from '../public/auto-pilot.js';
import {rideStep} from '../public/riding.js';
import {worldTile} from '../public/tile-window.js';
import {METRES_PER_WORLD_UNIT as M} from '../public/units.js';
import {decodeGrid,gridHeight} from '../public/dolomites-grid.js';
import {crossing,islandTour} from '../public/mallorca.js';
const dir=new URL('../public/data/mallorca/',import.meta.url);
const read=k=>JSON.parse(fs.readFileSync(new URL(k+'.json',dir)));
const map=read('index'),{route,bridge,tiles,revision,stops}=map;
const arch=crossing(bridge),grids=new Map(),catalog=new Map(tiles.map(t=>[t.x+'-'+t.y,t]));
function height(x,z,h){
 const t=worldTile(x/M,z/M),id=t.x+'-'+t.y;
 if(!grids.has(id)){
  assert.ok(catalog.has(id),id);
  const raw=fs.readFileSync(new URL(revision+'/'+id+'.bin',dir));
  const g=decodeGrid(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength),t.x,t.y);
  arch.sculpt(g);installRoadbed(g,new URL(revision+'/'+id,dir),catalog.get(id));grids.set(id,g);
 }
 const g=gridHeight(grids.get(id),x/M,z/M);
 const hit=arch.at(x/M,z/M,h/M,g);
 return hit?hit.height:g*M;
}
test('Mallorca is a complete loop from Sa Calobra, with distinct outward and return legs',()=>{
 assert.equal(stops[0].label,'Sa Calobra');
 assert.deepEqual(route.points[0].slice(1,4),route.points.at(-1).slice(1,4));
 assert.ok(route.metres>108000&&route.metres<112000);
 for(const stop of stops){
  const tour=islandTour(map,new URLSearchParams('stop='+stop.index));
  const p=new AutoPilot();p.start(tour.route);
  assert.deepEqual(tour.spawn.slice(0,4),route.points[stop.index].slice(0,4));
  assert.ok(Math.abs(p.progress-tour.spawn[0])<.01);
 }
 const k=stops.at(-1).index,p=new AutoPilot(),r={...route,startIndex:k};
 p.start(r);p.progress+=400;const expected=p.progress;p.stop();p.start(r);
 assert.equal(p.progress,expected);
});
test('Nus de sa Corbata has two different wheel surfaces at the same map point',()=>{
 const a=bridge[6],b=bridge[7],x=(a[0]+b[0])/2,z=(a[1]+b[1])/2,h=(a[2]+b[2])/2;
 assert.ok(Math.abs(height(x,z,h)-h)<.01);
 assert.ok(height(x,z,h-8)<h-6);
});
test('guided ride finishes the whole Mallorca circuit with terrain and both bridge passes',t=>{
 const pilot=new AutoPilot();pilot.start({...route,startIndex:0});
 let [,X,H,Z,heading]=islandTour(map,new URLSearchParams()).spawn,x=X*M,z=Z*M,h=height(x,z,H*M),worst=0,grade=0,meters=0,s=0,top=0,low=999,deck=0,speed=0;
 while(pilot.enabled&&s++<620000){
  speed=Math.min(pilot.tourSpeed(),speed+1.6/30);
  pilot.tick({x,z},heading,speed);
  worst=Math.max(worst,pilot.nearest({x,z}).gap);
  const step=rideStep(heading,1,pilot.steering,1/30,speed);
  x+=step.dx;z+=step.dz;heading=step.heading;
  const y=height(x,z,h),d=Math.abs(y-h)/(speed/30);
  if(d>grade){grade=d;meters=pilot.progress}
  if(pilot.progress<10500)top=Math.max(top,y);
  if(arch.at(x/M,z/M,h/M))deck+=speed/30;
  low=Math.min(low,y);
  h=y;
 }
 t.diagnostic(JSON.stringify({worst,grade,meters,top,low,deck,tiles:grids.size}));
 assert.equal(pilot.status,'Route complete');
 assert.ok(top>670&&top<695&&low>0);
 assert.ok(deck>120&&deck<160);
 assert.ok(worst<3.1);
 assert.ok(grade<.20);
});
test('Mallorca scenery, horizon and vegetation catalogue match the active build',()=>{
 const s=read(revision+'/scenery/index'),h=read('horizon'),list=read('vegetation-catalog');
 assert.equal(h.revision,revision);
 assert.equal(s.revision,revision);
 assert.ok(s.buildings>10000&&s.types.olive>50000&&s.ways.retaining_wall>2000&&s.objects.crossing>300);
 const m=registerRetail(read('../objects-manifest'));
 for(const entry of list.models.filter(p=>p.registered)){
  const model=m.models[entry.model];
  assert.equal(model.name,entry.path);
  for(const id of [entry.model,entry.skin,...entry.textureIDs]){
   assert.ok(m.files[id]);
   assert.equal(!!m.files[id].retail,entry.build===retailBuild);
  }
  assert.equal(model.skin,entry.skin);
  assert.deepEqual(model.textures,entry.textureIDs);
 }
});

test('retail groves use the requested Azsuna tree, its native texture order and mapped species',()=>{
 const {models}=registerRetail(read('../objects-manifest'));
 const choose=vegetationChoices(models,true);
 assert.deepEqual(choose({broad:3}),[983876,1093329]);
 assert.equal(models[983876].skin,983877);
 assert.deepEqual(models[983876].textures,[1092602,1092601]);
 assert.equal(new URL(retailURL(983876)).searchParams.get('version'),retailBuild);
 assert.ok(choose({broad:2,h:3,exposed:true}).includes(1110150));
 assert.ok(!choose({broad:2,h:3}).includes(1110150));
 assert.ok(choose({broad:7}).every(id=>models[id].name.includes('cypresstree')));
 for(const kind of Object.keys(rockTypes)){
  const site={x:173,y:30,z:210,radius:2,kind};
  const p=rockPlacement(models,site,'sample');
  assert.deepEqual(p,rockPlacement(models,site,'sample'));
  assert.ok(p.noCollision&&p.s>0&&rockTypes[kind].includes(p.file));
  const b=models[p.file].bounds;
  assert.ok((p.p[1]+p.s*b[2])*M<site.y&&(p.p[1]+p.s*b[5])*M>site.y);
  assert.ok(Math.abs((p.p[1]+p.s*(b[2]+b[5])*.5)*M-site.y)<1e-8);
 }
});
test('Mallorca preview accepts intermediate route samples and rejects invalid indices',()=>{
 assert.equal(islandTour(map,new URLSearchParams('stop=3276')).route.startIndex,3276);
 for(const id of ['-2','3.7','NaN',route.points.length]){
  assert.equal(islandTour(map,new URLSearchParams('stop='+id)).route.startIndex,0);
 }
});
test('Sa Calobra shares the live Outlands ocean and builds shore gradients from streamed terrain',()=>{
 const scene=new T.Scene(),[,x,,z]=route.points[0];
 scene.fog=new T.Fog(0xffffff,500,16000);
 const renderer=new LiquidRenderer(scene,{x,z}),ocean=renderer.materials.get('ocean');
 const sea=mediterranean(ocean),loaded=new Map();
 assert.equal(sea.mesh.material,ocean);
 renderer.setSettings({waveHeight:.31});
 assert.equal(sea.mesh.material.uniforms.uWaveHeight.value,.31/M);
 sea.update(x,z,loaded);
 const a=sea.mesh.geometry.attributes;
 assert.ok(a.liquidThickness.array.every(d=>d>30));
 const cell=worldTile(x,z);
 for(let i=cell.x-1;i<=cell.x+1;i++)for(let j=cell.y-1;j<=cell.y+1;j++){
  const raw=fs.readFileSync(new URL(revision+'/'+i+'-'+j+'.bin',dir));
  loaded.set(i+'/'+j,{data:{grid:decodeGrid(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength),i,j)}});
 }
 sea.invalidate();sea.update(x,z,loaded);
 const tick=a.liquidThickness.version;
 assert.ok(a.liquidThickness.array.some(d=>d>0&&d<3));
 assert.ok(a.liquidShoreGradient.array.some(d=>Math.abs(d)>.1));
 sea.update(x,z,loaded);
 assert.equal(a.liquidThickness.version,tick);
 sea.update(x+150,z,loaded);
 assert.ok(a.liquidThickness.version>tick);
 for(const array of Object.values(a))assert.ok(array.array.every(Number.isFinite));
 sea.mesh.geometry.dispose();renderer.dispose();
});
