import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Cover as C} from '../public/earth-cover.js?v=alpine-realism1';
import {TILE_SIZE} from '../public/adt.js?v=river3';
import {METRES_PER_WORLD_UNIT as M} from '../public/units.js';
import {treeGroundAllowed} from '../public/terrain-vegetation-mask.js';
const span=TILE_SIZE*M;
function grid(slope=0){return {east:0,north:0,values:Float32Array.from({length:65*65},(_,i)=>(i%65)*TILE_SIZE/64*slope),cover:new Uint8Array(256*256).fill(C.wood),land:new Uint8Array(4096).fill(C.wood)};}
const point=(u=.5,v=.5)=>[-span*u,-span*v];
test('Mapped bare rock, scree and quarry are unplantable, but neighboring woodland is retained',()=>{
 const g=grid();for(const kind of [C.rock,C.gravel,C.quarry]){
  g.cover.fill(C.wood);for(let r=120;r<136;r++)g.cover.fill(kind,r*256+120,r*256+136);
  assert.equal(treeGroundAllowed(g,...point()),false);assert.equal(treeGroundAllowed(g,...point(.15,.15)),true);
 }
 g.cover.fill(C.wood);assert.equal(treeGroundAllowed(g,...point()),true);
 delete g.cover;g.land.fill(C.rock);assert.equal(treeGroundAllowed(g,...point()),false);
});
test('Vegetated steep slopes survive, exposed and near-vertical cliffs are excluded',()=>{
 assert.equal(treeGroundAllowed(grid(.35),...point()),true);
 assert.equal(treeGroundAllowed(grid(1.05),...point()),true);
 assert.equal(treeGroundAllowed(grid(3.1),...point()),false);
 const barren=grid(1.05);barren.cover.fill(0);assert.equal(treeGroundAllowed(barren,...point()),false);
 const g=grid(1.05);g.cover.fill(C.paving);assert.equal(treeGroundAllowed(g,...point()),true);
});
test('Read the live texture apron, including updated rock cover and bordering tile samples',()=>{
 const g=grid();g.materials=new Uint8Array(258*258*2);
 for(let i=0;i<258*258;i++)g.materials[i*2]=C.wood;
 assert.equal(treeGroundAllowed(g,...point(0,.5)),true);
 for(let r=0;r<258;r++)g.materials[2*r*258]=C.rock;
 assert.equal(treeGroundAllowed(g,...point(0,.5)),false);assert.equal(treeGroundAllowed(g,...point(.01,.5)),true);
});
