import test from 'node:test';
import assert from 'node:assert/strict';
import {METRES_PER_WORLD_UNIT as M} from '../public/units.js';
import {elevationSource} from '../public/live-elevation.js';
import {bridgeAt,bridgeMeshes,bridgeSurvey} from '../public/live-bridges.js?v=alpine-realism1';
import {earthFrame} from '../public/earth-track.js';
import {nearestRoad} from '../public/earth-stream.js?v=alpine-realism1';
import {liveRoadbed,liveSegments,railPoint} from '../public/live-roads.js';
import {gridHeight} from '../public/dolomites-grid.js';
import {routeMarkings} from '../public/dolomites-roads.js?v=alpine-realism1';
const widths={minor:5,tertiary:6,path:2,service:3};
const grid=()=>({east:0,north:0,values:new Float32Array(4225).fill(0)});
const way=(x,y,extra={})=>({a:[x,-80],b:[y,-80],station:0,c:'minor',id:112,dirt:false,...extra});

test('missing DEMs sample the correct parent quadrant, sharing the request',async()=>{
  const calls=[];
  const terrain=elevationSource(async(z,x,y)=>{
    calls.push([z,x,y]);
    return z===12?Float32Array.from({length:512**2},(_,i)=>i%512+Math.floor(i/512)*2):null;
  });
  const [a,b]=await Promise.all([terrain(13,3,2),terrain(13,2,3)]);
  assert.equal(a[1026],256.75+2*.75);
  assert.equal(b[1026],.75+2*256.75);
  assert.deepEqual(calls.filter(([z])=>z===12),[[12,1,1]]);
  await assert.rejects(elevationSource(async()=>null)(13,1,1),/Elevation coverage/);
});

test('small and major roads flatten a steep side slope and maintain the same grade',()=>{
  for(const c of ['minor','tertiary']){
    const g=grid(),sample=(x,z)=>200+x*.04+(z+80)*.8;
    const rows=liveSegments([way(-5,-200,{c})],0,0,widths,sample);
    liveRoadbed(g,rows);
    for(const x of [-60,-100,-150])for(const offset of [-2,0,2]){
      assert.ok(Math.abs(gridHeight(g,x/M,(-80+offset)/M)*M-sample(x,-80))<.01);
    }
    assert.equal(rows[1][6],195/33);
  }
});

test('edge-only paint, explicit lane markings, guard rail side and trail exclusions',()=>{
  const detail={tags:new Map(),rail:(x,z)=>z< -82};
  const roads=(extra={})=>liveSegments([way(-20,-100,extra)],0,0,widths,()=>50,detail);
  const rows=roads();
  assert.equal(rows[0].paint,'edge');
  assert.equal(rows[0].guard,1);
  const texture=routeMarkings(rows);
  assert.ok(texture.image.data.every((v,i)=>i%4!==2||v===0));
  texture.dispose();
  detail.tags.set(11,{lane_markings:'no'});
  assert.equal(roads()[0].paint,'edge');
  detail.tags.set(11,{edge_markings:'no'});
  assert.equal(routeMarkings(roads()),null);
  detail.tags.set(11,{lane_markings:'yes',guard_rail:'yes'});
  assert.equal(roads()[0].paint,'full');
  assert.equal(roads({c:'service'})[0].guard,3);
  assert.equal(routeMarkings(roads({dirt:true})),null);
  const wear=routeMarkings(roads({c:'path'}));
  assert.ok(wear,'natural paths now carry bicycle wear distances');
  assert.ok(wear.image.data.some((v,i)=>i%4===3&&v===204));
  assert.ok(!wear.image.data.some((v,i)=>i%4===3&&v===255),'no lane paint on a path');
  wear.dispose();
});

test('both shoulders meet at a bend on the smoothed road grade',()=>{
  const rows=liveSegments([way(-20,-26),way(-26,-30,{b:[-30,-84]})],0,0,widths,(x,z)=>120+x*.05+z*.2);
  for(const sign of [-1,1]){
    const a=railPoint(rows[0].shoulder,1,sign),b=railPoint(rows[1].shoulder,0,sign);
    assert.ok(a.every((n,i)=>Math.abs(n-b[i])<1e-8));
  }
});

test('deck spans a ravine at approach level and preserves riding underneath',()=>{
  const g=grid();
  const rows=liveSegments([way(-10,-50),way(-50,-150,{bridge:true}),way(-150,-190)],0,0,widths,
    x=>x> -150&&x< -50?0:30);
  g.decks=rows.filter(r=>r.bridge);
  liveRoadbed(g,rows);
  assert.equal(gridHeight(g,-100/M,-80/M),0);
  assert.equal(bridgeAt(g,-100/M,-80/M,0),null);
  assert.ok(Math.abs(bridgeAt(g,-100/M,-80/M)*M-30.045)<.001);
  assert.equal(routeMarkings(g.decks),null);
  const meshes=bridgeMeshes(g,{x:0,z:0},{asphalt:null});
  for(const m of meshes.root.children)assert.ok(m.geometry.attributes.position.array.every(Number.isFinite));
  meshes.dispose();
});

