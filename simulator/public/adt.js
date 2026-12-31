// Native version-18 root ADT terrain. Placed WMO/M2 objects load separately.
// Layout cross-checked against wow.export's ADTLoader and ADTExporter.
export const TILE_SIZE = 1600 / 3;
import {parseMH2O} from './liquids.js?v=river3';
const UNIT = TILE_SIZE / 128;
const CHUNK = TILE_SIZE / 16;
function tag(view, at) { return String.fromCharCode(...new Uint8Array(view.buffer,view.byteOffset+at,4)).split('').reverse().join(''); }

export async function decodeBLTE(buffer,maximum=16*1024*1024) {
  // The isolated Forever preview can stream already-decoded CASC files.
  // The format parsers below still validate each native header and structure.
  const magic=String.fromCharCode(...new Uint8Array(buffer,0,Math.min(4,buffer.byteLength)));
  if(magic==='REVM'||magic==='BLP2')return buffer;
  const v=new DataView(buffer);
  if(String.fromCharCode(...new Uint8Array(buffer,0,4))!=='BLTE')throw Error('CDN returned invalid terrain data');
  const header=v.getUint32(4), count=header?(v.getUint8(9)*65536+v.getUint8(10)*256+v.getUint8(11)):1;
  if(count>4096||header>buffer.byteLength)throw Error('Invalid BLTE header');
  let p=header||8;const parts=[];let total=0;
  for(let i=0;i<count;i++){
    const size=header?v.getUint32(12+i*24):buffer.byteLength-8;
    if(p+size>buffer.byteLength||size<1)throw Error('Truncated BLTE block');
    const mode=v.getUint8(p);const bytes=buffer.slice(p+1,p+size);p+=size;
    let out;
    if(mode===78)out=bytes;
    else if(mode===90)out=await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer();
    else throw Error(`Unsupported terrain compression (${mode})`);
    if(header&&out.byteLength!==v.getUint32(16+i*24))throw Error('BLTE block size mismatch');
    parts.push(new Uint8Array(out));total+=out.byteLength;
    if(total>maximum)throw Error('Decoded CASC file exceeds memory limit');
  }
  const out=new Uint8Array(total);let offset=0;for(const part of parts){out.set(part,offset);offset+=part.byteLength;}return out.buffer;
}

