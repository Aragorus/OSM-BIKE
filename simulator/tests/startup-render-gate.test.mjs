import test from 'node:test';
import assert from 'node:assert/strict';
import {holdWorldRendering,rideLoadingState,vegetationLoadingState} from '../public/loading-state.js';

test('startup keeps the 3D world paused through loading, pre-bake and async join',()=>{
  assert.equal(holdWorldRendering({}),false,'menu can render');
  assert.equal(holdWorldRendering({autoJoinPending:true}),true,'map loading');
  assert.equal(holdWorldRendering({autoJoinPending:true,hasStart:true}),true,'vegetation baking');
  assert.equal(holdWorldRendering({hasStart:true}),true,'between completion and queued join');
  assert.equal(holdWorldRendering({hasStart:true,joiningRide:true}),true,'connecting riders');
  assert.equal(holdWorldRendering({joined:true,hasStart:true,joiningRide:true}),false,'joined ride draws');
  assert.equal(holdWorldRendering({joined:true,hasStart:true}),false,'normal gameplay draws');
  assert.equal(holdWorldRendering({}),false,'cancel returns to menu');
});

test('starting-area pre-bake stays incomplete until every planned tile and recipe settles',()=>{
  const ready={terrain:true,textures:true,bike:true,placements:true,detail:true};
  const bake={kind:'tree',name:'Pine',status:'ready',source:'cache'};
  const planned=vegetationLoadingState({planned:false,tilesReady:3,tilesTotal:4,items:[bake]});
  assert.equal(planned.tilesReady,3);assert.equal(planned.tilesTotal,4);
  assert.equal(rideLoadingState({...ready,vegetation:planned}).complete,false);
  const queued=vegetationLoadingState({planned:true,tilesReady:4,tilesTotal:4,items:[bake,{...bake,status:'baking'}]});
  assert.equal(rideLoadingState({...ready,vegetation:queued}).complete,false);
  const settled=vegetationLoadingState({planned:true,tilesReady:4,tilesTotal:4,items:[bake,{...bake,status:'failed'}]});
  assert.equal(rideLoadingState({...ready,vegetation:settled}).complete,true,'failed recipe uses existing fallback');
});
