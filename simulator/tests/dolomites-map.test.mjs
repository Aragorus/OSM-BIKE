import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import * as THREE from '../public/vendor/three.module.js';
import {TILE_SIZE} from '../public/adt.js';
import {CELLS,decodeGrid,DOLOMITES_ID,gridGeometry,gridHeight} from '../public/dolomites-grid.js';
import {worldTile} from '../public/tile-window.js';
import {START_LOCATIONS} from '../public/start-locations.js';
import {METRES_PER_WORLD_UNIT as M} from '../public/units.js';

const directory=new URL('../public/data/dolomites/',import.meta.url);
const {tiles,route,revision,source}=JSON.parse(await readFile(new URL('index.json',directory),'utf8'));
const entries=new Map(tiles.map(tile=>[`${tile.x}/${tile.y}`,tile]));
const loaded=new Map();
async function grid(x,y){
  const key=`${x}/${y}`;
  if(!loaded.has(key)){
    const raw=await readFile(new URL(`${revision}/${x}-${y}.bin`,directory));
    loaded.set(key,decodeGrid(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength),x,y));
  }
  return loaded.get(key);
}

test('the installed GPX route is fully covered and follows the physics surface',async()=>{
  assert.equal(START_LOCATIONS.find(entry=>entry.id===route.location).mapId,DOLOMITES_ID);
  assert.equal(route.points.length,source.trackCount);
  assert.ok(route.metres>110000&&route.metres<111000);
  let distance=0;
  for(const [i,[at,x,y,z,heading]] of route.points.entries()){
    const cell=worldTile(x,z);
    assert.ok(entries.has(`${cell.x}/${cell.y}`));
    assert.ok(Number.isFinite(heading));
    assert.equal(gridHeight(await grid(cell.x,cell.y),x,z),y);
    if(i>0){
      const previous=route.points[i-1];
      distance+=Math.hypot(x-previous[1],z-previous[3])*M;
      assert.ok(at>previous[0]);
    }
    assert.ok(Math.abs(at-distance)<1e-6);
  }
  assert.ok(Math.abs(route.metres-distance)<1e-6);
});

test('Bolzano, the middle of the GPX and Cortina have matched terrain and OSM roads',async()=>{
  const width=CELLS+1;
  for(const i of [0,Math.floor(route.points.length/2),route.points.length-1]){
    const [,x,h,z]=route.points[i],cell=worldTile(x,z);
    const terrain=await grid(cell.x,cell.y),east=await grid(cell.x+1,cell.y),south=await grid(cell.x,cell.y+1);
    for(let edge=0;edge<width;edge++){
      assert.equal(terrain.values[edge*width+CELLS],east.values[edge*width]);
      assert.equal(terrain.values[CELLS*width+edge],south.values[edge]);
    }
    const {positions,indices}=gridGeometry(terrain);
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.BufferAttribute(positions,3));
    geometry.setIndex(new THREE.BufferAttribute(indices,1));
    const material=new THREE.MeshBasicMaterial();
    const surface=new THREE.Mesh(geometry,material);
    const ray=new THREE.Raycaster(new THREE.Vector3(x,h+100,z),new THREE.Vector3(0,-1,0));
    const hit=ray.intersectObject(surface)[0];
    assert.ok(hit&&Math.abs(hit.point.y-h)<.025);
    geometry.dispose();material.dispose();
    assert.ok(entries.get(`${cell.x}/${cell.y}`).roads);
    const lines=JSON.parse(await readFile(new URL(`${revision}/${cell.x}-${cell.y}.json`,directory),'utf8'));
    assert.ok(lines.length>0&&lines.every(line=>[6,10].includes(line.length)&&line.every(Number.isFinite)));
    assert.ok(terrain.east-x>=0&&terrain.east-x<=TILE_SIZE);
  }
});
