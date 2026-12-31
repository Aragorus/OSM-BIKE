import {TILE_SIZE} from './adt.js?v=river3';
function sections(v,start=0,end=v.byteLength){const out=[];for(let p=start;p+8<=end;){const name=String.fromCharCode(...new Uint8Array(v.buffer,v.byteOffset+p,4)).split('').reverse().join(''),size=v.getUint32(p+4,true);if(p+8+size>end)throw Error('Truncated texture ADT chunk');out.push({name,start:p+8,size});p+=8+size;}return out;}

export function decodeAlpha(bytes,offset,{compressed=false,big=false,fixEdges=false}={}){
  const out=new Uint8Array(4096);
  if(offset<0||offset>=bytes.length)throw Error('Invalid terrain blend-mask offset');
  if(compressed){let p=offset,n=0;while(n<4096){if(p>=bytes.length)throw Error('Truncated compressed blend mask');const info=bytes[p++],count=info&127;if(!count||n+count>4096)throw Error('Invalid blend-mask run');if(info&128){if(p>=bytes.length)throw Error('Truncated blend-mask fill');out.fill(bytes[p++],n,n+count);n+=count;}else{if(p+count>bytes.length)throw Error('Truncated blend-mask literals');out.set(bytes.subarray(p,p+count),n);p+=count;n+=count;}}}
  else if(big){if(offset+4096>bytes.length)throw Error('Truncated 8-bit blend mask');out.set(bytes.subarray(offset,offset+4096));}
  else{if(offset+2048>bytes.length)throw Error('Truncated 4-bit blend mask');for(let i=0;i<2048;i++){const b=bytes[offset+i];out[i*2]=(b&15)*17;out[i*2+1]=(b>>4)*17;}}
  if(fixEdges){for(let y=0;y<63;y++)out[y*64+63]=out[y*64+62];out.copyWithin(63*64,62*64,63*64);}
  return out;
}

export function parseTextureADT(buffer,terrainFlags=0,diffuseIDs=[]){
  const v=new DataView(buffer),top=sections(v),version=top.find(s=>s.name==='MVER');
  if(!version||v.getUint32(version.start,true)!==18)throw Error('Expected texture ADT version 18');
  const mdid=top.find(s=>s.name==='MDID');
  if(mdid)diffuseIDs=Array.from({length:mdid.size/4},(_,i)=>v.getUint32(mdid.start+i*4,true));
  const params=top.find(s=>s.name==='MTXP');
  const scales=params?Array.from({length:params.size/16},(_,i)=>2**((v.getUint32(params.start+i*16,true)>>4)&15)):[];
  const big=Boolean(terrainFlags&(4|128));
  const chunks=top.filter(s=>s.name==='MCNK').map(s=>{
    const subs=sections(v,s.start,s.start+s.size),mcly=subs.find(s=>s.name==='MCLY'),mcal=subs.find(s=>s.name==='MCAL');
    if(!mcly||mcly.size%16||mcly.size/16>8)throw Error('Invalid terrain texture layer count');
    const layers=Array.from({length:mcly.size/16},(_,i)=>{const p=mcly.start+i*16,index=v.getUint32(p,true);return{fileDataID:diffuseIDs[index],scale:scales[index]||1,flags:v.getUint32(p+4,true),offset:v.getUint32(p+8,true),effectID:v.getUint32(p+12,true)};});
    if(layers.some(l=>!l.fileDataID))throw Error('Ground texture file ID is missing');
    const alpha=mcal?new Uint8Array(buffer,mcal.start,mcal.size):new Uint8Array();
    const masks=layers.slice(1).map(l=>{if(!(l.flags&0x100))return new Uint8Array(4096);return decodeAlpha(alpha,l.offset,{compressed:Boolean(l.flags&0x200),big});});
    return{layers,masks};
  });
  if(!chunks.length)throw Error('No ground texture chunks');
  return{chunks,big};
}

// One blend atlas and two tiny layer lookup textures per terrain tile. This keeps
// each tile a single draw, rather than introducing 256 separate chunk materials.
export function buildBlendAtlas(terrain,textureData,layerIndices){
  if(terrain.chunks.length!==textureData.chunks.length)throw Error('Geometry and texture chunk counts differ');
  const maxEast=Math.max(...terrain.chunks.map(c=>c.east)),maxNorth=Math.max(...terrain.chunks.map(c=>c.north));
  const extended=textureData.chunks.some(c=>c.layers.length>4),alpha=new Uint8Array(1024*1024*4),indices=new Uint8Array(16*16*4),scales=new Uint8Array(16*16*4),alphaExtra=extended?new Uint8Array(1024*1024*4):null,indicesExtra=extended?new Uint8Array(16*16*4):null,scalesExtra=extended?new Uint8Array(16*16*4):null;
  for(let i=0;i<terrain.chunks.length;i++){
    const root=terrain.chunks[i],chunk=textureData.chunks[i],cx=Math.round((maxEast-root.east)/(TILE_SIZE/16)),cy=Math.round((maxNorth-root.north)/(TILE_SIZE/16));
    if(cx<0||cx>15||cy<0||cy>15)throw Error('Terrain texture chunk lies outside its tile');
    const at=(cy*16+cx)*4;
    for(let l=0;l<chunk.layers.length;l++){const index=layerIndices.get(chunk.layers[l].fileDataID);if(index===undefined||index>255)throw Error('Unresolved ground texture array layer');(l<4?indices:indicesExtra)[at+l%4]=index;(l<4?scales:scalesExtra)[at+l%4]=Math.min(255,chunk.layers[l].scale);}
    const fix=!(root.flags&0x8000);
    for(let y=0;y<64;y++)for(let x=0;x<64;x++){
      const sample=(fix?Math.min(y,62):y)*64+(fix?Math.min(x,62):x),p=((cy*64+y)*1024+cx*64+x)*4;
      for(let l=0;l<chunk.masks.length;l++)(l<4?alpha:alphaExtra)[p+l%4]=chunk.masks[l][sample];
    }
  }
  return{alpha,indices,scales,alphaExtra,indicesExtra,scalesExtra,maxEast,maxNorth};
}
