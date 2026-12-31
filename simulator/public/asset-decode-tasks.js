import {decodeBLTE,parseADT,heightAt} from './adt.js?v=river3';
import {decodeBLP} from './blp.js?v=0.1.0-alpha.3-outland';
import {parseObjectADT,parseWMOGroup,parseStaticM2,parseWMORoot,parseM2Info} from './object-formats.js?v=0.1.0-alpha.3-outland';
import {parseTextureADT,buildBlendAtlas} from './terrain-textures.js?v=0.1.0-alpha.3-outland';
import {prepareTerrainBuffers} from './terrain-mesh.js?v=perf-budget1';
import {buildCollisionTree} from './collision-tree.js?v=0.1.0-alpha.3-outland';
function indexCollision(data){if(data.collision?.length)data.collisionTree=buildCollisionTree(data.collisionPositions||data.positions,data.collision);return data;}
async function unpack(buffer,maximum=32*1024*1024){
  if(buffer.byteLength>maximum)throw Error('Oversized encoded asset');
  return String.fromCharCode(...new Uint8Array(buffer,0,Math.min(4,buffer.byteLength)))==='BLTE'?decodeBLTE(buffer,maximum):buffer;
}
export async function decodeTask(type,args){
  switch(type){
    case 'blte':return unpack(...args);
    case 'terrain':{const data=parseADT(await unpack(args[0],16*1024*1024),args[2]);if(args[1])data.meshBuffers=prepareTerrainBuffers(data,args[1]);return data;}
    case 'waterfalls':{
      const {findWaterfalls}=await import('./waterfalls.js?v=river3'),tiles=args[0],owners=new Map();
      tiles.forEach((tile,i)=>tile.liquids.forEach(layer=>owners.set(layer,i)));
      const ground=(x,z)=>{for(const tile of tiles){const h=heightAt(tile,x,z);if(h!==null)return h;}return null;};
      return findWaterfalls(tiles.flatMap(tile=>tile.liquids),ground,layer=>owners.get(layer));
    }
    case 'blp':{
      const bytes=await unpack(args[0]),options=args[1]||{},view=new DataView(bytes);let level=options.mipmap||0;
      if(options.maxSize){while((view.getUint32(12,true)>>level)>options.maxSize||(view.getUint32(16,true)>>level)>options.maxSize)level++;level=Math.min(15,level);while(level>0&&(!view.getUint32(20+level*4,true)||!view.getUint32(84+level*4,true)))level--;}
      const image=decodeBLP(bytes,level);
      if(options.resize&&(image.width!==options.resize||image.height!==options.resize)){
        const size=options.resize,data=new Uint8Array(size*size*4);
        for(let y=0;y<size;y++)for(let x=0;x<size;x++){const at=(Math.floor(y*image.height/size)*image.width+Math.floor(x*image.width/size))*4;data.set(image.data.subarray(at,at+4),(y*size+x)*4);}
        return {width:size,height:size,data};
      }
      return image;
    }
    case 'placements':return parseObjectADT(await unpack(args[0]));
    case 'wmo-info':return parseWMORoot(await unpack(args[0]));
    case 'm2-info':return parseM2Info(await unpack(args[0]));
    case 'wmo':return indexCollision(parseWMOGroup(await unpack(args[0]),args[1]));
    case 'flight-stand':{const [model,skin]=await Promise.all([unpack(args[0]),unpack(args[1])]),data=indexCollision(parseStaticM2(model,skin));const {prepareAnimatedScenery}=await import('./animated-scenery-data.js?v=ride-balance1');data.animation=prepareAnimatedScenery(model,skin);return data;}
    case 'lighthouse':{
      const [model,skin]=await Promise.all([unpack(args[0]),unpack(args[1])]),data=parseStaticM2(model,skin,{waterfall:true});
      const {parseWaterfallMaterials}=await import('./native-waterfall.js?v=0.1.0-alpha.3-outland'),{prepareAnimatedScenery}=await import('./animated-scenery-data.js?v=ride-balance1');data.materialAnimations=parseWaterfallMaterials(model,skin,data.batches);data.animation=prepareAnimatedScenery(model,skin,{secondaryUV:true});if(data.animation)data.animation.playbackSpeed=.3;data.collision=new Uint32Array();return data;
    }
    case 'm2':{
      const [model,skin]=await Promise.all([unpack(args[0]),unpack(args[1])]),data=parseStaticM2(model,skin,{...args[2],materialTracks:true});
      if(args[2]?.waterfall){const {parseWaterfallMaterials}=await import('./native-waterfall.js?v=0.1.0-alpha.3-outland');data.materialAnimations=parseWaterfallMaterials(model,skin,data.batches);data.collision=new Uint32Array();return data;}
      const {parseWaterfallMaterials}=await import('./native-waterfall.js?v=0.1.0-alpha.3-outland');
      const animations=parseWaterfallMaterials(model,skin,data.batches,{strict:false});
      if(animations.some(a=>a&&(a.opacity||a.tint||a.colorOpacity||a.layers.some(l=>l.transform)))){
       data.materialAnimations=animations;
       data.materialAnimationLoop=animations.some(a=>a&&[a.opacity,a.tint,a.colorOpacity,...a.layers.flatMap(l=>Object.values(l.transform||{}))].some(t=>t?.times.length>1));
      }
      return indexCollision(data);
    }
    case 'terrain-texture':return parseTextureADT(await unpack(args[0]),args[1],args[2]);
    case 'blend-atlas':return buildBlendAtlas(...args);
    default:throw Error('Unknown asset decoder: '+type);
  }
}
export function transferBuffers(value,found=new Set()){
  if(value instanceof ArrayBuffer){found.add(value);return [...found];}
  if(ArrayBuffer.isView(value))found.add(value.buffer);
  else if(value&&typeof value==='object')for(const item of value instanceof Map?value.values():Object.values(value))transferBuffers(item,found);
  return [...found];
}
