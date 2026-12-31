import test from 'node:test';
import assert from 'node:assert/strict';
import {speedSignLabel} from '../public/mallorca-roadside.js?v=alpine-realism1';

test('speed sign numerals are twice the previous width and height, including three-digit limits',()=>{
 for(const [input,text] of [[5,'5'],['50','50'],['130','130'],['65 mph','65'],['100 km/h','100']]){
  assert.deepEqual(speedSignLabel(input),{text,w:1.8,h:.6});
 }
 // Non-numeric mapped labels keep their previous size; never infer a speed.
 assert.deepEqual(speedSignLabel('R301'),{text:'R301',w:.9,h:.3});
});
