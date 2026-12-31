import test from 'node:test';
import assert from 'node:assert/strict';
import {yieldToBike} from '../public/npc-yield.js';
import {worldUnits,METRES_PER_WORLD_UNIT as M} from '../public/units.js';
const base=()=>({x:0,y:20,z:-worldUnits(7),heading:0});
const options=()=>({rider:{x:0,z:0,heading:0,speed:5,groundY:20},origin:{x:0,z:0},floor:()=>20,water:()=>null,blocked:()=>false});
test('an approaching bike makes an NPC walk aside without changing its home or patrol position',()=>{
 const p=base(),original={...p},state={},o=options();let next;
 for(let i=0;i<60;i++)next=yieldToBike(state,p,.05,o);
 assert.ok(next.x*M>2.5);assert.deepEqual(p,original);assert.equal(next.z,p.z);
});
test('parked bikes, distant bikes, parallel NPCs and different floors do not trigger sidesteps',()=>{
 for(const change of [{speed:0},{x:worldUnits(8)},{z:worldUnits(40)},{groundY:-20}]){
  const o=options();Object.assign(o.rider,change);const next=yieldToBike({},base(),.1,o);assert.equal(next.x,0);
 }
});
test('NPC offsets ease back after the rider passes instead of teleporting to patrol',()=>{
 const p=base(),state={},o=options();for(let i=0;i<40;i++)yieldToBike(state,p,.1,o);
 const aside=state.x;o.rider.z=-worldUnits(20);yieldToBike(state,p,.1,o);assert.ok(state.x>=aside-worldUnits(.16)-1e-8);
 for(let i=0;i<80;i++)yieldToBike(state,p,.1,o);assert.equal(state.x,0);assert.equal(state.z,0);
});
test('walls and water prevent unsafe sidesteps; a clear opposite side is preferred',()=>{
 for(const obstacle of [{blocked:()=>true},{water:()=>({height:22})},{floor:()=>null},{floor:x=>Math.abs(x)>worldUnits(.1)?10:20}]){
  const state={},o={...options(),...obstacle};for(let i=0;i<20;i++)yieldToBike(state,base(),.1,o);assert.equal(state.x,0);
 }
 const state={},o={...options(),blocked:x=>x>worldUnits(.2)};for(let i=0;i<40;i++)yieldToBike(state,base(),.1,o);assert.ok(state.x<0);
});
test('yield sampling accounts for the floating scene origin and reverse riding',()=>{
 const state={},p={x:1000,y:20,z:2000+worldUnits(7),heading:0},o=options();o.origin={x:1000,z:2000};o.rider.speed=-5;
 let sampled=false;o.floor=(x,z)=>{assert.ok(Math.abs(x)<10&&Math.abs(z)<20);sampled=true;return 20;};
 const next=yieldToBike(state,p,.1,o);assert.equal(sampled,true);assert.ok(next.x!==p.x);
});

test('the live NPC update applies the sidestep to the rendered actor and resumes idle afterwards',async()=>{
 const {AmbientNPCs}=await import('../public/ambient-npcs.js');
 const {Object3D}=await import('../public/vendor/three.module.js');
 const action=()=>({timeScale:1,reset(){return this;},fadeIn(){return this;},play(){return this;},fadeOut(){return this;}});
 const motion={position:base(),heading:0,state:'idle',last:0,radius:0,speed:.7};
 const npc={anchor:{row:[1]},motion,root:new Object3D(),materials:[],walk:action(),idle:action(),nativeWalkSpeed:1,mixer:{update(){}}};
 const live=Object.create(AmbientNPCs.prototype);Object.assign(live,{mapId:530,catalog:{},nextRefresh:Infinity,refreshTravel(){},live:new Map([['1',npc]]),poseClock:{shouldRun:()=>true},origin:{x:0,z:0},samples:{floor:()=>20,water:()=>null,blocked:()=>false}});
 const rider={x:0,y:21.5,z:0};for(let now=100;now<=2000;now+=100)live.update(now,true,rider,null,0,true,{heading:0,speed:5,groundY:20});
 assert.ok(npc.root.position.x*M>2.5);assert.equal(motion.position.x,0);
 rider.z=-worldUnits(20);for(let now=2100;now<=9000;now+=100)live.update(now,true,rider,null,0,true,{heading:0,speed:5,groundY:20});
 assert.equal(npc.root.position.x,0);assert.equal(npc.renderState,'idle');
});
