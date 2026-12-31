// Bake the actual ProcThreeTree Studio 2.26.0 ground atlas and alpha-preserving
// mip generator. Local build only. Runtime lazily loads the needed presets.
import {build} from 'esbuild';
import {resolve,dirname} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {mkdir,writeFile} from 'node:fs/promises';
import {gzipSync} from 'node:zlib';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const source=resolve(root,'.local/ProcThreeTree/src'),three=resolve(root,'.local/proctree-kit/node_modules');
const temp=resolve(root,'.local/treegen-ground-bake.mjs');
await build({stdin:{contents:`export {grassPresets} from './ground.js';export {paintGrassPatch} from './plants/paint.js';export {foliageMips} from './foliage-mips.js';export {leafCarpet} from './nature/clipped.js';`,resolveDir:source},nodePaths:[three],bundle:true,format:'esm',platform:'node',outfile:temp,logLevel:'warning'});
const {grassPresets,paintGrassPatch,foliageMips,leafCarpet}=await import(pathToFileURL(temp));
const dest=resolve(root,'public/assets/proctree-ground');await mkdir(dest,{recursive:true});
async function save(name,bytes){const packed=gzipSync(bytes,{level:9});await writeFile(resolve(dest,name+'.bin'),packed);console.log(name,bytes.length,packed.length);}
// Native painted-grass recipe and custom alpha-coverage mip chains, exactly
// as Studio's editor/scene-grass.js patchAtlas, at 512 px for streaming.
for(const [id,p] of Object.entries(grassPresets))if(p.density){
  const n=512,albedo=new Uint8ClampedArray(n*n*4);
  paintGrassPatch({n,albedo,orm:new Uint8ClampedArray(n*n*4),height:new Float32Array(n*n)},p,419);
  const levels=[albedo,...foliageMips(albedo,n)];
  await save('grass-'+id,Buffer.concat(levels.map(a=>Buffer.from(a))));
}
// Native clipped-hedge leafCarpet material. Retain its exact leaf overlap,
// vein lighting and gap algorithm; neutral value is tinted per OSM hedge.
for(const [id,count,width] of [['clipped',25,.55],['wild',16,.72]]){
  const n=256,tex=new Uint8Array(n*n*4),sample=leafCarpet(419,count,width);
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const [light]=sample((x+.5)/n,(y+.5)/n),v=Math.round(Math.max(0,Math.min(1,light))*255),i=4*(y*n+x);
    tex.set([v,v,v,255],i);
  }
  await save('hedge-'+id,tex);
}
