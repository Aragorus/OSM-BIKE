import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import {impostorFrame,impostorUV,stableImpostorYaw} from '../../Nvidia Baked Plants/impostor-frames.mjs';
const base=path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../Nvidia Baked Plants');
const manifest=JSON.parse(await readFile(path.join(base,'manifest.json'),'utf8'));
for(const item of manifest){
  const a=item.impostor, data=await readFile(path.join(base,path.dirname(item.file),a.file));
  assert.equal(data.readUInt32BE(16),a.atlasWidth);
  assert.equal(data.readUInt32BE(20),a.atlasHeight);
  assert.equal(a.frameCount,8);
  const rects=[];
  for(let i=0;i<a.frameCount;i++){
    const angle=i*Math.PI/4;
    assert.equal(impostorFrame(a,angle),i);
    assert.equal(impostorFrame(a,angle+Math.PI/2,Math.PI/2),i);
    assert.equal(impostorFrame(a,angle-2*Math.PI),i);
    const r=impostorUV(a,i);
    assert.ok(r.u>0&&r.v>0&&r.u+r.uScale<1&&r.v+r.vScale<1);
    assert.ok(rects.every(s=>r.u+r.uScale<s.u||s.u+s.uScale<r.u||r.v+r.vScale<s.v||s.v+s.vScale<r.v));
    rects.push(r);
  }
  assert.equal(stableImpostorYaw(87.12,-183.45),stableImpostorYaw(87.12,-183.45));
  assert.notEqual(stableImpostorYaw(87.12,-183.45),stableImpostorYaw(87.12,-183.44));
  console.log(`${item.source}: 8 valid angle frames, ${a.atlasWidth}x${a.atlasHeight}, ${(data.length/1024).toFixed(1)} KiB`);
}
