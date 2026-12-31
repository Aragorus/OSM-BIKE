// Native TreeGen ground textures are baked once from the MIT Studio engine.
// Fetch only the presets actually used by streamed blocks. DataTexture objects
// stay stable while the native pixels arrive, so no geometry or shader rebuild.
import * as T from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {bladeAtlas} from './grass-assets.js';
const atlasCache=new Map();
const grassKeys=new Set(['meadow','lawn','pasture','tussock','prairie','sedge','woodland','alpine']);
function packedLength(size,mip){let bytes=0;for(let n=size;n>=1;n/=2){bytes+=n*n*4;if(!mip)break;}return bytes;}
export function atlasLevels(bytes,size,mip){
 if(bytes.byteLength!==packedLength(size,mip))throw Error('Invalid TreeGen ground atlas');
 const levels=[];let offset=0;
 for(let n=size;n>=1;n/=2){const length=n*n*4;levels.push({data:new Uint8Array(bytes,offset,length),width:n,height:n});offset+=length;if(!mip)break;}
 return levels;
}
async function load(texture,name,size,mip){
 const response=await fetch(new URL('./assets/proctree-ground/'+name+'.bin?v=treegen-ground1',import.meta.url));
 if(!response.ok)throw Error('Missing TreeGen ground atlas '+name);
 const raw=await response.arrayBuffer();
 // The .bin contains gzip bytes, not a server content-encoding requirement.
 const bytes=new Uint8Array(raw),buffer=bytes[0]===31&&bytes[1]===139?await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer():raw;
 const levels=atlasLevels(buffer,size,mip);
 texture.image=levels[0];texture.mipmaps=mip?levels:[];texture.generateMipmaps=!mip;
 texture.needsUpdate=true;texture.userData.nativeReady=true;
}
function textureFor(name,size,mip,fallback,repeat){
 if(atlasCache.has(name))return atlasCache.get(name);
 const tex=new T.DataTexture(fallback.data,fallback.width,fallback.height);
 tex.name='TreeGen '+name;tex.colorSpace=T.SRGBColorSpace;tex.magFilter=T.LinearFilter;tex.minFilter=T.LinearMipmapLinearFilter;tex.anisotropy=4;tex.generateMipmaps=true;
 if(repeat)tex.wrapS=tex.wrapT=T.RepeatWrapping;
 tex.needsUpdate=true;atlasCache.set(name,tex);
 if(typeof document!=='undefined')load(tex,name,size,mip).catch(error=>console.warn('Using provisional TreeGen ground texture',name,error));
 return tex;
}
export function treegenGrassAtlas(preset,variant=0){
 if(!grassKeys.has(preset))preset='meadow';
 return textureFor('grass-'+preset,512,true,bladeAtlas(variant).image,false);
}
export function treegenHedgeAtlas(wild){
 return textureFor('hedge-'+(wild?'wild':'clipped'),256,false,{data:new Uint8Array([218,218,218,255]),width:1,height:1},true);
}
