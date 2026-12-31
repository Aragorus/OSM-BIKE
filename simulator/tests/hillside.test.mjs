import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {hillside} from '../public/hillside.js?v=alpine-realism1';
import {METRES_PER_WORLD_UNIT as M} from '../public/units.js';
import {TILE_SIZE} from '../public/adt.js';

const grid={east:0,north:0};
function generate({vegetation=200,kind=0,slope=.37,alt=650,mediterranean=true,photo=true}={}){
 const land=photo?new Uint8Array(4096+128*128*2).fill(vegetation):null;
 if(land)land.fill(kind,0,4096);
 const trees=[],width=TILE_SIZE;
 const house={p:[[-95,-65],[-95,-105],[-45,-105],[-45,-65]]};
 const rocks=hillside(grid,land,[[width/2,0,width/2,width,6/M]],[house],trees,x=>alt+x*slope,mediterranean);
 return {trees,rocks};
}
test('cover is reproducible and follows imagery, terrain and biome',()=>{
 const dense=generate({vegetation:245});
 assert.deepEqual(generate({vegetation:245}),dense);
 assert.ok(dense.trees.length>generate({vegetation:0}).trees.length*4);
 assert.ok(dense.trees.some(p=>p[4]===6));
 assert.equal(dense.rocks.length,0);
 assert.equal(generate({kind:7}).trees.length,0);
 assert.equal(generate({alt:2400}).trees.length,0);
 const alpine=generate({mediterranean:false,photo:false,slope:1.24,alt:1100});
 assert.ok(alpine.rocks.length>100);
 assert.ok(alpine.trees.every(p=>p[4]!==6));
});
test('inferred foliage and rock masses respect mapped road and building clearances',()=>{
 const {rocks,trees}=generate({slope:1.16,vegetation:116,kind:5});
 assert.ok(rocks.length);assert.equal(trees.length,0); // explicitly mapped bare rock has no procedural foliage
 for(const [x,z,,,kind] of trees){
  assert.ok(Math.abs(x+243.84)>3+(kind===6?5.5:2));
  assert.ok(x< -95||x> -45||z< -105||z> -65);
 }
 for(const [x,,z,,r] of rocks){
  assert.ok(Math.abs(x+243.84)>3+1.75*r);
  assert.ok(x< -95-r||x> -45+r||z< -105-r||z> -65+r);
 }
});
test('every prepared Mallorca tile has georeferenced tone and vegetation channels',()=>{
 const dir=new URL('../public/data/mallorca/',import.meta.url);
 const {tiles,source,revision}=JSON.parse(fs.readFileSync(new URL('index.json',dir)));
 assert.equal(source.imagery.layer,'OI.OrthoimageCoverage');
 for(const {x,y,aerial} of tiles){
  const file=new URL(revision+'/scenery/'+x+'-'+y+'.pnoa.bin',dir);
  assert.equal(fs.statSync(file).size,4096+2*aerial*aerial);
 }
});
