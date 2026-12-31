import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../public/vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {BIKE_WHEELBASE,BIKE_REAR_OFFSET,MAX_BIKE_LEAN,MAX_LEAN_RATE,MAX_LEAN_ACCEL,advanceBikeLean,advanceBalancedSteering,horizontalRideSpeed,bikeTurnRate,bikeLeanAngle,steeringAngle,rideStep} from '../public/riding.js';
import {Bicycle} from '../public/bicycle.js';
import {BikeCameraRig} from '../public/bike-camera.js';
const deg=x=>x*180/Math.PI;
const near=(a,b,tolerance=1e-8)=>assert.ok(Math.abs(a-b)<tolerance,`${a} != ${b}`);

test('lean is proportional to the centripetal acceleration at a given turn radius',()=>{
 const slow=20/3.6,fast=40/3.6,radius=20;
 near(deg(bikeLeanAngle(slow,slow/radius)),8.943119*.7,0.01);
 near(deg(bikeLeanAngle(fast,fast/radius)),32.184*.7,0.03);
 near(bikeLeanAngle(slow,-slow/radius),-bikeLeanAngle(slow,slow/radius));
 assert.equal(bikeLeanAngle(0,20),0);
 assert.equal(bikeLeanAngle(20,0),0);
 assert.equal(bikeLeanAngle(50,5),MAX_BIKE_LEAN);
 assert.equal(bikeLeanAngle(50,-5),-MAX_BIKE_LEAN);
 assert.equal(bikeLeanAngle(NaN,1),0);
});
test('lean uses the existing movement curvature and the correct reverse direction',()=>{
 for(const speed of [-4,0,2,7,17])for(const steer of [-1,-.3,0,.2,1]){
  const dt=1/60,yaw=.4,step=rideStep(yaw,1,steer,dt,speed);
  near(step.turnRate,bikeTurnRate(steer,speed));
  near(step.heading-yaw,step.turnRate*dt);
  const rearDx=step.dx+BIKE_REAR_OFFSET*(Math.sin(step.heading)-Math.sin(yaw));
  const rearDz=step.dz+BIKE_REAR_OFFSET*(Math.cos(step.heading)-Math.cos(yaw));
  const half=step.turnRate*dt/2;
  near(Math.hypot(rearDx,rearDz),Math.abs(speed*dt)*(half===0?1:Math.sin(half)/half));
  near(rearDx*Math.cos(yaw+half)-rearDz*Math.sin(yaw+half),0);
  const expected=speed/BIKE_WHEELBASE*Math.tan(steeringAngle(steer,speed));
  near(step.turnRate,expected);
  if(speed!==0&&steer!==0)assert.equal(Math.sign(bikeLeanAngle(speed,step.turnRate)),Math.sign(steer));
 }
 near(horizontalRideSpeed(10,30),10*Math.sqrt(3)/2);
 near(horizontalRideSpeed(-10,-30),-10*Math.sqrt(3)/2);
});
function mockBike(){
 const scene=new T.Scene(),bike=new Bicycle(scene,null);
 bike.frontWheel=new T.Group();
 return bike;
}
const position=new T.Vector3(),update=(bike,dt,speed,steer,turnRate,visible=true,enabled=true)=>
 bike.update(position,0,0,steer,speed,dt,visible,0,false,false,null,false,turnRate,enabled);
