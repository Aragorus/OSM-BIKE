import {vegetation} from './satellite.js?v=regional-landscape1';
import {naipDetail} from './imagery-harmonize.js';

export const regionalCredits={naip:'USDA NAIP / USGS',ign:'© IGN BD ORTHO',pnoa:'© IGN/CNIG España – PNOA',geodanmark:'GeoDanmark / Klimadatastyrelsen'};
const inside=(lat,lon,s,w,n,e)=>lat>=s&&lat<=n&&lon>=w&&lon<=e;
// Approximate coverage envelopes, not political boundaries. Blank imagery and
// incomplete edge tiles are rejected/fill from Sentinel, not painted white.
export function regionalCandidates(lat,lon){
  const out=[];
  if(inside(lat,lon,24,-125,49.5,-66))out.push('naip');
  if(inside(lat,lon,54.4,8,58,15.4))out.push('geodanmark');
  const es=inside(lat,lon,35.8,-10,43.9,4.5)||inside(lat,lon,27.5,-18.5,29.5,-13);
  const fr=inside(lat,lon,41,-5.5,51.5,9.7);
  if(es&&fr)out.push(...(lat>=43?'ign pnoa':'pnoa ign').split(' '));
  else if(es)out.push('pnoa');else if(fr)out.push('ign');
  return out;
}
export function imageZoom(lat,pixels=256){
  return Math.max(12,Math.min(18,Math.round(Math.log2(40075016.68557849*Math.cos(lat*Math.PI/180)/pixels))));
}
const world=20037508.342789244;
export function tileBbox(z,x,y){
  const s=2*world/2**z;
  return [-world+x*s,world-(y+1)*s,-world+(x+1)*s,world-y*s].map(a=>a.toFixed(5)).join(',');
}
export function regionalURL(id,z,x,y){
  const wmts='SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&';
  const tile='&TILEMATRIX='+z+'&TILEROW='+y+'&TILECOL='+x+'&FORMAT=image/jpeg';
  if(id==='ign')return 'https://data.geopf.fr/wmts?'+wmts+'LAYER=ORTHOIMAGERY.ORTHOPHOTOS&STYLE=normal&TILEMATRIXSET=PM'+tile;
  if(id==='pnoa')return 'https://www.ign.es/wmts/pnoa-ma?'+wmts+'LAYER=OI.OrthoimageCoverage&STYLE=default&TILEMATRIXSET=GoogleMapsCompatible'+tile;
  if(id==='naip')return 'https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPImagery/ImageServer/exportImage?bbox='+tileBbox(z,x,y)+'&bboxSR=3857&imageSR=3857&size=512,512&format=jpg&f=image';
  if(id==='geodanmark')return './regional-imagery.php?z='+z+'&x='+x+'&y='+y;
  throw Error('Unsupported imagery provider');
}
const side=514;
export function validPixel(r,g,b,a){return a>128&&r+g+b>=24&&r+g+b<750;}
export function validImage(pixels){
  let lo=765,hi=0,valid=0;
  for(let k=0;k<pixels.length;k+=4*31){
    const r=pixels[k],g=pixels[k+1],b=pixels[k+2],a=pixels[k+3];
    if(!validPixel(r,g,b,a))continue;
    valid++;const sum=r+g+b;lo=Math.min(lo,sum);hi=Math.max(hi,sum);
  }
  return valid>10&&hi-lo>9;
}
const clamp01=v=>Math.max(0,Math.min(1,v));
export function regionalEdgeWeight(x,y){
  const t=clamp01(Math.min(x-1,y-1,512-x,512-y)/36);
  return t*t*(3-2*t);
}
function coarseSample(base,x,y,out){
  if(!base)return false;
  const u=Math.max(0,Math.min(65,(x-.5)/8+.5)),v=Math.max(0,Math.min(65,(y-.5)/8+.5)),i=Math.floor(u),j=Math.floor(v);
  let r=0,g=0,b=0,w=0;
  for(let dy=0;dy<=1;dy++)for(let dx=0;dx<=1;dx++){
    const k=4*(Math.min(65,j+dy)*66+Math.min(65,i+dx));
    if(!base[k+3])continue;
    const a=(1-Math.abs(u-i-dx))*(1-Math.abs(v-j-dy));
    r+=base[k]*a;g+=base[k+1]*a;b+=base[k+2]*a;w+=a;
  }
  if(w<.5)return false;
  out[0]=r/w;out[1]=g/w;out[2]=b/w;return true;
}
// Sample the registered NAIP mosaic at the same 66x66 centres as EOX,
 // then smooth those cells over about 38m. Averaging valid pixels only
 // prevents missing pixels from pulling the local contrast towards black.
 export function regionalLowpass(raw){
   const sum=new Float32Array(66*66*4),out=new Float32Array(sum.length);
   for(let y=0;y<66;y++)for(let x=0;x<66;x++){
     const a=4*(y*66+x);
     for(let j=0;j<8;j++)for(let i=0;i<8;i++){
       const u=Math.max(0,Math.min(513,(x-1)*8+i+1)),v=Math.max(0,Math.min(513,(y-1)*8+j+1)),k=4*(v*side+u);
       if(!validPixel(raw[k],raw[k+1],raw[k+2],raw[k+3]))continue;
       sum[a]+=raw[k];sum[a+1]+=raw[k+1];sum[a+2]+=raw[k+2];sum[a+3]++;
     }
   }
   for(let y=0;y<66;y++)for(let x=0;x<66;x++){
     let r=0,g=0,b=0,n=0;
     for(let j=Math.max(0,y-2);j<=Math.min(65,y+2);j++)for(let i=Math.max(0,x-2);i<=Math.min(65,x+2);i++){
       const k=4*(j*66+i);r+=sum[k];g+=sum[k+1];b+=sum[k+2];n+=sum[k+3];
     }
     if(n){const k=4*(y*66+x);out[k]=r/n;out[k+1]=g/n;out[k+2]=b/n;out[k+3]=1;}
   }
   return out;
 }
 // The source mosaic has standard RGBA. Keep 66x66 for the CPU vegetation
