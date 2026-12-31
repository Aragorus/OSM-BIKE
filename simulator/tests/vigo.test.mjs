import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {roadIndex,earthwork} from '../public/vigo-road.js';
import {decodeGrid,gridHeight} from '../public/dolomites-grid.js';
import {worldTile} from '../public/tile-window.js';
import {METRES_PER_WORLD_UNIT as M} from '../public/units.js';
import {vigoMap} from '../public/vigo.js';
const dir=new URL('../public/data/dolomites/',import.meta.url);
const data=JSON.parse(fs.readFileSync(new URL('vigo.json',dir)));
const {path,spans}=data;
const nearest=roadIndex(path);
test('Vigo structures and connected road profile',()=>{
  assert.equal(spans.filter(x=>x.type==='bridge').length,4);
  assert.equal(spans.filter(x=>x.type==='tunnel').length,1);
  assert.ok(Math.abs(path.at(-1)[3]-1839.7)<1);
  for(let i=1;i<path.length;i++){
    const [x,z,h,s]=path[i],a=path[i-1];
    assert.ok(s>a[3]&&s-a[3]<2.01);
    assert.ok(Math.abs((h-a[2])/(s-a[3]))<.13);
    assert.ok(Math.abs(nearest(x,z).height-h)<.002);
  }
  assert.equal(earthwork(null,123),123);
});
test('Vigo mesh and terrain clear the riding surface',async t=>{
  const catalog=JSON.parse(fs.readFileSync(new URL('index.json',dir)));
  t.mock.method(globalThis,'fetch',async()=>({ok:true,json:async()=>data}));
  const map=await vigoMap({index:new Map([['test',catalog]]),route:catalog.route},'bridge');
  const {preview}=map;
  assert.ok(preview.root.children.length>5);
  for(const mesh of preview.root.children){
    assert.ok(mesh.geometry.attributes.position.array.every(Number.isFinite));
    assert.ok(mesh.geometry.attributes.normal.array.every(Number.isFinite));
  }
  const tiles=new Map();
  let clearance=Infinity;
  for(let i=1;i<path.length;i++){
    const [x,z,h]=path[i],a=path[i-1],len=Math.hypot(x-a[0],z-a[1]);
    for(const side of [-3,0,3]){
      const u=(x-side*(z-a[1])/len)/M,v=(z+side*(x-a[0])/len)/M;
      const tile=worldTile(u,v),id=tile.x+'-'+tile.y;
      if(!tiles.has(id)){
        const buf=fs.readFileSync(new URL(data.revision+'/'+id+'.bin',dir));
        const grid=decodeGrid(buf.buffer.slice(buf.byteOffset,buf.byteOffset+buf.byteLength),tile.x,tile.y);
        assert.ok(preview.sculpt(grid));tiles.set(id,grid);
      }
      const ground=gridHeight(tiles.get(id),u,v)*M;
      clearance=Math.min(clearance,h-ground);
      assert.ok(preview.at(u,v));
    }
  }
  preview.dispose();
  assert.ok(clearance>0,'minimum clearance '+clearance);
});
import {AutoPilot} from '../public/auto-pilot.js';
import {rideStep} from '../public/riding.js';
test('guided tour follows the road through both roundabouts and all structures',()=>{
  const pilot=new AutoPilot();
  const points=path.map(([x,z,y,s])=>[s,x/M,y/M,z/M,0]);
  pilot.start({points});
  let [x,z]=path[0],heading=Math.atan2(x-path[1][0],z-path[1][1]),worst=0;
  for(let i=0;i<11000&&pilot.enabled;i++){
    pilot.tick({x,z},heading,6);
    const step=rideStep(heading,1,pilot.steering,1/30,6);
    x+=step.dx;z+=step.dz;heading=step.heading;
    worst=Math.max(worst,nearest(x,z)?.distance??Infinity);
  }
  assert.equal(pilot.status,'Route complete');
  assert.ok(worst<3.45,'maximum lateral error '+worst);
});
