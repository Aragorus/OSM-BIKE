import assert from 'node:assert/strict';
import {foliageAtlas,woodlandGeometry,woodlandLibrary} from '../public/woodland.js';
import * as T from '../public/vendor/three.module.js';
const base=foliageAtlas('procedural'),hybrid=foliageAtlas();
assert.equal(base.image.data.length,hybrid.image.data.length);
const a=base.image.data,b=hybrid.image.data;
for(let tile=0;tile<8;tile++){
 let different=0,opaque=0;for(let y=0;y<256;y++)for(let x=0;x<256;x++){
  let p=4*(((tile>>2)*256+y)*1024+(tile%4)*256+x);
  if(a.slice(p,p+4).some((v,i)=>v!==b[p+i]))different++;
  if(b[p+3])opaque++;
 }
 assert.equal(different===0,tile!==7);
 assert.ok(opaque>1000);if(tile===7)assert.equal(opaque,65536);
 console.log('Tile',tile,'changed',different,'opaque',opaque);
}
const root=new T.Group();woodlandLibrary(false).populate(root,[[0,0,0,13.51,1,false,false,{species:'Fraxinus excelsior',mapped:true,yaw:0}]],{latitude:45,longitude:10,east:0,north:0})(0,0);
const near=root.children.find(x=>x.userData.woodlandNear), far=root.children.find(x=>x.userData.treeSprite);
assert.equal(near.geometry.index.count/3,592);assert.equal(far.geometry.index.count/3,2);assert.equal(near.material.map.image.data.length,2*1024*1024);
assert.equal(near.count,1);console.log('Ash: 592 tris, one instanced mesh; unchanged far sprite: 2 tris.');
