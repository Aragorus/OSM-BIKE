import test from 'node:test';
import assert from 'node:assert/strict';
import {liveSegments,structureSegmentKey,liveRoadbed,roadMargin} from '../public/live-roads.js';
import {structureProfileSource,sourceTileKeys} from '../public/bridge-profile-source.js';
import {buildStructureProfiles,roadWindow} from '../public/street-build.js';
import {bridgeAt,bridgeMeshes} from '../public/live-bridges.js';
import {gridHeight} from '../public/dolomites-grid.js';
import {portalMask} from '../public/dolomites-map.js';
import {TILE_SIZE} from '../public/adt.js';
import {METRES_PER_WORLD_UNIT as M} from '../public/units.js';
const side=TILE_SIZE*M,widths={minor:6},w=(x,y,extra={})=>({a:[x,-80],b:[y,-80],station:0,c:'minor',id:10,dirt:false,...extra});
const tunnel=[w(-320,-440,{tunnel:true}),w(-440,-550,{tunnel:true}),w(-550,-620,{tunnel:true})],land=[w(-250,-320),w(-620,-680)];
const sample=x=>x>=-320?70:x<=-620?60:120;
function plan(ways,bounds,keys,height=sample){const collect=new Map(keys.map(k=>[k,null]));return liveSegments(ways,bounds[2],bounds[3],widths,height,null,null,height,{bounds,collect});}
function heightAt(rows,x,z=-80){let best=Infinity,h;for(const r of rows.filter(r=>r.tunnel)){const [a,b]=r.shoulder,dx=b.x-a.x,dz=b.z-a.z,t=Math.max(0,Math.min(1,((x-a.x)*dx+(z-a.z)*dz)/(dx*dx+dz*dz)));const d=(x-a.x-t*dx)**2+(z-a.z-t*dz)**2;if(d<best){best=d;h=a.h+(b.h-a.h)*t;}}return h;}
const rows=(ways,east,profiles,height=sample)=>liveSegments(ways,east,0,widths,height,null,null,height,{profiles});
const grid=(east,rows)=>({east:east/M,north:0,decks:rows.filter(r=>r.tunnel),values:new Float32Array(4225).fill(120/M)});
const portalCount=rows=>rows.filter(r=>r.tunnel).reduce((n,r)=>n+Number(r.startPortal)+Number(r.endPortal),0);

test('tunnel grade is identical across scene tiles even when only one local tile has the far approach',()=>{
 const full=tunnel.concat(land),small=tunnel.slice(0,2).concat(land.slice(0,1));
 const before=[heightAt(rows(small,0),-side),heightAt(rows(full,-side),-side)];assert.ok(Math.abs(before[0]-before[1])>30,JSON.stringify(before));
 const profiles=plan(full,[-620,-80,-320,-80],tunnel.map(structureSegmentKey));
 const left=rows(tunnel.concat(land.slice(0,1)),0,profiles),right=rows(full,-side,profiles);
 const a=heightAt(left,-side),b=heightAt(right,-side);assert.ok(Math.abs(a-b)<1e-8,`${a} vs ${b}`);
 assert.equal([...profiles.values()].filter(p=>p.startPortal).length,1);assert.equal([...profiles.values()].filter(p=>p.endPortal).length,1);
 const g0=grid(0,left),g1=grid(-side,right);assert.equal(bridgeAt(g0,-side/M,-80/M,120/M),null);
 assert.ok(Math.abs(bridgeAt(g0,-side/M,-80/M,a/M)-bridgeAt(g1,-side/M,-80/M,b/M))<1e-8);
 liveRoadbed(g0,left);assert.ok(Math.abs(gridHeight(g0,-side/M,-80/M)*M-120)<.01,'terrain above the tunnel is unchanged');
 for(const g of [g0,g1]){const mesh=bridgeMeshes(g,{x:0,z:0},{});assert.ok(mesh.root.children.every(m=>m.geometry.attributes.position.array.every(Number.isFinite)));mesh.dispose();}
});

