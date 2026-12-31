import test from 'node:test';
import assert from 'node:assert/strict';
import {parseAsciiDem,sampleDem} from '../src/dem.mjs';
import {prepareTile,SIDE,SEGMENTS} from '../src/terrain.mjs';
const grid='ncols 2\nnrows 2\nxllcorner 100\nyllcorner 200\ncellsize 10\nNODATA_value -9999\n30 40\n10 20';
const fallback=()=>0;
test('projected origin, north-up rows and bilinear interpolation',()=>{
  const d=parseAsciiDem(grid);
  assert.equal(d.originX,110);assert.equal(d.originY,210);
  assert.equal(sampleDem(d,-5,5,fallback),30);
  assert.equal(sampleDem(d,5,-5,fallback),20);
  assert.equal(sampleDem(d,0,0,fallback),25);
});
test('centre headers and missing samples are handled',()=>{
  const d=parseAsciiDem(grid.replace('xllcorner 100','xllcenter 105').replace('yllcorner 200','yllcenter 205').replace('30 40','-9999 40'));
  assert.equal(d.originX,110);assert.equal(d.originY,210);
  assert.equal(sampleDem(d,-5,5,fallback),0);
  assert.equal(sampleDem(d,0,0,fallback),70/3);
});
test('outside coverage blends to fallback',()=>{
  const d=parseAsciiDem(grid);
  assert.equal(sampleDem(d,5+192,0,fallback),0);
  assert.ok(sampleDem(d,5+96,0,fallback)>0);
});
test('invalid grids are rejected',()=>{
  for(const s of [grid.replace('ncols 2','ncols 0'),grid+' 5',grid.replace('10 20','x 20'),grid.replace('cellsize 10','cellsize -1')])
    assert.throws(()=>parseAsciiDem(s));
  assert.throws(()=>parseAsciiDem(grid,{maxCells:3}));
});
test('DEM-backed neighbouring tiles share apron samples',()=>{
  const d=parseAsciiDem(grid),sample=(x,z)=>sampleDem(d,x,z,()=>x+z);
  const a=prepareTile(-1,0,sample),b=prepareTile(0,0,sample);
  for(let row=0;row<SIDE;row++)for(let k=0;k<3;k++)
    assert.equal(a.heights[row*SIDE+SEGMENTS+k],b.heights[row*SIDE+k]);
});

