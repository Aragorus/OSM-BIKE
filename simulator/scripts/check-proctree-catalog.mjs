import {readFileSync,writeFileSync} from 'node:fs';
import {procSpecies} from '../public/proctree-catalog.js';
import {woodyMetadata} from '../public/proctree-species-metadata.js';
import {decodeProcModels} from '../public/proctree-vegetation.js?v=alpine-realism1';
const base=new URL('../.local/proctree-offline-bakes/',import.meta.url),repair=process.argv.includes('--repair');
let corrected=0,errors=0,triangles=0;
for(const s of procSpecies){try{
 const png=readFileSync(new URL(s.key+'.png',base));if(png.readUInt32BE(16)!==s.atlas.cols*s.atlas.size||png.readUInt32BE(20)!==s.atlas.rows*s.atlas.size)throw Error('atlas size mismatch');
 if(!s.triangles.length)continue;
 const file=new URL(s.key+'.bin',base),raw=readFileSync(file),data=raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength),g=decodeProcModels(data);let changed=false;
 for(const [i,m] of g.entries()){
  const {min,max}=m.boundingBox,tri=m.index.count/3;if(tri!==s.triangles[i]||i&&tri>s.triangles[i-1])throw Error('LOD triangle count');triangles+=tri;
  if(min.y<-.08||max.y>1.15||max.y<.8){if(!repair)throw Error('LOD bounds '+i+' '+min.y+' '+max.y);const a=m.attributes.position.array,k=1/Math.max(.001,max.y-min.y);for(let j=0;j<a.length;j+=3){a[j]*=k;a[j+1]=(a[j+1]-min.y)*k;a[j+2]*=k;}changed=true;console.log('Normalized',s.name,'LOD',i);}
  m.dispose();
 }
 if(changed){writeFileSync(file,Buffer.from(data));corrected++;}
}catch(e){console.error(s.name,e.message);errors++;}}
const available=new Set(procSpecies.map(s=>s.name));const missing=Object.keys(woodyMetadata).filter(n=>!available.has(n));
console.log('Catalog',procSpecies.length,'/',Object.keys(woodyMetadata).length,'missing',missing.length,'repaired',corrected,'invalid',errors,'triangles in all stored LODs',triangles);
if(missing.length)console.log('Missing:',missing.join(', '));if(errors||missing.length)process.exitCode=1;
