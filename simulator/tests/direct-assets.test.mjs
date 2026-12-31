import test from 'node:test';
import assert from 'node:assert/strict';
import {AssetSources} from '../public/asset-sources.js';
test('direct-only Outland assets never select the PHP fallback',()=>{
 const sources=new AssetSources('https://ardaaudio.dk/wowbike/');
 sources.configurePack(530,'3.4.3.54261','test',new Map([[123,'terrain']]),{relayFallback:false});
 const url='./relay.php?path=/api/continent/530/terrain/123&build=3.4.3.54261&revision=test';
 assert.deepEqual(sources.candidates(url),['https://wago.tools/api/casc/123?version=3.4.3.54261']);
 assert.deepEqual(sources.candidates(url.replace('/123&','/456&')),[]);
});
test('existing clients keep direct requests followed by their configured relay fallback',()=>{
 const sources=new AssetSources('https://ardaaudio.dk/wowbike/');
 sources.configurePack(530,'3.4.3.54261','test',new Map([[123,'file']]));
 const url='./relay.php?path=/api/continent/530/file/123&build=3.4.3.54261&revision=test';
 assert.equal(sources.candidates(url).length,2);
 assert.equal(sources.candidates(url)[1],url);
});
