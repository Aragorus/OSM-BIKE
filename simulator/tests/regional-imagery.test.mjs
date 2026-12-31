import {test} from 'node:test';
import assert from 'node:assert/strict';
import {regionalCandidates,imageZoom,regionalURL,tileBbox,encodeRegional,validImage,regionalEdgeWeight} from '../public/regional-imagery.js';
test('national imagery selection, regional overlaps and global fallback',()=>{
  assert.deepEqual(regionalCandidates(34.15,-118.15),['naip']);
  assert.deepEqual(regionalCandidates(48.85,2.35),['ign']);
  assert.deepEqual(regionalCandidates(39.57,2.65),['pnoa']);
  assert.deepEqual(regionalCandidates(55.69,12.56),['geodanmark']);
  assert.deepEqual(regionalCandidates(46.5,11.35),[]);
  assert.deepEqual(regionalCandidates(28.1,-15.4),['pnoa']);
  for(const [lat,side] of [[34,512],[48,256],[39,256],[55,256]]){
    const metres=40075016.68557849*Math.cos(lat*Math.PI/180)/(side*2**imageZoom(lat,side));
    assert.ok(metres>.7&&metres<1.42);
  }
  assert.ok(regionalURL('naip',16,10600,25000).includes('size=512,512'));
  assert.ok(regionalURL('geodanmark',16,1,2).startsWith('./regional-imagery.php?'));
  assert.deepEqual(tileBbox(1,0,0).split(',').map(Number),[-20037508.34279,0,0,20037508.34279]);
});
test('regional RGBA preserves local color and fills unavailable pixels from coarse EOX',async()=>{
  const raw=new Uint8ClampedArray(514**2*4);
  for(let i=0;i<raw.length/2;i+=4)raw.set([50,120,40,255],i);
  const rgb=new Uint8Array(66**2*4);
  for(let i=0;i<rgb.length;i+=4)rgb.set([120,90,60,1],i);
  const result=await encodeRegional(raw,{rgb},'ign',1);
  assert.equal(result.rgb.length,66**2*4);
  assert.equal(result.detailRGB.length,514**2*4);
  assert.equal(result.detailRGB[1],90); // the edge meets the underlying EOX image
  assert.equal(result.detailRGB[4*(128*514+128)+1],120);
  assert.equal(regionalEdgeWeight(1,100),0);
  assert.equal(regionalEdgeWeight(100,100),1);
  assert.ok(regionalEdgeWeight(18,100)>0&&regionalEdgeWeight(18,100)<1);
  assert.deepEqual([...result.detailRGB.slice(-4)],[120,90,60,1]);
  assert.ok(result.forest[16*64+16]>0);
  assert.equal(await encodeRegional(new Uint8Array(raw.length),{rgb},'ign',1),null);
  assert.equal(validImage(new Uint8ClampedArray(256**2*4).fill(255)),false);
});