test('bike and rider roll as one around the root, with frame-independent easing',()=>{
 const a=mockBike(),b=mockBike();
 const target=bikeLeanAngle(10,.4);
 for(let i=0;i<60;i++)update(a,1/60,10,.5,.4);
 for(let i=0;i<30;i++)update(b,1/30,10,.5,.4);
 near(a.root.rotation.z,b.root.rotation.z);
 assert.ok(a.lean>target*.85&&a.lean<target);
 assert.ok(a.lean>0);
 assert.ok(new T.Vector3(0,1,0).applyQuaternion(a.root.quaternion).x<0);
 // Coast straight, stop at a barrier and leave grounded cornering in a jump.
 for(let i=0;i<120;i++)update(a,1/60,10,.5,0);
 assert.ok(Math.abs(a.lean)<.001);
 update(a,1,10,1,1);
 update(a,1,0,1,1);update(a,1,0,1,1);
 assert.ok(Math.abs(a.lean)<.001);
 update(a,.1,10,1,1,false);
 assert.equal(a.lean,0);
 a.dispose();b.dispose();
});
test('remote replicas can derive the same lean from turn speed and steering',()=>{
 const a=mockBike(),b=mockBike();
 for(let i=0;i<60;i++){
  update(a,1/60,10,.5,bikeTurnRate(.5,10));
  update(b,1/60,10,.5,null);
 }
 near(a.lean,b.lean);
 a.dispose();b.dispose();
});
test('chase horizon remains stable while first-person eye follows the leaning bicycle',()=>{
 const rig=new BikeCameraRig(),ground=new T.Vector3(),camera=new T.PerspectiveCamera(),target=new T.Vector3();
 rig.update(0,0,MAX_BIKE_LEAN,1);
 rig.firstPerson(camera,ground,{eyeHeight:1.35,back:0,pitch:0,lookYaw:0});
 assert.ok(camera.position.x<-.6);
 near(deg(new T.Euler().setFromQuaternion(camera.quaternion,'YXZ').z),12);
 rig.chase(camera,target,ground,{targetHeight:1.3,height:1.8,distance:2.2,lookYaw:0});
 near(deg(Math.atan2(-camera.up.x,camera.up.y)),5);
 rig.reset();
 near(rig.rotation.angleTo(new T.Quaternion()),0);
 near(rig.viewRotation.angleTo(new T.Quaternion()),0);
 near(rig.chaseRotation.angleTo(new T.Quaternion()),0);
});

test('lean accelerates and decelerates at bounded rates and manual mode stays upright',()=>{
 const state={lean:0},dt=1/120;let maxRate=0;
 for(let i=0;i<360;i++){
   const last=state.leanVelocity??0;advanceBikeLean(state,MAX_BIKE_LEAN,dt);
   assert.ok(Math.abs(state.leanVelocity-last)<=MAX_LEAN_ACCEL*dt+1e-8);
   assert.ok(Math.abs(state.leanVelocity)<=MAX_LEAN_RATE+1e-8);
   maxRate=Math.max(maxRate,state.leanVelocity);if(i===0)assert.ok(state.lean<.001);
 }
 assert.ok(maxRate>.25);assert.ok(Math.abs(state.leanVelocity)<.001);near(state.lean,MAX_BIKE_LEAN,.001);
 const b=mockBike();for(let i=0;i<60;i++)update(b,1/60,10,.75,.7,true,false);near(b.lean,0);
 for(let i=0;i<60;i++)update(b,1/60,10,.75,.7);assert.ok(b.lean>.1);
 const before=b.lean;update(b,1/60,10,.75,.7,true,false);assert.ok(b.lean>before-.02);
 for(let i=0;i<180;i++)update(b,1/60,10,.75,.7,true,false);near(b.lean,0,.001);b.dispose();
});


test('coordinated roll and curvature start together, obey the grip limit, and release smoothly',()=>{
 const speed=12,dt=1/60,state={},bike=mockBike();let heading=0,lastRoll=0;
 for(let i=0;i<120;i++){
  const target=i<50?1:i<80?-.75:0;
  const result=advanceBalancedSteering(state,target,speed,dt,.66),step=rideStep(heading,1,result.steering,dt,speed);
  heading=step.heading;
  near(result.lean,bikeLeanAngle(speed,step.turnRate));
  near(result.lean,state.lean,.0001);
  assert.ok(Math.abs(speed*step.turnRate)<=9.80665*.66+1e-8);
  assert.ok(Math.abs(result.lean-lastRoll)<=MAX_LEAN_RATE*dt+1e-8);lastRoll=result.lean;
  bike.update(position,heading,0,result.steering,speed,dt,true,0,false,false,null,false,step.turnRate,true,result.lean);
  near(bike.lean,result.lean,.0001);
  if(i===0)assert.ok(step.turnRate>0&&bike.lean>0);
 }
 assert.ok(Math.abs(lastRoll)<.02);
 const road={},sand={};let a,b;
 for(let i=0;i<120;i++){a=advanceBalancedSteering(road,1,16,dt,.66);b=advanceBalancedSteering(sand,1,16,dt,.20);}
 assert.ok(b.steering<a.steering*.5);
 const slow=advanceBalancedSteering({},1,1,dt,.66);assert.ok(slow.steering>0);
 bike.dispose();
});