// pipeline, and a 514x514 bordered photo for the terrain shader/minimap.
export async function encodeRegional(raw,base,id,resolution,signal){
  const detailRGB=new Uint8Array(raw.length),rgb=new Uint8Array(66*66*4);
  const forest=new Float32Array(4096).fill(-1),green=new Float32Array(4096).fill(-1);
  const anchored=id==='naip';
  if(anchored&&!base?.rgb)return null;
  const lowpass=anchored?regionalLowpass(raw):null;
  let count=0;const fallback=[0,0,0],low=[0,0,0],matched=[0,0,0];
  for(let y=0;y<side;y++){
    if(y%64===0){await new Promise(r=>setTimeout(r,0));signal?.throwIfAborted();}
    for(let x=0;x<side;x++){
      const k=(y*side+x)*4;let r=raw[k],g=raw[k+1],b=raw[k+2];
      const valid=validPixel(r,g,b,raw[k+3]);
      const edge=regionalEdgeWeight(x,y);
      if(anchored){
        // Never paint a raw NAIP square over an unmatched reference.
        if(!coarseSample(base.rgb,x,y,fallback))continue;
        if(valid&&coarseSample(lowpass,x,y,low)){count++;naipDetail(r,g,b,low,fallback,matched,edge);[r,g,b]=matched;}
        else [r,g,b]=fallback;
      }else{
      if(valid)count++;
      if((!valid||edge<1)&&coarseSample(base?.rgb,x,y,fallback)){
        const weight=valid?edge:0;
        r=fallback[0]+(r-fallback[0])*weight;
        g=fallback[1]+(g-fallback[1])*weight;
        b=fallback[2]+(b-fallback[2])*weight;
      }else if(!valid)continue;
      }
      detailRGB[k]=r;detailRGB[k+1]=g;detailRGB[k+2]=b;
      detailRGB[k+3]=1+254*vegetation(r,g,b)[0];
    }
  }
  if(count<side*side*.08)return null;
  for(let y=0;y<66;y++)for(let x=0;x<66;x++){
    let r=0,g=0,b=0,n=0;
    for(let j=0;j<8;j++)for(let i=0;i<8;i++){
      const u=Math.max(0,Math.min(513,(x-1)*8+i+1)),v=Math.max(0,Math.min(513,(y-1)*8+j+1)),k=(v*side+u)*4;
      if(!detailRGB[k+3])continue;r+=detailRGB[k];g+=detailRGB[k+1];b+=detailRGB[k+2];n++;
    }
    if(!n)continue;r/=n;g/=n;b/=n;
    const [presence,canopy]=vegetation(r,g,b);
    rgb.set([r,g,b,1+254*presence],(y*66+x)*4);
    if(x>0&&x<65&&y>0&&y<65){green[(y-1)*64+x-1]=presence;forest[(y-1)*64+x-1]=canopy;}
  }
  return {rgb,green,forest,detailRGB,provider:id,resolution};
}

