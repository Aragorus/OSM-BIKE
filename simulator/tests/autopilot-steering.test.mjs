import test from 'node:test';
import assert from 'node:assert/strict';
import {AutoPilot,pilotControls} from '../public/auto-pilot.js';
import {routeRoad,laneTarget} from '../public/auto-pilot-road.js';
import {rideStep,steeringAngle,BIKE_WHEELBASE,BIKE_REAR_OFFSET,bikeLeanAngle} from '../public/riding.js';
import {advanceRideSteering} from '../public/ride-steering-control.js';
import {METRES_PER_WORLD_UNIT as M} from '../public/units.js';
const route=points=>({points:points.map(([x,z],i)=>[i,x/M,0,z/M,0]),startIndex:0});
const near=(a,b,e=.0001)=>assert.ok(Math.abs(a-b)<e,`${a} != ${b}`);
const roadRow=(x,z,u,v,width,extra={})=>Object.assign([-x/M,-z/M,-u/M,-v/M,width/M,0,0,0,0,1],{roadClass:'residential',attrs:{lanes:2},...extra});
const tilesFor=(rows)=>new Map([['32/32',{data:{grid:{east:0,north:0}},segments:rows}]]);
test('rear tire rolls along the frame while front tire leads the turn',()=>{
 const heading=.7,speed=5,dt=1e-5,steer=.7,step=rideStep(heading,1,steer,dt,speed);
 // Rear wheel displacement has no velocity across its own orientation.
 const r={x:step.dx+BIKE_REAR_OFFSET*(Math.sin(step.heading)-Math.sin(heading)),z:step.dz+BIKE_REAR_OFFSET*(Math.cos(step.heading)-Math.cos(heading))};
 const f={x:step.dx-BIKE_REAR_OFFSET*(Math.sin(step.heading)-Math.sin(heading)),z:step.dz-BIKE_REAR_OFFSET*(Math.cos(step.heading)-Math.cos(heading))};
 near(Math.atan2(-r.x,-r.z),heading+step.turnRate*dt/2);
 near(Math.atan2(-f.x,-f.z),heading+step.turnRate*dt/2+steeringAngle(steer,speed));
 assert.ok(bikeLeanAngle(speed,step.turnRate)>0);
 const stationary=rideStep(heading,1,1,.1,0);assert.deepEqual([stationary.heading,stationary.dx,stationary.dz],[heading,0,0]);
});
test('brake inputs do not disable guided steering or command reverse',()=>{
 assert.deepEqual(pilotControls(true,false,true),{braking:true,reverse:false});
 assert.deepEqual(pilotControls(true,true,false),{braking:true,reverse:false});
 assert.deepEqual(pilotControls(false,false,true),{braking:false,reverse:true});
 const p=new AutoPilot();p.start(route([[0,0],[0,-30],[30,-30]]));p.tick({x:0,z:-5},0,6);assert.ok(p.enabled);assert.equal(p.tourSpeed(),6);
});
test('waypoint rounding is tangent-continuous and tightly bounded',()=>{
 const p=new AutoPilot();p.start(route([[0,0],[0,-20],[20,-20]]));
 const at=p.pointAt(20);assert.ok(at.x>0&&at.z>-20&&Math.hypot(at.x,at.z+20)<1);
 function slope(s){const a=p.pointAt(s-.001),b=p.pointAt(s+.001);return Math.atan2(b.x-a.x,-(b.z-a.z));}
 near(slope(17.6-.002),slope(17.6+.002),.002);
 near(slope(22.4-.002),slope(22.4+.002),.002);
 let previous=-Infinity;for(let s=17.6;s<=22.4;s+=.02){const a=slope(s);assert.ok(a>=previous-1e-5);previous=a;}
});
test('road planner selects the right lane on both travel directions and stays within it on turns',()=>{
 // A tile in negative world coordinates. East-facing traffic goes south of its road centre.
 const rows=[roadRow(-30,-30,-90,-30,6.4)],tiles=tilesFor(rows),p={x:-60,z:-30};
 let r=routeRoad(tiles,p,{x:1,z:0},0);assert.ok(r);near(r.offset,1.6);near(laneTarget(p,r,0,0,0).z,-28.4);
 const apex=laneTarget(p,r,.2,0,0),outside=laneTarget(p,r,0,0,.2);assert.ok(apex.z>-28.4&&outside.z<-28.4);assert.ok(apex.z< -27.45&&outside.z>-30);
 r=routeRoad(tiles,p,{x:-1,z:0},0);near(laneTarget(p,r,0,0,0).z,-31.6);
 const path=routeRoad(tilesFor([roadRow(-30,-30,-90,-30,2,{roadClass:'path',attrs:{}})]),p,{x:1,z:0},0);assert.equal(path.offset,0);near(path.margin,.57);near(laneTarget(p,path,0,0,0).z,p.z);near(laneTarget(p,path,.2,0,0).z,p.z+.57);near(laneTarget(p,path,-.2,0,0).z,p.z-.57);
 const elevated=roadRow(-30,-30,-90,-30,6.4,{bridge:true});elevated[7]=elevated[8]=15;assert.equal(routeRoad(tilesFor([elevated]),p,{x:1,z:0},0),null);
 const one=routeRoad(tilesFor([roadRow(-30,-30,-90,-30,3.2,{attrs:{lanes:1,oneway:'yes'}})]),p,{x:-1,z:0},0);assert.equal(one.offset,0);
});
test('autopilot converges to the right lane of a straight road without manipulating speed',()=>{
 const p=new AutoPilot();p.start(route([[-100,-30],[-60,-30],[-10,-30]]));
 const tiles=tilesFor([roadRow(-100,-30,-10,-30,6.4)]),lookup=(a,d)=>routeRoad(tiles,a,d,0);
 let pos={x:-94,z:-30},heading=-Math.PI/2,steer=0;const balance={};
 for(let i=0;i<300;i++){
  const speed=4,dt=1/60;p.tick(pos,heading,speed,lookup);steer=advanceRideSteering(balance,steer,p.steering,speed,dt,{guided:true}).steering;
  const s=rideStep(heading,1,steer,dt,speed);pos.x+=s.dx;pos.z+=s.dz;heading=s.heading;
 }
 assert.ok(p.enabled);near(pos.z,-28.4,.15);
});

 test('lane line stays inside the generated carriageway through a right-angle intersection',()=>{
 const points=[[-90,-100],[-45,-100],[-45,-145]],p=new AutoPilot();p.start(route(points));
 const tiles=tilesFor([roadRow(-90,-100,-45,-100,6.4),roadRow(-45,-100,-45,-145,6.4)]),lookup=(a,d)=>routeRoad(tiles,a,d,0);
 let pos={x:-90,z:-98.4},heading=-Math.PI/2,steer=0,worst=0;const balance={};
 for(let i=0;i<2000&&p.enabled;i++){
   const dt=1/60,speed=4;p.tick(pos,heading,speed,lookup);steer=advanceRideSteering(balance,steer,p.steering,speed,dt,{guided:true}).steering;
   const step=rideStep(heading,1,steer,dt,speed);pos.x+=step.dx;pos.z+=step.dz;heading=step.heading;
   worst=Math.max(worst,p.nearest(pos)?.gap??0);
 }
 assert.equal(p.status,'Route complete');assert.ok(worst<2.8,`Deviation ${worst}m`);
});