test('a bridge across three tiles follows its banks even with a reversed middle way',()=>{
  const ways=[way(30,0),way(0,-265,{bridge:true}),way(-600,-265,{bridge:true}),
    way(-600,-1200,{bridge:true}),way(-1200,-1300)];
  for(const east of [0,-TILE_SIZE*M,-2*TILE_SIZE*M]){
    for(const valley of [0,28]){
      const rows=liveSegments(ways,east,0,widths,x=>x>=0?40:x<=-1200?70:valley);
      const decks=rows.filter(r=>r.bridge);
      assert.ok(decks.length);
      for(const row of decks)for(const p of row.shoulder)
        assert.ok(Math.abs(p.h-(40-p.x*.025))<1e-6);
    }
  }
});

test('an overpass stays above the crossing without dipping between raised sections',()=>{
  const roads=[way(0,-30),way(-30,-410,{bridge:true}),way(-410,-470),
    ...[-130,-300].map(x=>way(0,0,{a:[x,-5],b:[x,-175],id:-x}))];
  const decks=liveSegments(roads,0,0,widths,()=>50).filter(r=>r.bridge);
  const g={...grid(),decks};
  for(const x of [-130,-200,-300])assert.ok(bridgeAt(g,x/M,-80/M)*M>56);
  for(let i=1;i<decks.length;i++)assert.ok(decks[i][8]-decks[i][7]<=decks[i-1][8]-decks[i-1][7]+1e-6);
});

test('piers reach a deep valley without moving the deck',()=>{
  const g=grid();
  g.decks=liveSegments([way(-10,-275,{bridge:true})],0,0,widths,x=>x>=-10||x<=-275?200:0);
  const mesh=bridgeMeshes(g,{x:0,z:0},{asphalt:null});
  const y=name=>{
    const p=mesh.root.getObjectByName(name).geometry.attributes.position;
    return Array.from({length:p.count},(_,i)=>p.getY(i));
  };
  assert.ok(y('OSM bridge pavement').every(h=>Math.abs(h-200.045)<.001));
  assert.ok(Math.min(...y('OSM bridge structure'))<=-1);
  mesh.dispose();
});

test('Golden Gate cross section aligns with sidewalks and prefers a cycleway start',()=>{
  const frame=earthFrame([37.81976,-122.478565]),survey=bridgeSurvey(frame);
  const [x,z]=survey.point(0,0,80);
  assert.ok(Math.hypot(x,z)<1);
  const g=grid();
  const lanes=liveSegments([way(-10,-100,{bridge:true}),way(-10,-100,{a:[-10,-90],b:[-100,-90],
    bridge:true,c:'path',subclass:'cycleway'})],0,0,widths,()=>50);
  assert.ok(Math.abs(nearestRoad(g,lanes,-50/M,-80/M).point[3]*M+90)<.01);
});

import {createHorizon} from '../public/dolomites-horizon.js?v=alpine-realism1';
import {TILE_SIZE} from '../public/adt.js';

test('distant terrain is cut away at loaded tiles and joins their edges, then returns on eviction',()=>{
  const size=TILE_SIZE*M,step=size/8,g=grid();
  g.values.fill(75);
  const h=createHorizon({x:-8*size,z:-8*size,cols:129,rows:129,step,range:12000,
    heights:new Int16Array(129**2).fill(40)},{x:0,z:0},{});
  function inspect(){
    let overlap=0,border=new Set();
    for(const {geometry} of h.root.children){
      const ids=geometry.index.array,p=geometry.attributes.position;
      assert.ok(p.array.every(Number.isFinite));
      for(let k=0;k<ids.length;k+=3){
        const id=ids[k],a=ids[k+1],b=ids[k+2];
        const x=(p.getX(id)+p.getX(a)+p.getX(b))/3,z=(p.getZ(id)+p.getZ(a)+p.getZ(b))/3;
        if(x<-.001&&x> -TILE_SIZE+.001&&z<-.001&&z> -TILE_SIZE+.001)overlap++;
        for(const v of [id,a,b])if(p.getX(v)===0&&p.getZ(v)<=0&&p.getZ(v)>=-TILE_SIZE-.001&&p.getY(v)===75)
          border.add(p.getZ(v));
      }
    }
    return [overlap,border.size];
  }
  assert.deepEqual(inspect(),[128,0]);
  h.setTile(g);h.update(0,0);
  assert.deepEqual(inspect(),[0,65]);
  h.setTile(g,false);h.update(0,0);
  assert.deepEqual(inspect(),[128,0]);
  h.dispose();
});

