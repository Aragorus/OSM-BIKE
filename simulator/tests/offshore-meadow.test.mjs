import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../public/vendor/three.module.js';
import {offshoreCoverage} from '../public/mallorca-sea.js';
import {cutOffshore} from '../public/dolomites-horizon.js?v=alpine-realism1';
import {Cover} from '../public/earth-cover.js?v=alpine-realism1';
import {METRES_PER_WORLD_UNIT as M} from '../public/units.js';
import {buildDistantGrass,grassWindow,grassGeometry,grassDistances} from '../public/ground-grass.js?v=alpine-realism1';
import {nativeRange} from '../public/osm-vegetation.js?v=alpine-realism1';

test('offshore cut rejects dry cells, shoreline apron, missing coverage and exposed land',()=>{
 const width=128,mask=new Uint8Array(width*width).fill(Cover.ocean);
 const coverage=()=>offshoreCoverage({width,mask,span:5120,east:2560,north:2560});
 const wet=coverage(),origin={x:100/M,z:20/M};
 assert.equal(wet(2600,0,2650,30),false);
 const g=new T.BufferGeometry(),pos=[];
 for(const [x,h] of [[2000,-1.5],[100,-1.5],[2100,1],[2200,-2]]){
  for(const [a,b] of [[x,0],[x+40,0],[x,40]])pos.push(a/M-origin.x,h/M,b/M-origin.z);
 }
 g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
 const ids=Array.from({length:12},(_,i)=>i);
 g.setIndex(ids);
 assert.equal(cutOffshore(g,origin,wet,0,0),6);
 assert.deepEqual([...g.index.array.slice(0,6)],[3,4,5,6,7,8]);
 mask[64*width+15]=0;
 const coast=coverage();
 assert.equal(coast(2000,0,2040,40),false);
 assert.equal(cutOffshore(g,origin,coast,0,0),9);
 assert.equal(cutOffshore(g,origin,wet,2000,0),9);
 assert.equal(cutOffshore(g,origin,null,0,0),12);
 assert.deepEqual([...g.index.array],ids);
});
const grid=()=>({east:0,north:0,latitude:39,longitude:3,land:new Uint8Array(4096).fill(Cover.grass),cover:new Uint8Array(65536).fill(Cover.grass)});
test('four spatially separate roots reuse one near instance and preserve streamed site eligibility',()=>{
 const geo=grassGeometry(0),p=geo.attributes.position,roots=new Set();
 for(let i=0;i<p.count;i+=4)roots.add([p.getX(i)+p.getX(i+1),p.getZ(i)+p.getZ(i+1)].join('/'));
 assert.equal(roots.size,4);assert.equal(geo.index.count,24);
 const g=grid(),group=new T.Group(),move=grassWindow(group,g,()=>30,true,null,true);
 move(-180,-180);const m=group.children[0];
 assert.equal(group.children.length,1);assert.ok(move.streamSites.length>0);
 const shader={uniforms:{},vertexShader:'#include <begin_vertex>',fragmentShader:'#include <alphatest_fragment>'};
 m.material.onBeforeCompile(shader);
 assert.ok(shader.vertexShader.indexOf('if(gl_VertexID>=4)')>shader.vertexShader.indexOf('referenceBlend=smoothstep'));
 for(const site of move.streamSites){
  const [i,j]=site.id.split('-').slice(-2).map(Number);
  assert.equal(((Math.imul(i+1,73856093)^Math.imul(j+1,19349663))>>>0)%3,0);
 }
});
function distantGrass(...args){
 const job=buildDistantGrass(...args);
 let step=job.next();assert.equal(step.done,false);
 while(!step.done)step=job.next();
 return step.value;
}
test('distant grass tracks canopy range and never resamples on camera movement',()=>{
 const group=new T.Group(),g=grid();let samples=0;
 const update=distantGrass(group,g,()=>{samples++;return 100;},true);
 const before=samples,m=group.children[0];assert.equal(group.children.length,1);
 assert.ok(m.count>0&&m.count<=98**2);assert.equal(m.geometry.index.count,12);
 const verts=m.geometry.attributes.position;
 assert.ok(verts.getX(0)<0&&verts.getZ(4)<0);
 const shader={...T.ShaderLib.lambert,uniforms:{}};m.material.onBeforeCompile(shader);
 assert.match(shader.fragmentShader,/grain>=vGrassCoverage/);
 assert.doesNotMatch(shader.vertexShader,/transformed.y\*=/);
 for(let i=0;i<m.count;i++){
   const a=m.instanceMatrix.array,k=i*16;
   assert.ok(Math.hypot(a[k],a[k+2])<=2.08);
 }
 assert.deepEqual(grassDistances.farFade,nativeRange(1));
 update(425,0);assert.equal(m.visible,true);
 update(451,0);assert.equal(m.visible,false);assert.equal(samples,before);
 assert.equal(distantGrass(new T.Group(),{...g,blockGrass:()=>true},()=>100),undefined);
});