test('manual control restores original responsiveness at any speed or surface and discards guided state',()=>{
 for(const speed of [0,1.2,4,8,12,20])for(const grip of [.18,.66]){
  const state={};let steer=0;const dt=1/60;
  for(let i=0;i<30;i++)steer=advanceRideSteering(state,steer,1,speed,dt,{guided:true,grip}).steering;
  let expected=steer;
  for(let i=0;i<60;i++){
   const command=i<30?-1:1;
   expected+=(command-expected)*(1-Math.exp(-12*dt));
   const result=advanceRideSteering(state,steer,command,speed,dt,{grip});
   near(result.steering,expected,1e-12);assert.equal(result.lean,null);assert.equal(result.balanceWeight,0);steer=result.steering;
  }
  assert.deepEqual(state,{});assert.ok(steer>.99);
 }
});
test('guided steering uses balance at normal speed and direct tracking at speed extremes',()=>{
 for(const [speed,weight] of [[1.2,0],[6,1],[16,0]]){
  const state={};let steering=0,result;
  for(let i=0;i<180;i++){result=advanceRideSteering(state,steering,.12,speed,1/60,{guided:true});steering=result.steering;}
  near(result.balanceWeight,weight,.01);near(result.lean,bikeLeanAngle(speed,speed/BIKE_WHEELBASE*Math.tan(steeringAngle(steering,speed))));
 }
 // Large demand overrides the lean/grip limit instead of missing a bend.
 const state={};let steer=0;
 for(let i=0;i<90;i++)steer=advanceRideSteering(state,steer,1,8,1/60,{guided:true,grip:.18}).steering;
 assert.ok(steer>.98);
});
test('guided right-angle turns complete at walking, riding, and higher speed without braking',()=>{
 const points=[[-90,-100],[-45,-100],[-45,-145]];
 const tiles=tilesFor([roadRow(-90,-100,-45,-100,6.4),roadRow(-45,-100,-45,-145,6.4)]),lookup=(a,d)=>routeRoad(tiles,a,d,0);
 for(const [speed,limit] of [[1.2,2.8],[2,2.8],[4,2.8],[6,2.8],[8,2.8],[10,3],[12,3.5],[16,4.5]]){
  const p=new AutoPilot();p.start(route(points));let pos={x:-90,z:-98.4},heading=-Math.PI/2,steer=0,worst=0;const state={};
  for(let i=0;i<12000&&p.enabled;i++){
   const dt=1/60;p.tick(pos,heading,speed,lookup);steer=advanceRideSteering(state,steer,p.steering,speed,dt,{guided:true}).steering;
   const step=rideStep(heading,1,steer,dt,speed);pos.x+=step.dx;pos.z+=step.dz;heading=step.heading;
   worst=Math.max(worst,p.nearest(pos)?.gap??0);
  }
  assert.equal(p.status,'Route complete',`speed ${speed}`);assert.ok(worst<limit,`${speed} m/s deviation ${worst} m`);
 }
});
