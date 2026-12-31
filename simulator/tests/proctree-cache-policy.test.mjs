import {test} from 'node:test';
import assert from 'node:assert/strict';
import {procCacheMiB} from '../public/proctree-cache-policy.js';
test('desktop and mobile ProcThreeTree cache defaults use disk only',()=>{
  assert.equal(procCacheMiB({userAgent:'Mozilla Windows NT 10.0',maxTouchPoints:10,platform:'Win32'}),1024);
  assert.equal(procCacheMiB({userAgentData:{mobile:true}}),192);
  assert.equal(procCacheMiB({userAgent:'Mozilla iPhone'}),192);
  assert.equal(procCacheMiB({userAgent:'Mozilla Android',userAgentData:{mobile:false}}),192);
  assert.equal(procCacheMiB({userAgent:'Mozilla Mac OS X',platform:'MacIntel',maxTouchPoints:5}),192);
  assert.equal(procCacheMiB({userAgent:'Mozilla Mac OS X',platform:'MacIntel',maxTouchPoints:0}),1024);
});
