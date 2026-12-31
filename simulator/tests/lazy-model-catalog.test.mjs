import test from 'node:test';
import assert from 'node:assert/strict';
import {LazyModelCatalog} from '../public/lazy-model-catalog.js';
import {decodeTask} from '../public/asset-decode-tasks.js';

test('model definitions are fetched on request and dependencies are registered without downloading them',async()=>{
  const downloads=[],registered=[],models={},files={};
  const catalog=new LazyModelCatalog({pending:{100:{type:'m2',name:'native/test.m2'}},models,files,
    fetchBytes:async id=>{downloads.push(id);return new ArrayBuffer(8);},
    decode:async type=>{assert.equal(type,'m2-info');return {skins:[200],textures:[300],materials:[]};},
    register:ids=>registered.push(...ids)});
  assert.deepEqual(downloads,[]);
  assert.equal(await catalog.request(100,'m2'),models[100]);
  assert.deepEqual(downloads,[100]);assert.equal(models[100].skin,200);
  assert.ok(files[100]);assert.ok(files[200]);assert.ok(files[300]);assert.ok(registered.includes(300));
  await catalog.request(100,'m2');assert.deepEqual(downloads,[100]);
  assert.equal(catalog.request(999,'m2'),null);
});

test('metadata concurrency is bounded and repeated requests share the same job',async()=>{
  let release;const bytes=new Promise(resolve=>{release=resolve;});
  const catalog=new LazyModelCatalog({pending:{100:{type:'m2',name:'one'},101:{type:'m2',name:'two'}},models:{},files:{},register:()=>{},
    fetchBytes:()=>bytes,decode:async()=>({skins:[200],textures:[]})});
  const job=catalog.request(100,'m2');assert.equal(catalog.request(100,'m2'),job);
  assert.equal(catalog.request(101,'m2'),null);assert.equal(catalog.jobs.size,1);
  release(new ArrayBuffer(8));await job;assert.equal(catalog.jobs.size,0);
});

test('bad metadata backs off without making incomplete model definitions visible',async()=>{
  let now=0,calls=0;
  const catalog=new LazyModelCatalog({pending:{100:{type:'m2',name:'bad'}},models:{},files:{},register:()=>{},now:()=>now,
    fetchBytes:async()=>{calls++;return new ArrayBuffer(8);},decode:async()=>({skins:[],textures:[]})});
  await assert.rejects(catalog.request(100,'m2'),/missing a skin/);
  assert.equal(catalog.models[100],undefined);assert.equal(catalog.request(100,'m2'),null);assert.equal(calls,1);
  now=60001;await assert.rejects(catalog.request(100,'m2'),/missing a skin/);assert.equal(calls,2);
});

test('WMO metadata uses the normal worker decoder and registers group references',async()=>{
  const chunk=(tag,data)=>{const b=Buffer.alloc(data.length+8);b.write([...tag].reverse().join(''));b.writeUInt32LE(data.length,4);data.copy(b,8);return b;};
  const n=value=>{const b=Buffer.alloc(4);b.writeUInt32LE(value);return b;};
  const header=Buffer.alloc(64);header.writeUInt32LE(1,4);
  const b=Buffer.concat([chunk('MVER',n(17)),chunk('MOHD',header),chunk('MOGI',Buffer.alloc(32)),chunk('GFID',n(200))]);
  const bytes=b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),registered=[];
  const catalog=new LazyModelCatalog({pending:{100:{type:'wmo',name:'test.wmo'}},models:{},files:{},
    fetchBytes:async()=>bytes,decode:(type,raw)=>decodeTask(type,[raw]),register:ids=>registered.push(...ids)});
  const model=await catalog.request(100,'wmo');assert.equal(model.groups[0].file,200);assert.ok(registered.includes(200));
  assert.equal(catalog.files[200].kind,'group');
});