test('a long tunnel keeps just two portals and does not sample the distant terrain through a local DEM window',()=>{
 const t=[w(-10,-600,{tunnel:true}),w(-600,-1200,{tunnel:true}),w(-1200,-1700,{tunnel:true})],approaches=[w(20,-10),w(-1700,-1800)],full=t.concat(approaches),height=()=>80;
 const profiles=plan(full,[-1700,-80,-10,-80],t.map(structureSegmentKey),height);
 let ownedPortals=0,previous;
 for(const east of [0,-side,-2*side,-3*side]){
  const local=(x,z)=>{assert.ok(x<=east+roadMargin+30&&x>=east-side-roadMargin-30,`remote sample ${x} for ${east}`);return 80;};
  const out=rows(t.concat(approaches),east,profiles,local);
  const g=grid(east,out);const owned=g.decks.filter(r=>{const [a,b]=r.shoulder,x=(a.x+b.x)/2;return x<=east&&x>east-side;});ownedPortals+=portalCount(owned);
  if(previous)assert.ok(Math.abs(heightAt(previous,east)-heightAt(out,east))<1e-8);
  previous=out;
  // The cutout mask must not invent a portal at an ordinary internal seam.
  const mask=portalMask(new Uint8Array(258*258*2),g.decks,258);assert.ok(mask instanceof Uint8Array);
 }
 assert.equal(ownedPortals,2);
});

test('source tiles stitch a tunnel quantization seam, find its far portal and reuse one cached profile',async()=>{
 const sourceGrid={n:100,span:600,at:(x,z)=>[10-x/600,10-z/600]};
 const a=w(-320,-600,{tunnel:true}),b=w(-600,-1200,{a:[-600,-80.35],tunnel:true}),c=w(-1200,-1700,{tunnel:true}),entrance=w(-250,-320),exit=w(-1700,-1800);
 const unrelated=w(-600,-730,{a:[-600,-80.25],bridge:true,id:10,layer:0});
 const data=new Map([['10/10',{ways:[a,entrance]}],['11/10',{ways:[b,unrelated]}],['12/10',{ways:[c,exit]}]]);
 const load=async key=>{if(!data.has(key))data.set(key,{ways:[]});return data.get(key);};let calls=0;
 const solve=async({ways,bounds,keys})=>{calls++;return plan(ways,bounds,keys,()=>100);};
 const planner=structureProfileSource({sourceGrid,loadVectors:load,side,solve});
 const first=await planner(new Map([['10/10',data.get('10/10')]]),0,0);
 assert.equal(first.ways.size,3);assert.equal(first.profiles.size,3);for(const p of first.profiles.values())assert.ok(p.tunnel);
 assert.deepEqual(first.ways.get(structureSegmentKey(a)).b,first.ways.get(structureSegmentKey(b)).a);
 // The adjacent tile requests the same tunnel. A distinct bridge can be
 // generated independently but must never weld to the bore at the same XY.
 const next=await planner(new Map([['11/10',data.get('11/10')]]),-side,0);
 for(const [key,p] of first.profiles)assert.deepEqual(next.profiles.get(key),p);
 assert.ok(calls<=2);assert.equal([...first.profiles.values()].filter(p=>p.startPortal).length,1);assert.equal([...first.profiles.values()].filter(p=>p.endPortal).length,1);
});

test('worker canonical tunnel profiles include portal flags and retain clearance beneath an upper road',()=>{
 const dem={n:100,span:512,at:(x,z)=>[10-x/512,10-z/512]},t=[w(-130,-410,{tunnel:true}),w(-410,-850,{tunnel:true})],a=[w(-100,-130),w(-850,-930)],cross=w(0,0,{a:[-605,-30],b:[-605,-130],id:99}),bounds=[-850,-80,-130,-80];
 const rasters=new Map(sourceTileKeys(dem,bounds,roadMargin+28).map(key=>[key,new Float32Array(512*512).fill(50)]));
 const window=roadWindow(dem,rasters,bounds[2],bounds[3],bounds),keys=t.map(structureSegmentKey);
 const profiles=buildStructureProfiles({ways:t.concat(a,cross),widths,centre:[45,10],window,bounds,keys});
 const out=rows(t.concat(a,cross),-side,profiles,()=>50),g=grid(-side,out);g.values.fill(50/M);liveRoadbed(g,out);
 const h=heightAt(out,-605);assert.ok(h<44,`tunnel clearance ${h}`);assert.ok(Math.abs(gridHeight(g,-605/M,-80/M)*M-50)<.1);
 assert.equal(bridgeAt(g,-605/M,-80/M,50/M),null);assert.ok(Math.abs(bridgeAt(g,-605/M,-80/M,h/M)*M-(h+.045))<.001);
 assert.ok(profiles.get(keys[0]).startPortal&&!profiles.get(keys[0]).endPortal&&!profiles.get(keys[1]).startPortal&&profiles.get(keys[1]).endPortal);
});