export function parseADT(buffer,liquidTypes) {
  const v=new DataView(buffer),chunks=[],liquidBlocks=[];let version;
  for(let p=0;p+8<=v.byteLength;){
    const id=tag(v,p),size=v.getUint32(p+4,true),s=p+8,end=s+size;
    if(end>v.byteLength)throw Error('Truncated ADT chunk');
    if(id==='MVER')version=v.getUint32(s,true);
    if(id==='MH2O')liquidBlocks.push({base:s,size});
    if(id==='MCNK'&&size>=128){
      const flags=v.getUint32(s,true),north=v.getFloat32(s+104,true),east=v.getFloat32(s+108,true),base=v.getFloat32(s+112,true);
      if(![north,east,base].every(Number.isFinite))throw Error('Invalid ADT coordinates');
      let heights=null;
      for(let q=s+128;q+8<=end;){const sub=tag(v,q),n=v.getUint32(q+4,true);if(q+8+n>end)throw Error('Truncated terrain subchunk');
        if(sub==='MCVT'){if(n<580)throw Error('Missing height samples');heights=Float32Array.from({length:145},(_,i)=>v.getFloat32(q+8+i*4,true)+base);}
        q+=8+n;
        // Classic monolithic MCNR carries 13 padding bytes outside its size.
        if(sub==='MCNR'&&n===435&&q+13<=end&&tag(v,q)!=='MCLY'&&tag(v,q)!=='MCCV'&&tag(v,q)!=='MCLV')q+=13;
      }
      if(heights){if(!heights.every(Number.isFinite))throw Error('Non-finite terrain heights');chunks.push({north,east,heights,flags,areaId:v.getUint32(s+52,true),indexX:v.getUint32(s+4,true),indexY:v.getUint32(s+8,true),holesLow:v.getUint16(s+60,true),holesHigh:new Uint8Array(buffer.slice(s+20,s+28)),groundEffectLayers:new Uint8Array(buffer.slice(s+64,s+80)),noEffectDoodad:new Uint8Array(buffer.slice(s+80,s+88))});}
    }p=end;
  }
  if(version!==18)throw Error(`Expected ADT v18, got ${version??'unknown format'}`);
  if(!chunks.length)throw Error('No terrain found. Use a root .adt, not _obj or _tex files.');
  const positions=new Float32Array(chunks.length*145*3),indices=[];
  for(let c=0;c<chunks.length;c++){
    const chunk=chunks[c];let i=0;
    for(let row=0;row<17;row++)for(let col=0;col<(row%2?8:9);col++,i++){
      const at=(c*145+i)*3;
      positions[at]=chunk.east-(col+(row%2?0.5:0))*UNIT;
      positions[at+1]=chunk.heights[i];positions[at+2]=chunk.north-row*UNIT/2;
    }
    chunk.indexStart=indices.length;
    chunk.minHeight=Math.min(...chunk.heights);
    chunk.maxHeight=Math.max(...chunk.heights);
    for(let y=0;y<8;y++)for(let x=0;x<8;x++){
      if(isHole(chunk,x,y))continue;
      const center=c*145+y*17+9+x;
      indices.push(center,center-9,center+8,center,center-8,center-9,center,center+9,center-8,center,center+8,center+9);
    }
    chunk.indexEnd=indices.length;
  }
  const liquids=liquidBlocks.flatMap(block=>parseMH2O(buffer,block.base,block.size,chunks,liquidTypes));
  return {positions,indices:new Uint32Array(indices),chunks,liquids};
}
function isHole(c,x,y){return c.flags&0x10000?Boolean((c.holesHigh[y]>>x)&1):Boolean(c.holesLow&(1<<(Math.floor(x/2)+Math.floor(y/2)*4)));}
export function areaAt(tile,x,z){const chunk=tile.chunks.find(c=>x<=c.east+.0001&&x>=c.east-CHUNK&&z<=c.north+.0001&&z>=c.north-CHUNK);return chunk?.areaId||0;}
function interp(px,py,a,b,c){const d=(b[1]-c[1])*(a[0]-c[0])+(c[0]-b[0])*(a[1]-c[1]);const u=((b[1]-c[1])*(px-c[0])+(c[0]-b[0])*(py-c[1]))/d;const w=((c[1]-a[1])*(px-c[0])+(a[0]-c[0])*(py-c[1]))/d;return u*a[2]+w*b[2]+(1-u-w)*c[2];}
export function heightAt(tile,x,z){
  for(const c of tile.chunks){
    if(x>c.east+0.0001||x<c.east-CHUNK||z>c.north+0.0001||z<c.north-CHUNK)continue;
    const u=(c.east-x)/UNIT,v=(c.north-z)/UNIT,col=Math.min(7,Math.floor(u)),row=Math.min(7,Math.floor(v));
    if(col<0||row<0||isHole(c,col,row))return null;
    const fx=u-col,fy=v-row,k=row*17+col,h=c.heights;
    const tl=[0,0,h[k]],tr=[1,0,h[k+1]],bl=[0,1,h[k+17]],br=[1,1,h[k+18]],mid=[.5,.5,h[k+9]];
    if(fy<=fx&&fy<=1-fx)return interp(fx,fy,tl,tr,mid);
    if(fx>=fy&&fx>=1-fy)return interp(fx,fy,tr,br,mid);
    if(fy>=fx&&fy>=1-fx)return interp(fx,fy,br,bl,mid);
    return interp(fx,fy,bl,tl,mid);
  }return null;
}
