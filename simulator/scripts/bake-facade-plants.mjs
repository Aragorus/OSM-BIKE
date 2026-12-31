import {bakeExtra} from './proctree-runtime-bake.mjs';
import {writeFileSync,mkdirSync} from 'node:fs';
import {deflateSync} from 'node:zlib';
// Lossless PNG encoding of the existing ProcThreeTree baker's RGBA output.
const crc=b=>{let c=0xffffffff;for(const x of b){c^=x;for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?0xedb88320:0);}return (c^0xffffffff)>>>0;};
function chunk(name,data){const header=Buffer.alloc(8);header.writeUInt32BE(data.length);header.write(name,4);const sum=Buffer.alloc(4);sum.writeUInt32BE(crc(Buffer.concat([header.subarray(4),data])));return Buffer.concat([header,data,sum]);}
const out=new URL('../.local/facade-bakes/',import.meta.url);mkdirSync(out,{recursive:true});
for(const [id,name] of [['proc-ivy-wall','English Ivy'],['proc-wisteria-wall','Japanese Wisteria'],['proc-petunia-white','White Petunia'],['proc-petunia-violet','Violet Petunia'],['proc-petunia-red','Red Petunia']]){
 const a=bakeExtra(name,'panel'),s=128,rgba=new Uint8Array(a.rgba);
 const w=Math.max(16,Math.min(256,Math.round(a.width*s))),h=s,rows=Buffer.alloc(h*(w*4+1));
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=4*(y*s+Math.min(s-1,Math.floor(x*s/w)));rows.set(rgba.subarray(i,i+4),y*(w*4+1)+1+x*4);}
 const hdr=Buffer.alloc(13);hdr.writeUInt32BE(w);hdr.writeUInt32BE(h,4);hdr[8]=8;hdr[9]=6;
 writeFileSync(new URL(id+'.png',out),Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',hdr),chunk('IDAT',deflateSync(rows)),chunk('IEND',Buffer.alloc(0))]));
 console.log(id,name,w,h);
}
