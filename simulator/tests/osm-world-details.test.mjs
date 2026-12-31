import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../public/vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {readDetail,roadAttributes,vegetationKind,roadTagFor} from '../public/osm-detail.js';
import {mergeBuildings,localFeatures} from '../public/osm-world.js';
import {detailedBuildings} from '../public/osm-buildings.js';
import {infrastructure} from '../public/osm-infrastructure.js';
import {Cover as C,mapCover} from '../public/earth-cover.js?v=alpine-realism1';
import {inlandLiquids,waterwayZones} from '../public/osm-water.js';
import {liquidAt,liquidMotion,buildLiquidBuffers} from '../public/liquids.js';
import {TILE_SIZE} from '../public/adt.js';
import {METRES_PER_WORLD_UNIT as M} from '../public/units.js';
const frame={project:([lat,lon])=>[lon,lat]};
const geometry=p=>p.map(([lon,lat])=>({lon,lat}));
const rect=(x,z,X,Z)=>[[x,z],[X,z],[X,Z],[x,Z],[x,z]];
const zone=(code,x,z,X,Z,extra={})=>({code,bounds:[x,z,X,Z],rings:[rect(x,z,X,Z)],...extra});
const span=TILE_SIZE*M;
const grid=(e,n)=>({east:e/M,north:n/M,values:new Float32Array(4225).fill(10/M)});
test('original road tags, footprint courtyard, and mapped palms coexist',()=>{
  const detail=readDetail([
    {type:'way',id:10,tags:{highway:'secondary',lanes:'2',width:'6.5',surface:'asphalt',sidewalk:'both',lit:'yes',maxspeed:'40'},geometry:geometry([[20,80],[150,80]])},
    {type:'relation',id:20,tags:{building:'hotel','building:levels':'3','roof:shape':'hipped'},members:[{role:'outer',geometry:geometry(rect(30,30,70,70))},{role:'inner',geometry:geometry(rect(40,40,50,50))}]},
    {type:'node',id:33,lon:90,lat:50,tags:{natural:'tree',species:'Phoenix canariensis',height:'9'}},
    {type:'node',id:34,lon:100,lat:60,tags:{man_made:'lighthouse'}}
  ],frame);
  const w={a:[100,80],b:[30,80],id:100,c:'secondary'};
  assert.equal(roadAttributes(roadTagFor(detail,w)).width,6.5);
  assert.equal(roadAttributes({bicycle:'no'}).legal,false);
  assert.equal(vegetationKind({species:'Olea europaea'}),3);
  const houses=mergeBuildings([],detail,span,span,span);
  assert.equal(houses.length,1);assert.equal(houses[0].holes.length,1);assert.equal(houses[0].h,9);
  const local=localFeatures(detail,[],span,span,span,[w]);
  assert.equal(local.palms.length,1);assert.equal(local.palms[0].h,9);
  assert.ok(local.objects.some(f=>f.kind==='lighthouse'));
  const root=new T.Group();
  detailedBuildings(root,houses,()=>0,[],false);
  infrastructure(root,local.objects,()=>0,grid(span,span));
  let vertices=0;
  root.traverse(o=>{const p=o.geometry?.attributes.position;if(p){vertices+=p.count;assert.ok(p.array.every(Number.isFinite));}});
  assert.ok(vertices>100);
});
test('freshwater bed is lowered by 2.4m and shares tile-edge elevations',()=>{
  const a=grid(span,span),b=grid(0,span),zones=[zone(C.water,-span,0,span,span)];
  for(const [g,e] of [[a,span],[b,0]]){mapCover(g,zones,e,span,span,M);g.liquids=inlandLiquids(g,zones,()=>10);}
  assert.ok(Math.abs(a.values[32*65+32]*M-7.76)<.01);
  for(let j=1;j<64;j++)assert.equal(a.values[j*65+64],b.values[j*65]);
  assert.ok(a.liquids.length>0&&a.liquids.every(l=>liquidMotion(l).kind==='lake'));
  const groups=buildLiquidBuffers(a.liquids,{x:0,z:0},()=>a.values[32*65+32]);
  assert.ok(groups.length>0&&groups[0].thickness.some(d=>d*M>2));
});
test('river current remains active on flat DEM; ocean uses its separate profile',()=>{
  const a=grid(span,span),o=grid(span,span);
  const zones=waterwayZones([{kind:'water_river',p:[[20,80],[450,80]],t:{width:'20'}}]);
  mapCover(a,zones,span,span,span,M);
  const layers=inlandLiquids(a,zones,()=>10);
  assert.ok(layers.length>0);
  assert.ok(layers.some(l=>liquidMotion(l).kind==='river'&&liquidMotion(l).flows.some(x=>Math.abs(x)>.1)));
  mapCover(o,[zone(C.ocean,0,0,span,span)],span,span,span,M);
  assert.deepEqual(inlandLiquids(o,[],()=>10),[]);
  assert.ok(o.values[32*65+32]*M<=-2);
});

