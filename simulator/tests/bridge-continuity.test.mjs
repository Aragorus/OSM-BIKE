import test from 'node:test';
import assert from 'node:assert/strict';
import {liveSegments,bridgeSegmentKey,roadMargin} from '../public/live-roads.js';
import {bridgeProfileSource,sourceTileKeys} from '../public/bridge-profile-source.js';
import {buildBridgeProfiles,roadWindow} from '../public/street-build.js';
import {bridgeAt,bridgeMeshes} from '../public/live-bridges.js';
import {TILE_SIZE} from '../public/adt.js';
import {METRES_PER_WORLD_UNIT as M} from '../public/units.js';
const side=TILE_SIZE*M,widths={minor:6},w=(x,y,extra={})=>({a:[x,-80],b:[y,-80],station:0,c:'minor',id:10,dirt:false,...extra});
const bridge=[w(0,-600,{bridge:true}),w(-600,-1200,{bridge:true}),w(-1200,-1700,{bridge:true})],land=[w(20,0),w(-1700,-1800)],cross=w(0,0,{a:[-1350,-30],b:[-1350,-140],id:20});
const sample=(x,z)=>x>=0||x<=-1700?50:Math.abs(x+1350)<50?90:0;
const grid=(east,rows)=>({east:east/M,north:0,decks:rows.filter(r=>r.bridge),values:new Float32Array(4225)});
const at=(g,x=-side,z=-80)=>bridgeAt(g,x/M,z/M)*M;
const solveRows=(ways,east,profiles,detail=null)=>liveSegments(ways,east,0,widths,sample,detail,null,sample,{profiles});
function canonical({ways,bounds,keys}){const collect=new Map(keys.map(k=>[k,null]));return liveSegments(ways,bounds[2],bounds[3],widths,sample,null,null,sample,{bounds,collect});}

test('a far crossing and missing bank reproduce a large discontinuity, shared profiles eliminate it',()=>{
 const small=bridge.slice(0,2).concat(land.slice(0,1)),full=bridge.concat(land,cross);
 const a=at(grid(0,solveRows(small,0))),b=at(grid(-side,solveRows(full,-side)));
 assert.ok(Math.abs(a-b)>10,`reproduction: ${a}/${b}`);
 const profiles=canonical({ways:full,bounds:[-1700,-80,0,-80],keys:bridge.map(bridgeSegmentKey)});
 const heights=[];
 for(const east of [0,-side,-2*side,-3*side]){
  const local=bridge.concat(east===0?land.slice(0,1):land,cross),g=grid(east,solveRows(local,east,profiles));
  for(const x of [east,east-side])if(x<0&&x> -1700)heights.push([x,at(g,x)]);
  const mesh=bridgeMeshes(g,{x:0,z:0},{});assert.ok(mesh.root.children.every(m=>m.geometry.attributes.position.array.every(Number.isFinite)));mesh.dispose();
 }
 for(let i=0;i<heights.length-1;i++)if(heights[i][0]===heights[i+1][0])assert.ok(Math.abs(heights[i][1]-heights[i+1][1])<1e-8,JSON.stringify(heights));
 const g0=grid(0,solveRows(bridge.concat(land.slice(0,1)),0,profiles)),g1=grid(-side,solveRows(full,-side,profiles));
 assert.ok(Math.abs(at(g0)-at(g1))<1e-8);
 assert.ok(at(grid(-2*side,solveRows(full,-2*side,profiles)),-1350)>96);
 assert.equal(bridgeAt(g0,-side/M,-80/M,0),null,'ground riding remains independent');
});

test('source tile discovery fetches both banks, stitches source rounding and reuses a complete profile across neighboring scene tiles',async()=>{
 const sourceGrid={n:100,span:600,at:(x,z)=>[10-x/600,10-z/600]};
 const a=w(0,-600,{bridge:true}),b=w(-600,-1200,{a:[-600,-80.35],bridge:true}),c=w(-1200,-1700,{bridge:true});
 const source=new Map([['9/10',{ways:[land[0]]}],['10/10',{ways:[a]}],['11/10',{ways:[b]}],['12/10',{ways:[c,land[1],cross],objects:[{id:99,p:[[-1350,-25],[-1350,-145]],t:{railway:'rail'}}]}]]);
 const requests=[],load=async key=>{requests.push(key);if(!source.has(key))source.set(key,{ways:[]});return source.get(key);};
 let solves=0;const planner=bridgeProfileSource({sourceGrid,loadVectors:load,side,solve:async input=>{solves++;assert.ok(input.ways.some(w=>w.rail&&w.id==='rail:99'));return canonical(input);}});
 const one=await planner(new Map([['10/10',source.get('10/10')]]),0,0);
 const two=await planner(new Map([['11/10',source.get('11/10')]]),-side,0);
 assert.equal(solves,1);assert.equal(one.ways.size,3);assert.equal(one.profiles.size,3);assert.deepEqual(one,two);
 assert.ok(requests.includes('12/10'),'distant bank/crossing loaded');
 const reverse=bridgeProfileSource({sourceGrid,loadVectors:load,side,solve:async input=>canonical(input)});
 assert.deepEqual(await reverse(new Map([['11/10',source.get('11/10')]]),-side,0),one,'load order does not affect the profile');
 const [aa,bb]=[one.ways.get(bridgeSegmentKey(a)),one.ways.get(bridgeSegmentKey(b))];assert.deepEqual(aa.b,bb.a,'sub-metre vector seam stitched');
 const all=[...one.ways.values(),...land,cross],g0=grid(0,solveRows(all,0,one.profiles)),g1=grid(-side,solveRows(all,-side,two.profiles));
 assert.ok(Math.abs(at(g0)-at(g1))<1e-8);
 // The final rendered ribbon uses exactly the same mitred ends in the overlap.
 let overlap=0;for(const row of g0.decks){const other=g1.decks.find(r=>r[9]===row[9]&&r[6]===row[6]&&Math.hypot(r.shoulder[0].x-row.shoulder[0].x,r.shoulder[0].z-row.shoulder[0].z)<1e-7);if(other){overlap++;for(let i=0;i<2;i++)for(const p of ['x','z','h','dx','dz'])assert.ok(Math.abs(row.shoulder[i][p]-other.shoulder[i][p])<1e-7,p);}}assert.ok(overlap>0);
});

test('the worker bridge profile uses a rectangular DEM corridor and exact source stations',()=>{
 const dem={n:100,span:512,at:(x,z)=>[10-x/512,10-z/512]},bounds=[-1700,-80,0,-80];
 const rasters=new Map(sourceTileKeys(dem,bounds,roadMargin+28).map(key=>{
  const [u,v]=key.split('/').map(Number);return [key,Float32Array.from({length:512*512},(_,i)=>sample((10-u)*512-i%512-.5,(10-v)*512-Math.floor(i/512)-.5))];
 }));
 const window=roadWindow(dem,rasters,0,-80,bounds);assert.ok(window.width>window.height*2);
 const profiles=buildBridgeProfiles({ways:bridge.concat(land,cross),widths,centre:[45,10],window,bounds,keys:bridge.map(bridgeSegmentKey)});
 assert.equal(profiles.size,3);for(const p of profiles.values())assert.ok(p.points.every(Number.isFinite));
 const g0=grid(0,solveRows(bridge,0,profiles)),g1=grid(-side,solveRows(bridge,-side,profiles));assert.ok(Math.abs(at(g0)-at(g1))<1e-8);
});
