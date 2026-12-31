import test from 'node:test';
import assert from 'node:assert/strict';
import {beachMoisture,wrackBand,wetSandPixels,WET_SAND_LAYER,BEACH_WRACK_LAYER} from '../public/beach-detail.js';
import {Cover as C,mapCover} from '../public/earth-cover.js?v=alpine-realism1';
import {choosePlant} from '../public/plant-sprite-plan.js?v=alpine-realism1';
import {materialFiles,asphaltOverlays} from '../public/local-ground.js?v=alpine-realism1';
import {METRES_PER_WORLD_UNIT as M} from '../public/units.js';
const rect=(l,r,b=-40,t=550)=>[[l,b],[l,t],[r,t],[r,b]];
const grid=()=>({values:new Float32Array(4225).fill(1/M)});

test('wet sand is a separate seamless derivative, not a road material or another sampler',()=>{
 const n=32,dry=new Uint8Array(n*n*4);for(let i=0;i<dry.length;i+=4)dry.set([218+(i%7),180+(i%5),140+(i%3),255],i);
 const original=dry.slice(),wet=wetSandPixels(dry,n);assert.deepEqual(dry,original);assert.equal(wet.length,dry.length);
 for(let c=0;c<3;c++){let a=0,b=0;for(let i=c;i<dry.length;i+=4){a+=dry[i];b+=wet[i];}assert.ok(b/a>.63&&b/a<.8);}
 assert.ok(wet.every((v,i)=>i%4!==3||v===255));assert.equal(WET_SAND_LAYER,materialFiles.length+asphaltOverlays.length);assert.equal(BEACH_WRACK_LAYER,WET_SAND_LAYER+1);
});
test('swash follows world coordinates with variable moisture width and broken parallel wrack bands',()=>{
 assert.equal(beachMoisture(0,0,0),1);assert.equal(beachMoisture(20,0,0),0);
 const widths=Array.from({length:60},(_,i)=>beachMoisture(5,20,i));assert.ok(Math.max(...widths)-Math.min(...widths)>.18);
 assert.equal(wrackBand(0),0);assert.equal(wrackBand(1),0);assert.ok(wrackBand(.26)>.9);assert.ok(wrackBand(.73)>.35&&wrackBand(.73)<.5);assert.ok(wrackBand(.575)<.01);
});
test('ocean beaches get a wavy damp mask; inland sand and lakes never do',()=>{
 const a=grid(),b=grid(),lake=grid(),inland=grid(),size=256;
 const zones=[{code:C.ocean,rings:[rect(-256,0)]},{code:C.sand,rings:[rect(0,256)]}];
 mapCover(a,zones,256,256,size,M);mapCover(b,zones,0,256,size,M);
 const rows=Array.from({length:256},(_,j)=>a.damp[j*256+250]);assert.ok(new Set(rows).size>10);
 for(let y=1;y<=256;y++)for(const x of [0,1]){const i=2*(258*y+256+x),j=2*(258*y+x);assert.deepEqual(a.materials.subarray(i,i+2),b.materials.subarray(j,j+2));}
 mapCover(lake,[{code:C.water,rings:[rect(-256,0)]},{code:C.sand,rings:[rect(0,256)]}],256,256,size,M);mapCover(inland,[{code:C.sand,rings:[rect(0,256)]}],256,256,size,M);
 assert.equal(lake.damp,undefined);assert.equal(inland.damp,undefined);assert.ok(inland.materials.every((v,i)=>i%2===0||v===0));
 assert.equal(choosePlant(C.sand,{procPlants:true},0,0,{beachMoisture:.38}),null);
});

test('wet sand removes large dry ripple shadows instead of merely dimming them',()=>{
 const n=64,dry=new Uint8Array(n*n*4);
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){
  const ripple=Math.round(36*Math.sin(x*2*Math.PI/16));dry.set([190+ripple,140+ripple,95+ripple,255],(y*n+x)*4);
 }
 const wet=wetSandPixels(dry,n),red=Array.from(wet.filter((_,i)=>i%4===0));
 assert.ok(Math.max(...red)-Math.min(...red)<=6);
 assert.deepEqual(wet,wetSandPixels(dry,n));
 // Mean intensities in the ripple crests and troughs are nearly identical.
 const columnMean=x=>Array.from({length:n},(_,y)=>wet[(y*n+x)*4]).reduce((a,b)=>a+b)/n;
 assert.ok(Math.abs(columnMean(4)-columnMean(12))<1);
});
