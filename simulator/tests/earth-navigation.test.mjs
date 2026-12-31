import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {proj4} from '../public/vendor/geo.js';
import {earthFrame} from '../public/earth-track.js';
import {EarthNavigation,navigationView} from '../public/earth-navigation.js';
import {METRES_PER_WORLD_UNIT as M} from '../public/units.js';

function verify(locate,x,z){
  for(const [pixels,metres] of [[70,20],[70,100],[70,500],[260,90],[260,240],[260,500]]){
    const scale=pixels*M/metres;
    const {matrix:[a,b,c,d],tiles}=navigationView(locate,x,z,scale,pixels);
    assert.ok(tiles.length>0&&tiles.length<=16);
    for(const angle of [0,1,2,3,4,5,6]){
      const dx=Math.cos(angle)*metres*.93/M,dz=Math.sin(angle)*metres*.93/M;
      const [lat,lon]=locate(x-dx,z-dz),n=2**tiles[0].zoom;
      const u=n*(lon+180)/360,v=n*(1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)/2;
      const t=tiles.find(t=>t.x===Math.floor(u)&&t.y===Math.floor(v));
      assert.ok(t,'missing tile in view');
      const i=t.dx+u-t.x,j=t.dy+v-t.y;
      assert.ok(Math.hypot(a*i+c*j-dx*scale,b*i+d*j-dz*scale)<.1,'map and GPX disagree');
    }
  }
}

test('map and route coordinates agree on live rides, including longitude wrap',()=>{
  for(const coords of [[37.8199,-122.47855],[12,179.99999],[39.96,3.21]]){
    const frame=earthFrame(coords);
    verify((x,z)=>frame.inverse(x*M,z*M),0,0);
  }
});
test('both displays follow the projection on the prepared Dolomites route',()=>{
  const {source,route}=JSON.parse(readFileSync(new URL('../public/data/dolomites/index.json',import.meta.url)));
  const transform=proj4('EPSG:4326',source.projection);
  const locate=(x,z)=>transform.inverse([source.easting-x*M,source.northing+z*M]).reverse();
  for(const [,x,,z] of [route.points[0],route.points.at(-1)])verify(locate,x,z);
});
test('ride maps reuse local satellite rasters and road masks without image downloads',t=>{
  const frame=earthFrame([0,0]),calls=[],pixels=new Uint8ClampedArray(256*256*4);
  const surface={image:{width:516,height:516},border:2};
  const terrain=new Map([['32/32',{data:{grid:{east:0,north:0,cover:true}},surface}]]);
  let available=false,lookups=0,uploads=0;
  const old=globalThis.OffscreenCanvas,oldData=globalThis.ImageData;
  globalThis.OffscreenCanvas=class {getContext(){return {drawImage(){},fillRect(){},putImageData(){uploads++;}};}};
  globalThis.ImageData=class {};
  t.after(()=>{globalThis.OffscreenCanvas=old;globalThis.ImageData=oldData;});
  const nav=new EarthNavigation((x,z)=>frame.inverse(x*M,z*M),terrain,(i,j)=>{
    assert.ok([4095,4096].includes(i)&&[4095,4096].includes(j));
    lookups++;return available?pixels:null;
  });
  const ctx={save(){},restore(){},fillRect(){},transform(){},drawImage(image){calls.push(image);}};
  nav.draw(ctx,0,0,1,70);
  assert.equal(calls.length,1);const road=calls[0];
  available=true;calls.length=0;nav.draw(ctx,0,0,1,70);
  assert.equal(calls.length,5);assert.equal(calls.at(-1),road);
  nav.draw(ctx,0,0,2,260);
  assert.equal(uploads,1);assert.equal(lookups,12);
  nav.satellite=false;calls.length=0;nav.draw(ctx,0,0,1,70);
  assert.deepEqual(calls,[road]);assert.equal(lookups,12);
  assert.equal(nav.layers.size,2);
});

test('minimap can show the decoded terrain photo without raw satellite rasters',t=>{
  const frame=earthFrame([0,0]),photo={rgb:new Uint8Array(66*66*4).fill(100)},calls=[];
  const old=globalThis.OffscreenCanvas,oldData=globalThis.ImageData;
  globalThis.OffscreenCanvas=class {constructor(w,h){this.width=w;this.height=h;}getContext(){return {drawImage(){},fillRect(){},putImageData(data){assert.equal(data.pixels[3],255);}};}};
  globalThis.ImageData=class {constructor(pixels){this.pixels=pixels;}};
  t.after(()=>{globalThis.OffscreenCanvas=old;globalThis.ImageData=oldData;});
  const terrain=new Map([['32/32',{data:{grid:{east:0,north:0,satellite:photo,cover:true}}}]]);
  const nav=new EarthNavigation((x,z)=>frame.inverse(x*M,z*M),terrain,null);
  const ctx={save(){},restore(){},fillRect(){},transform(){},drawImage(image){calls.push(image);}};
  nav.draw(ctx,-10,-10,1,70);
  assert.equal(calls.length,1);assert.equal(calls[0].width,66);
  nav.satellite=false;calls.length=0;nav.draw(ctx,-10,-10,1,70);assert.equal(calls.length,0);
});
