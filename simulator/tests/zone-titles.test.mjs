import test from 'node:test';
import assert from 'node:assert/strict';
import {parentZone,ZoneTitles} from '../public/zone-titles.js';

test('older pack area metadata gets a stable ID from the area key',()=>{
  const areas={3483:{name:'Hellfire Peninsula',parent:0},123:{name:'Sample',parent:3483}};
  const parent=parentZone(123,areas);assert.equal(parent.id,3483);
  const titles=new ZoneTitles();assert.equal(titles.update(0,parent),'');
  assert.equal(titles.update(701,parent),'Hellfire Peninsula');
  assert.equal(titles.update(702,null),'Hellfire Peninsula');
  assert.equal(parentZone(999,areas),null);
});

test('area titles cannot crash the frame when given metadata without an ID',()=>{
  const titles=new ZoneTitles();assert.doesNotThrow(()=>titles.update(0,{name:'Netherstorm'}));
  assert.doesNotThrow(()=>titles.update(701,{name:'Netherstorm'}));
});
