// Explicitly copy local runtime assets. Existing files are never overwritten.
import {cpSync,existsSync,mkdirSync,statSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';
const project=fileURLToPath(new URL('../',import.meta.url));
const input=process.argv[2];
if(!input)throw Error('Usage: node scripts/copy-local-assets.mjs <simulator source directory>');
const source=resolve(input);
if(source===resolve(project)||!existsSync(join(source,'public','data')))throw Error('Provide a different simulator directory containing public/data');
for(const name of ['assets','audio','data','maps','models','preview']){
 const from=join(source,'public',name),to=join(project,'public',name);
 if(!existsSync(from))continue;
 if(existsSync(to)){console.log('Skipping existing '+to);continue;}
 cpSync(from,to,{recursive:true,force:false,errorOnExist:true});
 console.log('Copied '+name);
}
// Copy optional model weights and other binary files without replacing vendored source.
const vendor=join(source,'public','vendor');
if(existsSync(vendor))cpSync(vendor,join(project,'public','vendor'),{recursive:true,force:false,errorOnExist:false});

