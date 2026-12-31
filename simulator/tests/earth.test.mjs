import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {DOMParser} from '@xmldom/xmldom';
import {earthFrame,readGPX,rideGPX,trackRoute} from '../public/earth-track.js';
import {nearestRoad} from '../public/earth-stream.js?v=alpine-realism1';
import {METRES_PER_WORLD_UNIT as M} from '../public/units.js';
import {AutoPilot} from '../public/auto-pilot.js';

globalThis.DOMParser=DOMParser;
const read=path=>fs.readFileSync(new URL(path,import.meta.url),'utf8');

test('both GPX files parse and the public Mallorca route contains all supplied coordinates',()=>{
  const [ref]=readGPX(read('../../Mallorca 130.gpx'),'Mallorca.gpx');
  const xml=read('../public/data/mallorca/130.gpx');
  const [track]=readGPX(xml,'130.gpx');
  assert.equal(track.coords.length,3776);
  assert.deepEqual(track.coords,ref.coords);
  assert.ok(!xml.includes('athletes/'));
  const alps=readGPX(read('../../Great_Dolomites_Road.gpx'),'Dolomites.gpx');
  assert.deepEqual(alps.map(t=>t.coords.length),[3347,4291]);
  for(const t of [track,...alps]){
    const frame=earthFrame(t.coords[0]),route=trackRoute(t,frame);
    assert.ok(Math.abs(route.metres-t.metres)<1);
    assert.ok(route.points.every(p=>p.every(Number.isFinite)));
    const pilot=new AutoPilot();
    assert.ok(pilot.start(route));
    for(const i of [0,100,route.points.length-1]){
      const [,x,,z]=route.points[i];
      const p=frame.inverse(x*M,z*M);
      assert.ok(Math.abs(p[0]-t.coords[i][0])<1e-8&&Math.abs(p[1]-t.coords[i][1])<1e-8);
    }
  }
  assert.equal((track.metres/1000).toFixed(1),'130.1');
});
test('route points, namespaces, separate segments, and unsafe or missing coordinates',()=>{
  const gpx=body=>readGPX('<gpx xmlns="http://www.topografix.com/GPX/1/1">'+body+'</gpx>','Local.gpx');
  const route='<rte><rtept lat="0" lon="0"/><rtept lat="0" lon="0.001"/></rte>';
  const leg='<trkseg><trkpt lat="1" lon="0"/><trkpt lat="1" lon="1"/></trkseg>';
  const tracks=gpx(route+'<trk>'+leg+leg+'</trk>');
  assert.equal(tracks.length,3);
  assert.ok(tracks[0].metres>110&&tracks[0].metres<112);
  for(const input of ['',route.replace('lat="0"',''),route.replace('lat="0"','lat="91"'),route.replace('0.001','0')])assert.throws(()=>gpx(input));
  assert.throws(()=>readGPX('<!DOCTYPE gpx><gpx/>','invalid.gpx'));
});
test('a mid-ride start, antimeridian and ride export retain geographic coordinates',()=>{
  const t={coords:[[12,179.5],[12,179.999],[12,-179.999]]};
  const frame=earthFrame(t.coords[1]);
  const route=trackRoute(t,frame,1);
  assert.equal(route.points[0][0],0);
  assert.ok(route.metres<225&&route.points[1][1]<0&&route.points[1][1]>-250);
  const title='A & B <road>';
  const [restored]=readGPX(rideGPX(route.points,(x,z)=>frame.inverse(x*M,z*M),title),'r.gpx');
  assert.equal(restored.title,title);
  assert.equal(restored.coords[1][1],-179.999);
});
test('free rides project onto a nearby road without creating a line to the pin',()=>{
  const grid={east:0,north:0},segments=[[0,10,40,10,6,0,0,10,15,12]];
  const hit=nearestRoad(grid,segments,-20,0);
  assert.deepEqual(hit.point.slice(1,4),[-20,12.5/M,-10]);
  assert.equal(nearestRoad(grid,segments,0,-300),null);
});
