import test from 'node:test';
import assert from 'node:assert/strict';
import {earthFrame} from '../public/earth-track.js';
import {encodeEarthRider,decodeEarthRider,earthPeersNear} from '../public/earth-multiplayer.js';
import {createPresenceHandler,MemoryPresenceStore} from '../server/presence.mjs';
import {METRES_PER_WORLD_UNIT as M} from '../public/units.js';
const base={map:25833,room:'earth',heading:0,speed:5,incline:0,steering:0,visible:true,pedalling:true};
const geo=[39.85,2.81],a=earthFrame([39.84,2.8]),b=earthFrame([39.86,2.82]);
function packet(frame,point){const [x,z]=frame.project(point);return encodeEarthRider({...base,x:x/M,y:120/M,z:z/M},frame);}
test('different ride origins recover the same geographic rider position and elevation',()=>{
 const wire=packet(a,geo),local=decodeEarthRider(wire,b),expected=b.project(geo);
 assert.ok(Math.abs(local.x*M-expected[0])<1e-6);assert.ok(Math.abs(local.z*M-expected[1])<1e-6);assert.equal(local.y,120/M);assert.ok(!('x' in wire));
 assert.ok(earthPeersNear(packet(a,[0,179.99]),packet(b,[0,-179.99])));
});
test('presence shares nearby OSM riders across launch origins and excludes distant or invalid riders',async()=>{
 const handler=createPresenceHandler(new MemoryPresenceStore(),()=>1000);
 const send=(n,state)=>handler(new Request('https://example.test/multiplayer.php',{method:'POST',body:JSON.stringify({token:String(n).repeat(64),name:'Rider '+n,sequence:1,state})}));
 for(const [n,state] of [[1,packet(a,geo)],[2,packet(b,[39.851,2.811])],[3,packet(a,[41,4])]])assert.equal((await send(n,state)).status,200);
 const data=await (await send(1,packet(a,geo))).json();assert.equal(data.riders.length,1);assert.equal(data.riders[0].name,'Rider 2');assert.equal(data.online.length,3);
 assert.equal((await send(4,{...packet(b,geo),lat:91})).status,400);
});