export function regionalTileSource(signal,loader){
  const cache=new Map(),queue=[];let active=0,backgroundActive=0,dkConfig;
  function pump(){
    while(active<3&&queue.length){
      const index=queue.findIndex(j=>!j.background||backgroundActive<1);
      if(index<0)break;
      const [job]=queue.splice(index,1);active++;if(job.background)backgroundActive++;
      Promise.resolve().then(job.run).then(job.resolve,job.reject).finally(()=>{active--;if(job.background)backgroundActive--;pump();});
    }
  }
  async function configured(){
    if(!dkConfig)dkConfig=fetch('./regional-imagery.php?config=1',{signal:AbortSignal.any([signal,AbortSignal.timeout(4000)])}).then(r=>r.ok?r.json():null).then(c=>!!c?.geodanmark,()=>false);
    return dkConfig;
  }
  function load(id,z,x,y,pixels,background=false,requestSignal=signal){
    const n=2**z;x=(x%n+n)%n;
    const key=[id,z,x,y].join('/');
    const prev=cache.get(key);
    if(prev&&(!prev.retryAt||prev.retryAt>Date.now()))return prev.promise;
    const entry={};cache.set(key,entry);
    const task=()=>new Promise((resolve,reject)=>{const job={resolve,reject,background,run:async()=>{
      signal.throwIfAborted();requestSignal.throwIfAborted();
      const response=await loader.fetch('satellite',regionalURL(id,z,x,y),{signal:AbortSignal.any([signal,requestSignal,AbortSignal.timeout(9000)]),credentials:'omit',priority:'low'});
      if(!response.ok)return null;
      const bitmap=await createImageBitmap(await response.blob());
      try{
        const canvas=new OffscreenCanvas(pixels,pixels),ctx=canvas.getContext('2d',{willReadFrequently:true});
        ctx.drawImage(bitmap,0,0,pixels,pixels);
        return validImage(ctx.getImageData(0,0,pixels,pixels).data)?canvas:null;
      }finally{bitmap.close();}
    }};if(background)queue.push(job);else queue.unshift(job);pump();});
    entry.promise=task().catch(()=>null).then(result=>{
      entry.settled=true;if(!result)entry.retryAt=Date.now()+60000;
      for(const [k,v] of cache){if(cache.size<=36)break;if(v.settled&&v!==entry)cache.delete(k);}
      return result;
    });
    return entry.promise;
  }
  return {load,configured};
}
export function regionalSource(frame,signal,loader,source=regionalTileSource(signal,loader)){
  const {load,configured}=source;
  return async(east,north,size,base)=>{
    const [lat,lon]=frame.inverse(east-size/2,north-size/2);
    for(const id of regionalCandidates(lat,lon)){
      signal.throwIfAborted();
      if(id==='geodanmark'&&!await configured())continue;
      const pixels=id==='naip'?512:256,z=imageZoom(lat,pixels),tiles=frame.tiles(z),[u,v]=tiles.at(east,north),span=size/tiles.span;
      const pad=span/512/2+span/512; // one pixel border plus interpolation
      const x0=Math.floor(u-pad),y0=Math.floor(v-pad),x1=Math.floor(u+span+pad),y1=Math.floor(v+span+pad);
      const canvas=new OffscreenCanvas((x1-x0+1)*pixels,(y1-y0+1)*pixels),ctx=canvas.getContext('2d');
      const jobs=[];
      for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
        if(y<0||y>=tiles.n)continue;
        jobs.push(load(id,z,x,y,pixels).then(image=>{if(image)ctx.drawImage(image,(x-x0)*pixels,(y-y0)*pixels);return !!image;}));
      }
      if(!(await Promise.all(jobs)).some(Boolean))continue;
      signal.throwIfAborted();
      const sample=new OffscreenCanvas(side,side),s=sample.getContext('2d',{willReadFrequently:true});
      const width=span*pixels,step=width/512;
      s.drawImage(canvas,(u-x0)*pixels-step,(v-y0)*pixels-step,width+2*step,width+2*step,0,0,side,side);
      const reference=await base(id);
      signal.throwIfAborted();
      const photo=await encodeRegional(s.getImageData(0,0,side,side).data,reference,id,tiles.span/pixels,signal);
      if(photo)return photo;
    }
    return null;
  };
}