import {gridHeight,applyRoadbed} from '../public/dolomites-grid.js';
test('sloping water follows the channel longitudinally, not the hillside crossfall',()=>{
  const a=grid(span,span);
  const dem=(x,z)=>50-.10*x+.55*Math.abs(z-80);
  const step=span/64;
  for(let j=0;j<=64;j++)for(let i=0;i<=64;i++)a.values[j*65+i]=dem(span-i*step,span-j*step)/M;
  const zones=waterwayZones([{kind:'water_river',p:[[20,80],[450,80]],t:{width:'14'}}]);
  mapCover(a,zones,span,span,span,M);
  const layers=inlandLiquids(a,zones,dem);
  assert.ok(layers.length&&layers.every(l=>l.cellSize===TILE_SIZE/256));
  const get=(x,z)=>liquidAt(layers,x/M,z/M)?.height*M;
  assert.ok(Math.abs(get(200,76)-get(200,84))<.08);
  assert.ok(get(150,80)>get(400,80)+24);
  assert.equal(liquidAt(layers,200/M,95/M),null);
  for(const z of [77,80,83])assert.ok(gridHeight(a,200/M,z/M)*M<get(200,z));
  const groups=buildLiquidBuffers(layers,{x:0,z:0},(x,z)=>gridHeight(a,x,z));
  assert.ok(groups[0].grades.some(q=>q>.09&&q<.11));
  // Road refinement keeps the previous waterbed geometry intact.
  const before=gridHeight(a,200/M,80/M);
  applyRoadbed(a,[257*10+10,100/M]);
  assert.equal(gridHeight(a,200/M,80/M),before);
});

import {gridGeometry} from '../public/dolomites-grid.js';
import {liquidGroundHeight,LiquidRenderer} from '../public/water.js';
test('OSM lake at the tile corner renders against the actual grid and does not refine the whole lake floor',()=>{
  const a=grid(span,span),zones=[zone(C.water,-span,-span,span*2,span*2)];
  mapCover(a,zones,span,span,span,M);
  const layers=inlandLiquids(a,zones,()=>10);
  const data=gridGeometry(a);data.liquids=layers;
  assert.ok(data.indices.length<=64*64*6*1.1,'fully submerged lake floor should retain coarse triangles');
  assert.ok(Math.abs(liquidGroundHeight(data,span/M-2,span/M-2)*M-7.76)<.01);
  const scene=new T.Scene();scene.fog=new T.Fog(0xffffff,500,16000);
  const render=new LiquidRenderer(scene,{x:0,z:0});
  const meshes=render.createTile(data);
  assert.ok(meshes.length>0&&meshes[0].geometry.attributes.liquidThickness.array.some(d=>d*M>2));
  render.releaseTile(meshes);render.dispose();
});

import {liveRoadbed} from '../public/live-roads.js';
import {findWaterfalls} from '../public/waterfalls.js';
import {gpsCoordinateLabel} from '../public/geometry-report.js';
test('stream avoids the solved road bench without altering road elevation, but flows under bridges',()=>{
  const dem=(x,z)=>110-.14*x+.04*z;
  const zones=waterwayZones([{kind:'water_stream',p:[[0,80],[span,80]],t:{width:'4'}}]);
  const road=(bridge=false)=>Object.assign([(span-240)/M,(span-0)/M,(span-240)/M,(span-160)/M,8/M,0,0,95,95,123],{roadClass:'secondary',bridge,attrs:{sidewalk:'both'}});
  for(const bridge of [false,true]){
    const g=grid(span,span),r=road(bridge),step=span/64;
    for(let j=0;j<=64;j++)for(let i=0;i<=64;i++)g.values[j*65+i]=dem(span-i*step,span-j*step)/M;
    mapCover(g,zones,span,span,span,M);
    liveRoadbed(g,[r]);
    const positions=[...Array.from({length:17},(_,i)=>[236+i*.5,80]),...Array.from({length:15},(_,i)=>[240,74+i])];
    const before=positions.map(([x,z])=>gridHeight(g,x/M,z/M));
    const layers=inlandLiquids(g,zones,dem,[r]);
    const at=(x,z)=>liquidAt(layers,x/M,z/M);
    assert.ok(at(210,80)&&at(270,80),'water exists on each bank of crossing');
    if(bridge)assert.ok(at(240,80),'bridge must allow water beneath it');
    else{
      assert.equal(at(240,80),null);
      for(let i=0;i<positions.length;i++)assert.equal(gridHeight(g,positions[i][0]/M,positions[i][1]/M),before[i],'road elevation changed');
    }
  }
});
test('reversed steep stream cannot hang over the refined terrain',()=>{
  const g=grid(span,span),step=span/64,dem=(x,z)=>30+.35*x+2*Math.sin(x/12)+.13*Math.abs(z-80);
  const zones=waterwayZones([{kind:'water_stream',p:[[0,80],[span,80]],t:{width:'4'}}]);
  for(let j=0;j<=64;j++)for(let i=0;i<=64;i++)g.values[j*65+i]=dem(span-i*step,span-j*step)/M;
  mapCover(g,zones,span,span,span,M);
  const layers=inlandLiquids(g,zones,dem);
  let samples=0;
  for(const l of layers)for(let j=0;j<8;j++)for(let i=0;i<8;i++)if(l.mask[j]&(1<<i)){
    for(const [a,b] of [[i,j],[i+1,j],[i,j+1],[i+1,j+1]]){
      const x=l.east-a*l.cellSize,z=l.north-b*l.cellSize,k=b*9+a;
      assert.ok((l.heights[k]-gridHeight(g,x,z))*M<=1.1,'stream floats above its bed');
      samples++;
    }
  }
  assert.ok(samples>200);
  assert.ok(layers.some(l=>l.flowDirections.some((v,i)=>i%2===0&&v<-.5)),'flow corrects reversed direction on uphill DEM');
  assert.deepEqual(findWaterfalls(layers),[],'native waterfall detector must skip live streams');
});
test('GPS HUD uses latitude and longitude to six decimals and falls back without a geographic frame',()=>{
  const position={x:123,y:4,z:567};
  assert.equal(gpsCoordinateLabel(position, (x,z)=>[55.12345678,12.98765432]),'55.123457, 12.987654');
  assert.match(gpsCoordinateLabel(position,null),/^X 123/);
});

