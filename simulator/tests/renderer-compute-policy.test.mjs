import test from 'node:test';
import assert from 'node:assert/strict';
import {gpuComputeRequested,gpuStageConfig} from '../public/gpu-stage-config.js';
test('normal rides use the established CPU terrain and vegetation generation',()=>{
 assert.equal(gpuComputeRequested(),false);
 assert.deepEqual(gpuStageConfig(),{stage:null,terrain:false,grass:false,trees:false});
});
test('experimental compute is explicit and off takes precedence',()=>{
 for(const q of ['gpuCompute=on','gpuStage=3','gpuLoadTest=4','materialStage=16'])
  assert.equal(gpuComputeRequested(new URLSearchParams(q)),true);
 assert.equal(gpuComputeRequested(new URLSearchParams('gpuCompute=off&gpuStage=3')),false);
});

