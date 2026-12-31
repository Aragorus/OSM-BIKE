import test from 'node:test';
import assert from 'node:assert/strict';
import {Worker} from 'node:worker_threads';
import {earthFrame} from '../public/earth-track.js';
import {buildStreets,roadWindow} from '../public/street-build.js';
import {liveSegments} from '../public/live-roads.js';
import {streetPlan} from '../public/street-plan.js';
import {streetQueue} from '../public/street-queue.js';
import {METRES_PER_WORLD_UNIT as M} from '../public/units.js';
import {TILE_SIZE} from '../public/adt.js';
import {gridHeight} from '../public/dolomites-grid.js';
const way=(id,a,b,tags={})=>({id,a,b,tags:{sidewalk:'both',...tags},station:0,c:'primary',dirt:false});
const centre=[46.5,11.35],widths={primary:7};
const ways=[way(1,[-30,-100],[-100,-100]),way(2,[-100,-100],[-170,-100]),way(3,[-100,-30],[-100,-100]),way(4,[-100,-100],[-100,-170])];
function input(east=0,roads=ways){
 const dem=earthFrame(centre).tiles(13),heights={get:()=>raster},raster=new Float32Array(512*512).fill(270);
 return {window:roadWindow(dem,heights,east,0),grid:{east:east/M,north:0,values:new Float32Array(4225).fill(270/M)},centre,widths,ways:roads,detail:null,blocks:[],props:[['traffic_signals',-100,-100,0,3],['street_lamp',-99,-100,0,3],['crossing',-100,-115,0,3]]};
}
test('four-arm junction clears poles, preserves crossing and suppresses paint only in the intersection',()=>{
 const {plan,rows}=buildStreets(input());
 assert.equal(plan.junctions.length,1);assert.equal(plan.corners.length,4);assert.ok(plan.kerbs.length>10);
 assert.equal(plan.props.length,3);
 for(const [,x,z] of plan.props.slice(0,2)){assert.ok(Math.abs(x+100)>3.5&&Math.abs(z+100)>3.5);}
 assert.equal(plan.props[2][4],3.5);
 const pixel=(x,z)=>plan.markings[4*(514*Math.round(z*512/(TILE_SIZE*M)+.5)+Math.round(x*512/(TILE_SIZE*M)+.5))+3];
 assert.equal(pixel(100,100),0);assert.equal(pixel(100,125),255);
 assert.ok(rows.some(s=>s.junction));
});
test('a T endpoint splits a simplified through road, while independent crossings and bridges stay separate',()=>{
 const main=way(1,[-20,-100],[-180,-100]),branch=way(2,[-100,-40],[-100,-100]);
 const plan=roads=>streetPlan(liveSegments(roads,0,0,widths,()=>200),0,0);
 assert.equal(plan([main,branch]).junctions.length,1);
 assert.equal(plan([main,way(2,[-100,-40],[-100,-160])]).junctions.length,0);
 assert.equal(plan([main,{...branch,bridge:true}]).junctions.length,0);
});
test('adjacent tiles share a junction and matching edge heights',()=>{
 const side=TILE_SIZE*M,roads=ways.map(w=>({...w,a:[w.a[0]+100-side,w.a[1]],b:[w.b[0]+100-side,w.b[1]]}));
 const a=buildStreets(input(0,roads)),b=buildStreets(input(-side,roads));
 assert.ok(Math.abs(a.plan.junctions[0].p[0]-b.plan.junctions[0].p[0]-side)<1e-6);
 for(let z=70;z<130;z++)assert.equal(gridHeight({...a,east:0,north:0},-TILE_SIZE,-z/M),gridHeight({...b,east:-TILE_SIZE,north:0},-TILE_SIZE,-z/M));
});
test('worker survives blocked storage and preserves row metadata over structured clone',async()=>{
 const url=new URL('../public/street-worker.js',import.meta.url).href;
 const worker=new Worker(`const {parentPort}=require('node:worker_threads');global.self={postMessage:r=>parentPort.postMessage(r)};global.indexedDB=null;import('${url}').then(()=>parentPort.on('message',data=>self.onmessage({data})))`,{eval:true});
 try{
  const response=await new Promise((resolve,reject)=>{worker.on('message',resolve);worker.on('error',reject);worker.postMessage({id:1,input:input()});});
  assert.equal(response.error,undefined);assert.equal(response.result.rows[0].paint,'full');assert.equal(response.result.plan.corners.length,4);
 }finally{await worker.terminate();}
});
test('fallback queue cancels an abandoned ride',async()=>{
 const c=new AbortController(),run=streetQueue(c.signal);
 const result=run(input());c.abort();await assert.rejects(result,{name:'AbortError'});
});
import {readFileSync} from 'node:fs';
test('Bolzano start junction reconstructed from prepared Dolomites road coordinates',()=>{
 const source=new URL('../public/data/dolomites/',import.meta.url);
 const catalog=JSON.parse(readFileSync(new URL('index.json',source)));
 const data=JSON.parse(readFileSync(new URL(catalog.revision+'/35-47.json',source)));
 const roads=data.map(([x,z,u,v,width,dirt,station,h,y,id],i)=>({
   a:[-x*M,-z*M],b:[-u*M,-v*M],id:id??i,c:width*M>=3?'primary':'path',
   station:station??0,dirt:!!dirt,tags:{width:width*M}
 }));
 const row=roads.find(w=>w.id===216490201&&Math.abs(w.a[0]+485.51*M)<.1);
 const job=input(0,roads);job.props=[['traffic_signals',...row.a,0,3]];
 const {plan}=buildStreets(job);
 assert.ok(plan.junctions.some(({p})=>Math.hypot(p[0]+row.a[0],p[1]+row.a[1])<.1));
 assert.equal(plan.props.length,1);
 assert.ok(Math.hypot(plan.props[0][1]-row.a[0],plan.props[0][2]-row.a[1])>3);
});
test('parallel benches generate retaining faces without joining the two roads',()=>{
 const roads=[way(1,[-20,-100],[-200,-100]),way(2,[-20,-112],[-200,-112])];
 const rows=liveSegments(roads,0,0,widths,(x,z)=>z>-106?200:190);
 const plan=streetPlan(rows,0,0);
 assert.equal(plan.junctions.length,0);assert.ok(plan.walls.length>0);
 assert.ok(plan.walls.every(([a])=>a[1]<-104&&a[1]>-108));
});
test('a short offset connector stays inside the combined marking exclusion',()=>{
 const main=way(1,[-30,-100],[-170,-100]);
 const {plan}=buildStreets(input(0,[main,way(2,[-100,-30],[-100,-100]),way(3,[-110,-100],[-110,-165])]));
 assert.ok(plan.junctions.some(j=>Math.abs(j.p[0]-105)<.02));
});
import {markingPixels} from '../public/dolomites-roads.js?v=alpine-realism1';
import {localFeatures} from '../public/osm-world.js';
test('opposing marking fields cannot paint through a parallel gap',()=>{
 const rows=[40,52].map((z,i)=>[30/M,z/M,130/M,z/M,6/M,0,0,0,0,i+1]);
 const map=markingPixels(rows),step=TILE_SIZE*M/512,i=Math.round(80/step+.5);
 const offset=j=>4*(514*j+i),alpha=j=>map[offset(j)+3];
 const d=j=>(map[offset(j)]*256+map[offset(j)+1])/4096-8;
 let flips=0;
 for(let j=Math.round(44/step);j<Math.round(48/step);j++){
   if(d(j)*d(j+1)<0){flips++;assert.equal(alpha(j)+alpha(j+1),0);}
 }
 assert.equal(flips,1);
 for(const z of [40,42,50,52])assert.equal(alpha(Math.round(z/step+.5)),255);
});
test('separate cycleway replaces the inferred track only on its own side',()=>{
 const main=way(1,[-20,-100],[-200,-100],{cycleway:'track',sidewalk:'no'});
 const path={...way(2,[-20,-106],[-200,-106],{width:2}),c:'path',subclass:'cycleway'};
 const {plan}=buildStreets(input(0,[main,path]));
 const tracks=plan.walks.filter(w=>w.cycle);
 assert.ok(tracks.length>0);
 assert.ok(tracks.every(w=>w.poly.every(p=>p[1]<100)));
});
test('layered rail deck, upper bridge, road and tunnel have independent grades',()=>{
 const job=input(0,[way(1,[-10,-100],[-190,-100]),
  way(2,[-10,-10],[-190,-190],{bridge:'yes',layer:2}),
  way(3,[-190,-10],[-10,-190],{tunnel:'yes',layer:-1})]);
 const features=[{id:15,t:{railway:'rail',bridge:'yes',layer:1},p:[[-100,-10],[-100,-190]]}];
 job.railWays=localFeatures({features},[],0,0,TILE_SIZE*M,[]).railWays;
 const {plan,rows}=buildStreets(job);
 assert.ok(rows.every(r=>!r.rail));
 const crossing=plan.rails.find(f=>Math.abs(f.p[0][1]+100)<.01);
 assert.ok(crossing.bridge&&crossing.noPier);
 const near=rows.filter(r=>Math.hypot(r[0]*M-100,r[1]*M-100)<5);
 const deck=near.find(r=>r.bridge),ground=near.find(r=>r[9]===1),bore=near.find(r=>r.tunnel);
 assert.ok(deck.noPier);
 assert.ok(deck[7]-crossing.grade[0]>6);
 assert.ok(crossing.grade[0]-ground[7]>6);
 assert.ok(ground[7]-bore[7]>6);
 assert.equal(plan.junctions.length,0);
});
test('level crossings omit ballast and parallel tracks survive duplicate filtering',()=>{
 const job=input(0,[way(1,[-10,-100],[-190,-100])]);
 const track=(id,x)=>({id,p:[[x,-10],[x,-190]],t:{railway:'rail'}});
 job.railWays=localFeatures(null,[track(1,-100),track(1,-100),track(2,-105)],0,0,TILE_SIZE*M,[]).railWays;
 assert.equal(job.railWays.length,2);
 const {plan}=buildStreets(job);
 assert.equal(new Set(plan.rails.filter(f=>f.crossing).map(f=>f.id)).size,2);
 assert.ok(plan.rails.some(f=>!f.crossing));
});
test('junction has a closed surface and mapped paths cut kerbs without creating a motor junction',()=>{
 const {plan}=buildStreets(input());
 assert.ok(plan.intersections.length>0);
 for(const poly of plan.intersections)assert.deepEqual(poly[0],poly.at(-1));
 const job=input(0,[way(1,[-10,-100],[-190,-100]),
   {...way(2,[-100,-100],[-100,-150],{width:2}),c:'path',subclass:'footway'}]);
 job.props=[];
 const path=buildStreets(job).plan;
 assert.equal(path.junctions.length,0);
 assert.ok(path.kerbs.length>0);
 assert.ok(!path.kerbs.some(([a,b])=>a[1]<-100&&Math.abs((a[0]+b[0])/2+100)<1));
});
