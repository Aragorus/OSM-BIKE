import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm,unlink} from 'node:fs/promises';
import {join,resolve,sep} from 'node:path';
import {tmpdir} from 'node:os';
import {checkDraenor,DEFAULT_DRAENOR_BUILD} from '../scripts/check-draenor.mjs';
const chunk=(tag,data)=>{const bytes=Buffer.alloc(data.length+8);bytes.write([...tag].reverse().join(''));bytes.writeUInt32LE(data.length,4);data.copy(bytes,8);return bytes;};
const u32=n=>{const b=Buffer.alloc(4);b.writeUInt32LE(n);return b;};
async function fixture(){
 const directory=await mkdtemp(join(tmpdir(),'wowbike-draenor-check-'));
 await writeFile(join(directory,'Map.csv'),'ID,Directory,WdtFileDataID\n1116,Draenor,1\n');
 const main=Buffer.alloc(4096*8),maid=Buffer.alloc(4096*32),index=30*64+30;main.writeUInt32LE(1,index*8);
 for(const [offset,id]of [[0,100],[4,101],[12,102],[28,103]])maid.writeUInt32LE(id,index*32+offset);
 await writeFile(join(directory,'1.bin'),Buffer.concat([chunk('MVER',u32(18)),chunk('MPHD',u32(4)),chunk('MAIN',main),chunk('MAID',maid)]));
 const header=Buffer.alloc(128);header.writeUInt32LE(6720,52);header.writeFloatLE(2*1600/3,104);header.writeFloatLE(2*1600/3,108);
 await writeFile(join(directory,'100.bin'),Buffer.concat([chunk('MVER',u32(18)),chunk('MCNK',Buffer.concat([header,chunk('MCVT',Buffer.alloc(580))]))]));
 await writeFile(join(directory,'101.bin'),chunk('MVER',u32(18)));
 await writeFile(join(directory,'102.bin'),Buffer.concat([chunk('MVER',u32(18)),chunk('MDID',u32(104)),chunk('MCNK',chunk('MCLY',Buffer.alloc(16)))]));
 const blp=Buffer.alloc(152);blp.write('BLP2');blp.writeUInt32LE(1,4);blp[8]=3;blp[9]=8;blp.writeUInt32LE(1,12);blp.writeUInt32LE(1,16);blp.writeUInt32LE(148,20);blp.writeUInt32LE(4,84);blp.set([3,2,1,255],148);
 for(const id of [103,104])await writeFile(join(directory,id+'.bin'),blp);
 return {directory,args:['--offline','--skip-environment','--cache='+directory,'--output='+join(directory,'report')]};
}
async function cleanup(directory){const path=resolve(directory);assert.ok(path.startsWith(resolve(tmpdir())+sep)&&path.includes('wowbike-draenor-check-'));await rm(path,{recursive:true,force:true});}
test('Draenor checker validates cached terrain/layers/placements/images and resumes completed checks',async()=>{
 const f=await fixture();try{
  const report=await checkDraenor(f.args,{log:()=>{}});assert.equal(report.build,DEFAULT_DRAENOR_BUILD);assert.equal(report.mapId,1116);
  assert.equal(report.complete,true);assert.equal(report.fullTerrainScan,true);assert.equal(report.counts.passed,5);assert.equal(report.counts.unsupported,0);
  await unlink(join(f.directory,'100.bin'));
  assert.equal((await checkDraenor(f.args,{log:()=>{}})).counts.passed,5);
  const rechecked=await checkDraenor([...f.args,'--recheck'],{log:()=>{}});assert.equal(rechecked.jobs['terrain:30,30'].status,'unavailable');
  assert.match(await readFile(join(f.directory,'report','compatibility.md'),'utf8'),/not an installed or visually verified map/);
 }finally{await cleanup(f.directory);}
});
test('checker reports unsupported formats separately from unavailable sources and retries unavailable work',async()=>{
 const f=await fixture();try{
  await writeFile(join(f.directory,'100.bin'),Buffer.from('unsupported ADT'));await unlink(join(f.directory,'103.bin'));
  const report=await checkDraenor(f.args,{log:()=>{}});assert.equal(report.jobs['terrain:30,30'].status,'unsupported');assert.equal(report.jobs['minimap:30,30'].status,'unavailable');
  const image=await readFile(join(f.directory,'104.bin'));await writeFile(join(f.directory,'103.bin'),image);
  assert.equal((await checkDraenor(f.args,{log:()=>{}})).jobs['minimap:30,30'].status,'passed');
 }finally{await cleanup(f.directory);}
});
test('evaluation cannot write into installed public maps and rejects unsafe run options',async()=>{
 await assert.rejects(checkDraenor(['--output='+resolve('public/data/continents/530')]),/outside public/);
 await assert.rejects(checkDraenor(['--build=latest']),/exact four-part/);
 await assert.rejects(checkDraenor(['--unknown']),/Unknown option/);
});
