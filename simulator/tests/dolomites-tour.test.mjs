import fs from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../public/vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {buildings} from '../public/vigo.js';
import {installRoadbed} from '../scripts/check-road-grades.mjs';
import {gradeRoads} from '../public/dolomites-roads.js?v=alpine-realism1';
import {makeCourse} from '../public/dolomites-tour.js';
import {AutoPilot} from '../public/auto-pilot.js';
import {rideStep} from '../public/riding.js';
import {worldTile} from '../public/tile-window.js';
import {METRES_PER_WORLD_UNIT as M} from '../public/units.js';
import {decodeGrid,gridHeight} from '../public/dolomites-grid.js';

const dir=new URL('../public/data/dolomites/',import.meta.url);
const read=name=>JSON.parse(fs.readFileSync(new URL(name,dir)));
const {revision,tiles}=read('index.json');
const catalog=new Set(tiles.map(t=>t.x+'-'+t.y));
for(const track of [1,2])test('GPX '+track+' can be steered all the way to Cortina on loaded terrain',()=>{
  const data=read('tour-'+track+'.json');
  assert.equal(data.revision,revision);
  const course=makeCourse(data),pilot=new AutoPilot();
  const [,u,,v,angle]=course.startAt(0);
  let x=u*M,z=v*M,heading=angle,steps=0,maxMiss=0;
  const grids=new Map();
  pilot.start({...course,steeringPoints:course.navigation});
  while(pilot.enabled&&steps++<640000){
    const t=worldTile(x/M,z/M),id=t.x+'-'+t.y;
    if(!grids.has(id)){
      assert.ok(catalog.has(id),id);
      const raw=fs.readFileSync(new URL(revision+'/'+id+'.bin',dir));
      const grid=decodeGrid(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength),t.x,t.y);
      const tile=tiles.find(q=>q.x===t.x&&q.y===t.y);
      if(tile.roads)gradeRoads(grid,read(revision+'/'+id+'.json'));
      installRoadbed(grid,new URL(revision+'/'+id,dir),tile);
      grids.set(id,grid);
    }
    const grid=grids.get(id);
    assert.ok(Number.isFinite(gridHeight(grid,x/M,z/M)));
    pilot.tick({x,z},heading,6);
    maxMiss=Math.max(maxMiss,pilot.nearest({x,z}).gap);
    const step=rideStep(heading,1,pilot.steering,1/30,6);
    x+=step.dx;z+=step.dz;heading=step.heading;
  }
  assert.equal(pilot.status,'Route complete');
  assert.ok(maxMiss<4.5,'maximum deviation '+maxMiss);
  assert.ok(grids.size>150);
});
test('a concave OSM footprint has the correct roof area and all mapped wall corners',()=>{
  const p=[[0,0,20],[12,0,20],[12,4,20],[4,4,20],[4,10,20],[0,10,20]];
  const root=new T.Group();
  buildings(root,{houses:[{id:17,p,h:6,kind:'house'}]});
  const mesh=root.children[0],pos=mesh.geometry.attributes.position;
  let area=0;
  const corners=new Set();
  for(let i=0;i<pos.count;i+=3){
    const v=[0,1,2].map(j=>[pos.getX(i+j),pos.getZ(i+j),pos.getY(i+j)]);
    for(const [x,z,y] of v)if(y<20)corners.add(x+'/'+z);
    if(v.every(a=>a[2]>=26)){
      const [a,b,c]=v;
      area+=Math.abs((b[0]-a[0])*(c[1]-a[1])-(c[0]-a[0])*(b[1]-a[1]))/2;
    }
  }
  assert.deepEqual(corners,new Set(p.map(([x,z])=>x+'/'+z)));
  assert.ok(Math.abs(area-72)<.001);
  mesh.geometry.dispose();mesh.material.dispose();
});
test('the forest coverage file spans the complete relief and contains clearings',()=>{
  const {cols,rows}=read('horizon.json');
  const bytes=fs.readFileSync(new URL(revision+'/scenery/canopy.bin',dir));
  assert.equal(bytes.length,(cols-1)*(rows-1)*4);
  assert.ok(bytes.includes(0)&&bytes.includes(255));
});
