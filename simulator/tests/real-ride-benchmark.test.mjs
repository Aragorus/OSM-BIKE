import {test} from 'node:test';
import assert from 'node:assert/strict';
import {RealRideRecorder,realRideControls,realRideProfile} from '../public/real-ride-benchmark.js';
import {renderSettings} from '../public/render-settings.js';
test('real-use profile retains the captured visible graphics values',()=>{
 const g=renderSettings(realRideProfile);for(const [k,v] of Object.entries(realRideProfile))assert.equal(g[k],v,k);assert.equal(realRideControls['tree-budget'],'160');
});
test('passive recorder tracks wall-time frame intervals, not GPU completions',()=>{
 const r=new RealRideRecorder();r.frame(0,60,0);r.start(100);for(let t=100;t<=1100;t+=20)r.frame(t,50,t*.01);
 const out=r.finish(1120,{status:'Completed'});assert.equal(out.renderedFrames,51);assert.equal(out.renderLoopFps,50);assert.equal(out.frameIntervalP95Ms,20);assert.equal(out.hudSamples.length,2);assert.equal(out.hudFps,50);assert.equal(r.finish(1200),out);
});
