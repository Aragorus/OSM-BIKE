import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as T from '../public/vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {METRES_PER_WORLD_UNIT as M} from '../public/units.js';
import {worldTile,streamWindows} from '../public/tile-window.js';
import {decodeGrid,gridHeight} from '../public/dolomites-grid.js';
import {createScenery,registerScenery} from '../public/dolomites-scenery.js?v=alpine-realism1';
import {assetFadeClock} from '../public/asset-fade.js?v=0.1.0-alpha.3-outland';
import {soullandTrees,treeLibrary} from '../public/dolomites-trees.js';
import {registerRetail} from '../public/retail-vegetation.js';
import {trees} from '../public/osm-vegetation.js?v=alpine-realism1';
import {MIN_TREE_METRES,SCRUB} from '../public/dolomites-vegetation.js';
import {routeMarkings} from '../public/dolomites-roads.js?v=alpine-realism1';

const dir=new URL('../public/data/dolomites/',import.meta.url);
const json=url=>JSON.parse(fs.readFileSync(url));
const {revision,tiles,route}=json(new URL('index.json',dir));
const key=({x,y})=>x+'/'+y;
function terrain(file){
  const prefix=revision+'/'+file.x+'-'+file.y;
  const bytes=fs.readFileSync(new URL(prefix+'.bin',dir));
  const grid=decodeGrid(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),file.x,file.y);
  return {file,data:{grid},segments:file.roads?json(new URL(prefix+'.json',dir)):[]};
}
test('painted lane coordinates and dash phase are continuous on shared tile edges',()=>{
  const size=1600/3;
  const a=routeMarkings([[size-40,102,size+40,104,8,0,124.4,10,11,101]]);
  const b=routeMarkings([[-40,102,40,104,8,0,124.4,10,11,101]]);
  let nonzero=0;
  for(let j=0;j<514;j++){
    const left=a.image.data.subarray(4*(514*j+512),4*(514*j+514));
    const right=b.image.data.subarray(4*514*j,4*(514*j+2));
    assert.deepEqual(left,right);
    if(left[3])nonzero++;
  }
  assert.ok(nonzero>10);
  assert.equal(routeMarkings([[0,0,2,2,8,0]]),null);
  a.dispose();b.dispose();
});
test('native trees prefetch beyond 220 m and disappear into the canopy at distance',()=>{
  const group=new T.Group(),library=treeLibrary(new T.Texture());
  const update=library.populate(group,[[0,0,500,12,0],[20,20,500,9,1]]);
  function check(x,n,instances){
    update(x,0);
    assert.equal(update.nearSites.size,n);
    assert.equal(group.children.reduce((sum,m)=>sum+m.count,0),instances);
  }
  check(0,2,2);check(89,2,4);check(220,2,2);check(265,2,2);
  check(300,1,2);check(265,1,2);check(740,0,0);check(0,2,2);
  for(const m of group.children){assert.ok(m.geometry.attributes.position.array.every(Number.isFinite));m.dispose();m.geometry.dispose();}
  library.dispose();
});
test('load, advance, unload and return using real OSM tiles at both ends of the GPX',async t=>{
  const index=new Map(tiles.map(file=>[key(file),{...file}]));
  t.mock.method(globalThis,'fetch',async url=>({ok:true,json:async()=>json(url)}));
  await registerScenery(index,revision);
  const scene=createScenery({x:0,z:0},{asphalt:new T.Texture(),foliage:new T.Texture()});
  const loaded=new Map();
  async function visit([,x,,z]){
    const wanted=streamWindows(index,worldTile(x,z),2).scenery;
    const keys=new Set(wanted.map(key));
    for(const id of loaded.keys())if(!keys.has(id))loaded.delete(id);
    for(const file of wanted)if(!loaded.has(key(file)))loaded.set(key(file),terrain(file));
    for(let i=0;i<30&&scene.root.children.filter(g=>keys.has(g.name.slice(8))).length<wanted.length;i++){
      scene.sync(wanted,loaded);
      await new Promise(resolve=>setImmediate(resolve));
    }
    scene.update({x,z},true);
    assert.equal(scene.root.children.length,wanted.length);
    assert.equal(scene.counts.error,0);assert.equal(scene.counts.loading,0);
    assert.ok(scene.counts.buildings>0);
    assert.ok(!scene.root.getObjectByName('OSM pavement'),'pavement must share the terrain depth');
    return {...scene.counts};
  }
  const first=await visit(route.points[0]);
  const old=scene.root.children[0];
  const next=route.points.find(p=>p[0]>600);
  await visit(next);
  await visit(route.points.at(-1));
  assert.equal(old.parent,null);assert.equal(old.children.length,0);
  assert.deepEqual(await visit(route.points[0]),first);
  scene.dispose();
  assert.equal(scene.root.children.length,0);
  assert.equal(scene.counts.buildings+scene.counts.plants,0);
});
test('Soulland palette uses registered trees, stable placements and native height normalization',()=>{
  const {models}=json(new URL('../objects-manifest.json',dir));
  const choose=soullandTrees(models);
  const variants=new Set();
  for(let i=0;i<500;i++){
    const site={x:-26900+i*2.35,z:-16000+i*3.1,h:14,y:1400,broad:i%2,id:'site'+i};
    const p=choose(site);
    assert.deepEqual(p,choose(site));
    const {bounds,vegetation,skin}=models[p.file];
    assert.ok(vegetation&&skin&&p.noCollision);
    assert.ok(Math.abs((bounds[5]-bounds[2])*p.s*M-site.h)<1e-6);
    variants.add(p.file);
  }
  assert.equal(variants.size,2);
  assert.ok([...variants].every(id=>[...trees.alpineFir,...trees.deciduous].includes(id)));
  const site={x:1,z:2,h:10,y:30,broad:1,id:'tint',tint:new T.Color(.8,1,.7)};
  assert.deepEqual(choose(site).tint,site.tint.toArray());
  assert.notEqual(choose({...site,climate:'mediterranean'}).file,choose(site).file);
});
test('tree height floor applies at both detail levels and streamed scrub stays low',()=>{
  const root=new T.Group(),library=treeLibrary(new T.Texture());
  const update=library.populate(root,[[0,0,500,3,0],[1,1,500,5,1],[2,2,500,2,SCRUB]],'height');
  const choose=soullandTrees(json(new URL('../objects-manifest.json',dir)).models);
  update(0,0);
  assert.equal(update.nearSites.size,3);
  for(const site of update.nearSites){
    const h=site.broad===SCRUB?2:MIN_TREE_METRES;
    assert.equal(site.h,h);
    assert.ok(Math.abs(choose(site).crownHeight*M-h)<1e-6);
  }
  assert.equal(soullandTrees({})({broad:SCRUB}),null);
  for(const x of [0,150]){
    update(x,0);
    const active=root.children.filter(m=>m.count);
    assert.equal(active.length,3);
    for(const mesh of active){
      mesh.geometry.computeBoundingBox();
      const matrix=new T.Matrix4();
      mesh.getMatrixAt(0,matrix);
      const aboveGround=matrix.elements[5]*mesh.geometry.boundingBox.max.y;
      if(mesh.name==='Scrub')assert.ok(aboveGround>1&&aboveGround<3);
      else assert.ok(Math.abs(aboveGround-MIN_TREE_METRES)<1e-5);
    }
  }
  update(430,0);
  assert.equal(root.getObjectByName('Scrub').count,0);
  for(const mesh of root.children){mesh.geometry.dispose();mesh.dispose();}
  library.dispose();
});
test('a tree only replaces its fallback after the native instance has faded in',()=>{
  const {models}=json(new URL('../objects-manifest.json',dir)),choose=soullandTrees(models);
  const root=new T.Group(),library=treeLibrary(new T.Texture());
  const update=library.populate(root,[[0,0,1400,12,0]],'86/64');
  update(0,0);
  const site=[...update.nearSites][0],p=site.placement=choose(site);
  const starts=new Map([['m2/'+p.id,assetFadeClock.value]]);
  const records=new Map([[String(p.file),{loaded:true,meshes:[{}],loadFade:{starts}}]]);
  assert.equal(update.sync(records),0);
  starts.set('m2/'+p.id,assetFadeClock.value-2);
  assert.equal(update.sync(records),1);
  assert.ok(root.children.every(m=>!m.count));
  assert.equal(update.sync(new Map()),0);
  assert.equal(root.children.find(m=>m.visible).count,1);
  for(const mesh of root.children)mesh.dispose();
  library.dispose();
});
test('streamed broadleaf, shrub, olive and hillside sites fully displace temporary cover',()=>{
  const {models}=registerRetail(json(new URL('../objects-manifest.json',dir)));
  const choose=soullandTrees(models,true),root=new T.Group(),library=treeLibrary(new T.Texture(),true);
  const update=library.populate(root,[1,2,3,6].map(k=>[k,0,20,k===2?2:10,k]),'coast');
  const records=new Map(),count=()=>root.children.reduce((sum,m)=>sum+m.count,0);
  update(260,0);
  assert.equal(count(),4);
  for(const site of update.nearSites){
    const p=site.placement=choose(site),key=String(p.file);
    if(!records.has(key))records.set(key,{loaded:true,meshes:[{}],loadFade:{starts:new Map()}});
    records.get(key).loadFade.starts.set('m2/'+p.id,assetFadeClock.value-2);
  }
  assert.equal(update.sync(records),4);
  assert.equal(count(),0);
  assert.equal(update.sync(new Map()),0);
  assert.equal(count(),4);
  update(600,0);
  assert.equal(update.nearSites.size,0);
  assert.equal(count(),0);
  for(const mesh of root.children){mesh.geometry.dispose();mesh.dispose();}
  library.dispose();
});
test('late scenery responses cannot resurrect a removed tile',async t=>{
  let finish;
  t.mock.method(globalThis,'fetch',()=>new Promise(resolve=>{finish=resolve;}));
  const scene=createScenery({x:0,z:0},{});
  const file={...tiles[0],scenery:'delayed'};
  scene.sync([file],new Map([[key(file),terrain(file)]]));
  assert.equal(scene.counts.loading,1);
  scene.sync([],new Map());
  finish({ok:true,json:async()=>({houses:[],trees:[]})});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(scene.counts.loading,0);assert.equal(scene.root.children.length,0);
  scene.dispose();
});

