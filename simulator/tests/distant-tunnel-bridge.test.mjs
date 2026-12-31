import test from 'node:test';
import assert from 'node:assert/strict';
import {earthFrame} from '../public/earth-track.js';
import {distantImageryPlan,distantBackdropSource,overviewGrid} from '../public/relief-overview.js';
import {renderSettings} from '../public/render-settings.js';
import {bindClearance} from '../public/live-roads.js';
import {portalMask} from '../public/dolomites-map.js';
import {tunnelBore} from '../public/tunnel-bore.js';
import {bridgeAssembly} from '../public/bridge-assembly.js';
import {bridgeMeshes} from '../public/live-bridges.js?v=alpine-realism1';
import {METRES_PER_WORLD_UNIT as M} from '../public/units.js';
import {TILE_SIZE} from '../public/adt.js';

test('distant photo range changes texture only, with bounded atlas size at all latitudes',()=>{
 for(const lat of [0,40,55.7,70,84.95])for(const range of [3000,16000,26000,30000]){
  const frame=earthFrame([lat,179.99]),plan=distantImageryPlan(frame,0,0,range);
  assert.ok(plan.width<=15&&plan.height<=15);
  assert.ok(plan.grid.span<overviewGrid(frame,11,15000).span);
 }
 const a=renderSettings({distantImageryRange:0}),b=renderSettings({distantImageryRange:30000});
 assert.equal(a.renderDistance,b.renderDistance);assert.equal(a.loadDistance,b.loadDistance);assert.equal(a.drawDistance,b.drawDistance);
 assert.equal(b.distantImageryRange,30000);assert.equal(renderSettings({distantImageryRange:60000}).distantImageryRange,30000);
});
test('distant atlas progresses, reuses loaded tiles, and leaves failed tiles transparent',async()=>{
 const oldCanvas=globalThis.OffscreenCanvas,oldBitmap=globalThis.createImageBitmap;
 globalThis.OffscreenCanvas=class {constructor(w,h){this.width=w;this.height=h;}getContext(){return {drawImage(){}};}};
 globalThis.createImageBitmap=async()=>({close(){}});
 try{
  const frame=earthFrame([40,-105]),plan=distantImageryPlan(frame,0,0,16000),signal=new AbortController().signal;
  let requests=0,fail=true;
  const load=distantBackdropSource(frame,signal,{async fetch(){requests++;return {ok:!fail||requests!==2,blob:async()=>null};}});
  const snapshots=[],count=image=>image.times.filter((v,i)=>i%4===3&&v===255).length;
  const first=await load(0,0,16000,signal,image=>snapshots.push(count(image)));
  assert.equal(snapshots[0],1);assert.equal(count(first),plan.jobs.length-1);assert.equal(requests,plan.jobs.length);
  assert.ok(snapshots.length>=2);assert.ok(snapshots.every((n,i)=>i===0||n>=snapshots[i-1]));
  fail=false;const second=await load(0,0,16000,signal);
  assert.equal(requests,plan.jobs.length+1);assert.equal(count(second),plan.jobs.length);
  const before=requests,shift=plan.grid.span;
  const shifted=await load(shift,0,16000,signal);
  assert.ok(requests-before<shifted.width*shifted.height);
  await load(shift,0,0,signal);const last=requests;
  await load(shift,0,16000,signal);assert.equal(requests-last,shifted.width*shifted.height);
 }finally{globalThis.OffscreenCanvas=oldCanvas;globalThis.createImageBitmap=oldBitmap;}
});
function row(x1,x2,z,width,h=0,extra={}){
 const sign=Math.sign(x2-x1),r=width/2+.63;
 return Object.assign([-x1/M,-z/M,-x2/M,-z/M,width/M,0,0,h,h,1],{paint:'none',attrs:{},shoulder:[{x:x1,z,h,dx:0,dz:sign*r},{x:x2,z,h,dx:0,dz:sign*r}],...extra});
}
test('tunnel clearance protects cutout and cycleway walls, but permits plants well above roof',()=>{
 const g={east:0,north:0,values:new Float32Array(4225).fill(0)};
 const tunnel=row(-80,-10,-80,2.4,0,{tunnel:true,cycle:true,startPortal:true,endPortal:true});
 assert.equal(tunnelBore(tunnel,1.2).inner,1.95);
 bindClearance(g,[tunnel]);
 assert.equal(g.clearRoad(-40,-80),false);assert.equal(g.clearRoad(-40,-81.8,.2),false);assert.equal(g.clearRoad(-81,-80,.2),false);
 assert.equal(g.clearRoad(-40,-90,.2),true);
 g.values.fill(10/M);assert.equal(g.clearRoad(-40,-80),true);
 const n=514,step=TILE_SIZE/(n-2),mask=portalMask(new Uint8Array(n*n*2),[tunnel],n);
 const at=(x,z)=>{const i=Math.round(-x/M/step+.5),j=Math.round(-z/M/step+.5);return mask[(j*n+i)*4+2];};
 assert.ok(at(-40,-81.8)>0);assert.equal(at(-40,-86),0);
 const meshes=bridgeMeshes({east:0,north:0,decks:[tunnel],values:g.values},{x:0,z:0},{});
 assert.ok(meshes.root.children.length>=2);meshes.dispose();
});
test('adjacent bridge segments join even when reversed or split, but not at different levels or at a crossing',()=>{
 const road=row(-80,-30,-80,6,6,{bridge:true});
 const road2=row(-30,-10,-80,6,6,{bridge:true});
 const bike=row(-10,-80,-84.8,2.4,6.1,{bridge:true,cycle:true});
 const tall=row(-80,-10,-75.2,2.4,9,{bridge:true,cycle:true});
 const far=row(-80,-10,-94,2.4,6,{bridge:true,cycle:true});
 const joined=bridgeAssembly([road,road2,bike,tall,far]);
 const links=joined.pathLinks.get(bike);assert.equal(links.length,2);
 assert.ok(Math.abs(links.reduce((n,l)=>n+Math.abs(l.p1-l.p0),0)-1)<1e-6);
 assert.equal(joined.pathLinks.has(tall),false);assert.equal(joined.pathLinks.has(far),false);
 const g={east:0,north:0,decks:[road,road2,bike],values:new Float32Array(4225)};
 const meshes=bridgeMeshes(g,{x:0,z:0},{});assert.ok(meshes.root.children.length>=2);meshes.dispose();
});
