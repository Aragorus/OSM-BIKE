import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { GLTFLoader } from '../public/vendor/GLTFLoader.js';

// Browser-independent GLTFLoader smoke test. Decode PNG dimensions here;
// real PNG decoding/WebGL upload is performed by the browser at runtime.
globalThis.self = globalThis;
globalThis.createImageBitmap = async (blob) => {
  const data = Buffer.from(await blob.arrayBuffer());
  assert.equal(data.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  return { width: data.readUInt32BE(16), height: data.readUInt32BE(20), close() {} };
};
const base=path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../Nvidia Baked Plants');
const manifest=JSON.parse(await readFile(path.join(base,'manifest.json'),'utf8'));
for (const item of manifest) {
  const data=await readFile(path.join(base,item.file));
  const model=await new GLTFLoader().parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength),'');
  let triangles=0, meshes=0;
  model.scene.traverse(mesh=>{
    if (!mesh.isMesh) return;
    triangles+=mesh.geometry.index.count/3;meshes++;
    assert.ok(mesh.material.map?.image?.width>0);
    assert.ok(mesh.geometry.attributes.position.count>0);
  });
  assert.equal(triangles,item.triangles);
  console.log(`${item.file}: Three.js loaded ${meshes} primitives, ${triangles} triangles`);
}