import {vegetation} from '../public/satellite.js';
import {grassCover,grassWindow} from '../public/ground-grass.js?v=alpine-realism1';
import {Cover} from '../public/earth-cover.js?v=alpine-realism1';
import {portalMask} from '../public/dolomites-map.js';

test('paved service roads, paths and tracks receive borders without centre stripes',()=>{
  for(const c of ['path','track','service','minor']){
    const rows=liveSegments([way(-10,-100,{c,paved:true})],0,0,{...widths,track:3},()=>50);
    assert.ok(rows.every(r=>r.paint==='edge'));
  }
});
test('a tunnel through a same-coordinate crossing has two independent riding heights',()=>{
  const g=grid();g.values.fill(100/M);
  const ways=[way(-10,-70),way(-70,-130,{tunnel:true}),way(-130,-190,{tunnel:true}),way(-190,-250),
    way(0,0,{a:[-130,-20],b:[-130,-80]}),way(0,0,{a:[-130,-80],b:[-130,-140]})];
  const rows=liveSegments(ways,0,0,widths,()=>100);
  g.decks=rows.filter(r=>r.tunnel);
  liveRoadbed(g,rows);
  const x=-130/M,z=-80/M;
  assert.ok(Math.abs(gridHeight(g,x,z)*M-100)<.01);
  assert.equal(bridgeAt(g,x,z,100/M),null);
  const lower=bridgeAt(g,x,z,93/M)*M;
  assert.ok(lower>92&&lower<94);
  assert.equal(routeMarkings(g.decks),null);
  assert.ok(portalMask(new Uint8Array(258*258*2),rows,258).some(Boolean));
  const mesh=bridgeMeshes(g,{x:0,z:0},{asphalt:null});
  assert.ok(mesh.root.children.every(m=>m.geometry.attributes.position.array.every(Number.isFinite)));
  mesh.dispose();
});
test('short steep spikes and ravines are corrected but sustained grades stay roads',()=>{
  for(const sign of [-1,1]){
    const rows=liveSegments([way(-10,-250)],0,0,widths,x=>100+sign*Math.max(0,18-Math.abs(x+130)*.65));
    if(sign>0)assert.ok(rows.some(r=>r.inferred&&r.tunnel));
    else assert.ok(rows.every(r=>!r.bridge),'a DEM depression alone must not invent a bridge');
    assert.ok(rows.every(r=>Math.abs(r[7]-r[8])<1.1));
  }
  assert.ok(liveSegments([way(-10,-250)],0,0,widths,x=>120+.28*x).every(r=>!r.inferred));
});
test('dark greens imply more canopy than lawns, water and sand stay clear',()=>{
  assert.ok(vegetation(44,84,38)[1]>vegetation(110,165,85)[1]);
  assert.equal(vegetation(32,85,120)[0],0);
  assert.equal(vegetation(207,180,120)[0],0);
  for(const c of ['asphalt','paving','rock','ocean','water','sand','snow'])assert.equal(grassCover(Cover[c],1),0);
  const g=grid();g.cover=new Uint8Array(256*256).fill(Cover.meadow);g.land=new Uint8Array(4096).fill(Cover.meadow);
  const group={children:[],add(m){this.children.push(m);}};
  const total=()=>group.children.reduce((sum,m)=>sum+m.count,0);
  const move=grassWindow(group,g,()=>50);
  move(-100,-100);const count=total();
  assert.ok(count>10500&&count<=26000);
  move(-900,-900);assert.equal(group.children.some(m=>m.visible),false);
  move(-100,-100);assert.equal(total(),count);
});

test('dry Mediterranean hills keep straw and clustered grass even with zero green signal',()=>{
  const g=grid();
  g.cover=new Uint8Array(256*256);g.land=new Uint8Array(4096);
  g.satellite={green:new Float32Array(4096)};
  const group={children:[],add(m){this.children.push(m);}};
  const total=()=>group.children.reduce((sum,m)=>sum+m.count,0);
  const move=grassWindow(group,g,()=>420,true);
  move(-200,-200);
  // The original near-field density is preserved while the outer LOD adds
  // distant grass. Measure the old radius rather than the expanded total.
  let nearby=0;
  for(const mesh of group.children)for(let i=0;i<mesh.count;i++){
    const a=mesh.instanceMatrix.array;
    if(Math.hypot(a[16*i+12]+200,a[16*i+14]+200)<63)nearby++;
  }
  assert.ok(nearby>5600&&nearby<8400);
  assert.ok(total()>nearby*2&&total()<=26000);
  assert.ok(grassCover(Cover.scrub,0,true)>.6);
  for(const kind of [Cover.urban,Cover.sand,Cover.ocean,Cover.asphalt,Cover.snow])assert.equal(grassCover(kind,1,true),0);
  g.blockGrass=()=>true;
  move(-210,-210);
  assert.equal(group.children.some(m=>m.visible),false);
});