test('satellite tint varies foliage without changing the streamed mesh ID',()=>{
  const {models}=json(new URL('../objects-manifest.json',dir));
  const choose=soullandTrees(models);
  const library=treeLibrary(new T.Texture());
  const sample=(rgb)=>{
    const root=new T.Group(),pixels=new Uint8Array(66*66*4);
    for(let i=0;i<pixels.length;i+=4)pixels.set([...rgb,255],i);
    const update=library.populate(root,[[-20,-20,20,12,0]],'satellite',
      {east:0,north:0,latitude:46,longitude:12,satellite:{rgb:pixels}});
    update(-20,-20);
    const site=[...update.nearSites][0],placement=choose(site);
    for(const mesh of root.children){mesh.geometry.dispose();mesh.dispose();}
    return placement;
  };
  const dry=sample([130,105,66]),green=sample([65,112,52]);
  assert.equal(dry.file,green.file);
  assert.ok(dry.tint[0]>green.tint[0]);
  assert.ok(green.tint[1]>dry.tint[1]);
  library.dispose();
});

test('Gilneas oak variants are excluded from every OSM vegetation palette',()=>{
  const removed=[253282,254570,254742,254743];
  assert.ok(!Object.values(trees).flat().some(id=>removed.includes(id)));
  const {models}=registerRetail(json(new URL('../objects-manifest.json',dir)));
  const choose=soullandTrees(models,true);
  for(const climate of ['mediterranean','temperate','boreal','tropical','dry'])
    for(const broad of [0,1,2,3,6,7]){
      const placement=choose({x:1,z:1,y:10,h:12,id:'catalog',climate,broad});
      assert.ok(placement&&!removed.includes(placement.file));
    }
});
