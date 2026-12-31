// Run locally only. Worker checkpoints are isolated; the parent publishes the
// union of complete assets. Re-running after interruption skips verified files.
import fs from 'node:fs';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import os from 'node:os';
import {procSpecies,procDirections,procPlantPages} from '../public/proctree-catalog.js';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const n=Math.max(1,Math.min(8,Number(process.argv.find(a=>a.startsWith('--workers='))?.slice(10))||Math.min(6,Math.max(1,os.availableParallelism()-2))));
const dir=fs.mkdtempSync(path.join(root,'.local/proctree-parallel-'));
const files=Array.from({length:n},(_,i)=>path.join(dir,`part-${i}.json`));
const merged=new Map(procSpecies.map(s=>[s.key,s]));
const dest=path.join(root,'public/proctree-catalog.js');
function publish(){for(const f of files){try{for(const s of JSON.parse(fs.readFileSync(f,'utf8'))){const prev=merged.get(s.key);if(prev){prev.kinds=[...new Set([...prev.kinds,...s.kinds])];}else merged.set(s.key,s);}}catch(e){if(e.code!=='ENOENT')console.warn('Checkpoint:',e.message);}}
 const values=[...merged.values()];fs.writeFileSync(dest+'.tmp','// Generated with ProcThreeTree by scripts/prepare-proctree-parallel.mjs.\nexport const procSpecies='+JSON.stringify(values)+';\nexport const procDirections='+JSON.stringify(procDirections)+';\nexport const procPlantPages='+JSON.stringify(procPlantPages)+';\n');fs.renameSync(dest+'.tmp',dest);console.log(new Date().toISOString(),values.length,'complete species');}
const workers=files.map((f,i)=>{const fd=fs.openSync(path.join(dir,`part-${i}.log`),'w');const child=spawn(process.execPath,[path.join(root,'scripts/prepare-proctree.mjs'),'--all',`--shard=${i}/${n}`,`--checkpoint=${f}`],{cwd:root,windowsHide:true,stdio:['ignore',fd,fd]});fs.closeSync(fd);return {child,done:new Promise(resolve=>{child.on('close',code=>resolve(code));child.on('error',()=>resolve(1));})};});
console.log('Workers:',n,'logs:',dir);const timer=setInterval(publish,5000);const stop=()=>{clearInterval(timer);for(const w of workers)w.child.kill();publish();};process.once('SIGINT',stop);process.once('SIGTERM',stop);
const results=await Promise.all(workers.map(w=>w.done));clearInterval(timer);publish();console.log('Worker exit codes:',results.join(','));if(results.some(c=>c!==0))process.exitCode=1;
