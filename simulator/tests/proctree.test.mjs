import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,statSync,existsSync} from 'node:fs';
import {procSpecies,procDirections,procPlantPages} from '../public/proctree-catalog.js';
import {decodeProcModels,procSpeciesAt,procLODMask} from '../public/proctree-vegetation.js?v=alpine-realism1';
import {orchardSites} from '../public/proctree-orchards.js';
import {Cover as C} from '../public/earth-cover.js?v=alpine-realism1';
import {plantProfile,plantVariant} from '../public/plant-sprite-plan.js?v=alpine-realism1';
const assets=new URL('../.local/proctree-offline-bakes/',import.meta.url);
test('real ProcThreeTree catalog assets have valid progressive LODs and independent directional atlas',()=>{
  assert.ok(procSpecies.length>=45);assert.equal(procDirections.length,13);
  assert.equal(procSpecies.length,1199);
  for(const s of procSpecies){
    assert.ok(s.radius>0&&s.width>0);
    if(!existsSync(assets))continue;
    const png=readFileSync(new URL(s.key+'.png',assets));
    assert.equal(png.readUInt32BE(16),s.atlas.cols*s.atlas.size);
    assert.equal(png.readUInt32BE(20),s.atlas.rows*s.atlas.size);
    if(!s.triangles.length)continue;
    const b=readFileSync(new URL(s.key+'.bin',assets)),meshes=decodeProcModels(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength));
    assert.equal(meshes.length,3);
    for(let i=0;i<3;i++){const m=meshes[i];assert.equal(m.index.count/3,s.triangles[i]);assert.ok(m.boundingBox.max.y>.6);assert.ok(m.boundingBox.min.y>=-.08);m.dispose();}
    assert.ok(s.triangles[0]>=s.triangles[1]&&s.triangles[1]>=s.triangles[2],s.name);
  }
  assert.ok(statSync(new URL('../public/assets/proctree/species-reference.json',import.meta.url)).size>500000);
});
test('OSM species and geographic tags choose a stable curated species; grass stays unchanged',()=>{
  const dk={latitude:55.7,longitude:12.5},climate={zone:'temperate'};
  assert.equal(procSpeciesAt(1,{species:'Quercus robur'},dk,climate,1,1).name,'English Oak');
  assert.equal(procSpeciesAt(20,{species:'apples'},dk,climate,1,1).name,'Apple Tree');
  const genus=procSpeciesAt(1,{species:'Quercus'},dk,climate,1,1);assert.match(genus.botanicalName,/^Quercus /);assert.ok(genus.regions.includes('europe'));
  const a=procSpeciesAt(1,null,dk,climate,1234,5678),b=procSpeciesAt(1,null,dk,climate,1234,5678);
  assert.equal(a,b);assert.ok(a.regions.includes('europe'));
  const p=plantProfile(dk);assert.deepEqual(plantVariant('grass',p,32,31),plantVariant('grass',{...p,procPlants:true},32,31));
  assert.ok(plantVariant('flower',{...p,procPlants:true},32,31).page.startsWith('proc-'));assert.ok(Object.values(procPlantPages).flatMap(p=>p.entries).length>=20);
});
test('distance masks transition directly from detailed geometry to two-triangle impostors',()=>{
  assert.equal(procLODMask(10),1);assert.equal(procLODMask(100),1);assert.equal(procLODMask(144),9);
  assert.equal(procLODMask(160),8);assert.equal(procLODMask(180),8);
  assert.equal(procLODMask(280),8);assert.equal(procLODMask(400),8);assert.equal(procLODMask(1700),0);
  assert.equal(procLODMask(10,true),1);assert.equal(procLODMask(144,true),9);assert.equal(procLODMask(160,true),8);assert.equal(procLODMask(10,false,true),8);
  assert.equal(procLODMask(100,false,false,true),1);assert.equal(procLODMask(144,false,false,true),9);assert.equal(procLODMask(180,false,false,true),8);
});
test('orchard rows are stable across tile boundaries and preserve mapped locations, species, and road clearance',()=>{
  const cover=new Uint8Array(256*256).fill(C.orchard),zone={t:{landuse:'orchard',produce:'apples'},code:C.orchard,rings:[[[0,0],[90,0],[90,40],[0,40]]],bounds:[0,0,90,40]};
  const input={north:40,size:40,cover,zones:[zone],vegetation:[zone],latitude:55.7,longitude:12.5,clear:(x,z)=>x<10||x>15,mapped:(x,z)=>x<5};
  const left=orchardSites({...input,east:40}),right=orchardSites({...input,east:80});
  assert.ok(left.length>5&&right.length>5);assert.deepEqual(left,orchardSites({...input,east:40}));
  assert.ok(left.every(p=>p[0]>5&&(p[0]<10||p[0]>15)&&p[6].species==='apples'));
  assert.ok(right.every(p=>p[0]>40));assert.ok(left.every(p=>p[4]===true&&p[3]===20));
  assert.ok(left.some(p=>Math.abs(p[1]/7-.5-Math.round(p[1]/7-.5))>.01));
  assert.ok(left.every(p=>Math.abs(p[1]/7-.5-Math.round(p[1]/7-.5))<.08));
  assert.equal(new Set([...left,...right].map(p=>p.slice(0,2).join(','))).size,left.length+right.length);
});