test('narrow vector river has diagonal bank geometry, precise wet queries and no duplicated overlap',()=>{
  const a=grid(span,span);
  const pts=[[20,20],[210,210],[450,340]];
  const zones=waterwayZones(pts.slice(1).map((b,i)=>({kind:'water_stream',p:[pts[i],b],t:{width:'1.2'}})));
  mapCover(a,zones,span,span,span,M);
  const layers=inlandLiquids(a,zones,()=>10);
  assert.ok(layers.some(l=>l.clipCells?.some(p=>p?.length>0)),'vector shoreline must reach the renderer');
  for(const [x,z] of [[60,60],[100,100],[210,210],[330,275]]){
    assert.ok(liquidAt(layers,x/M,z/M),'narrow stream must remain continuous at '+x);
  }
  assert.equal(liquidAt(layers,100/M,101.2/M),null,'must not report the entire grid cell as water');
  const [g]=buildLiquidBuffers(layers,{x:0,z:0},(x,z)=>gridHeight(a,x,z));
  let area=0,diagonalEdges=0;
  for(let i=0;i<g.indices.length;i+=3){
    const [a,b,c]=Array.from(g.indices.subarray(i,i+3),v=>[g.positions[3*v]*M,g.positions[3*v+2]*M]);
    const d=(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
    assert.ok(d<=1e-5,'water faces upward');area+=Math.abs(d)/2;
    if(Math.abs(a[0]-b[0])>.02&&Math.abs(a[1]-b[1])>.02)diagonalEdges++;
  }
  const expected=1.2*(Math.hypot(190,190)+Math.hypot(240,130));
  assert.ok(Math.abs(area-expected)<3,'water surface approximates the true width without overlapped segments');
  assert.ok(diagonalEdges>50);
});
test('river polygon hole stays dry and vector water remains continuous across tile borders',()=>{
  const a=grid(span,span),b=grid(0,span);
  const zones=[zone(C.water,-40,70,80,110,{waterType:'river',rings:[rect(-40,70,80,110),rect(10,82,20,98)]})];
  for(const [g,e] of [[a,span],[b,0]]){mapCover(g,zones,e,span,span,M);g.liquids=inlandLiquids(g,zones,()=>10);}
  assert.equal(liquidAt(a.liquids,15/M,90/M),null);
  const left=liquidAt(b.liquids,-.001/M,80/M),right=liquidAt(a.liquids,.001/M,80/M);
  assert.ok(left&&right);
  assert.ok(Math.abs(left.height-right.height)<.001);
});

test('lake boundaries have true diagonal banks and islands, with seamless adjacent tiles',()=>{
 const a=grid(span,span),b=grid(0,span),p=[[-60,120],[100,20],[220,180],[60,310],[-60,240],[-60,120]],hole=rect(20,120,60,160);
 const zones=[{code:C.water,bounds:[-60,20,220,310],rings:[p,hole]}];
 for(const [g,e] of [[a,span],[b,0]]){mapCover(g,zones,e,span,span,M);g.liquids=inlandLiquids(g,zones,()=>10);}
 assert.ok(a.liquids.some(l=>l.clipCells?.some(p=>p?.length)));
 assert.equal(liquidAt(a.liquids,40/M,140/M),null);
 assert.ok(liquidAt(a.liquids,80/M,140/M));
 assert.equal(liquidAt(a.liquids,100/M,19.5/M),null);
 assert.ok(liquidAt(a.liquids,100/M,20.5/M));
 const left=liquidAt(b.liquids,-.001/M,200/M),right=liquidAt(a.liquids,.001/M,200/M);
 assert.ok(left&&right&&Math.abs(left.height-right.height)<.001);
 const [group]=buildLiquidBuffers(a.liquids,{x:0,z:0},(x,z)=>gridHeight(a,x,z));
 assert.ok(group.indices.length>0&&group.positions.every(Number.isFinite));
});
