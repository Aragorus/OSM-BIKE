import {MapDataLoader} from './map-data-cache.js?v=regional-landscape1';
// Sentinel-2 cloudless 2016 by EOX IT Services GmbH, modified Copernicus
// Sentinel data 2016 & 2017. CC BY 4.0. The two navigation displays reuse the same decoded tiles.
const clamp=x=>Math.max(0,Math.min(1,x));
export function vegetation(r,g,b){
  const light=(.3*r+.55*g+.15*b)/255;
  // Suppress blue water, cloud, deep shadow and reddish bare ground.
  const excess=(2*g-r-b)/(r+2*g+b+24);
  const green=clamp((excess-.006)*9)*clamp((g-r+13)/15)*clamp((g-b+3)/12)*clamp((light-.04)*14);
  const canopy=green*clamp((.59-light)*3.2);
  return [green,canopy];
}

export function satelliteSource(frame,signal,loader=new MapDataLoader()){
  const tiles=frame.tiles(13),cache=new Map(),overview=new Map();let navActive=0;
  async function load(x,y,zoom=13,priority='auto'){
    const n=2**zoom,u=(x%n+n)%n;
    const url='https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/'+zoom+'/'+y+'/'+u+'.jpg';
    const response=await loader.fetch('satellite',url,{credentials:'omit',priority,signal:AbortSignal.any([signal,AbortSignal.timeout(12000)])});
    if(!response.ok)throw Error('Satellite tile HTTP '+response.status);
    const bitmap=await createImageBitmap(await response.blob());
    const ctx=new OffscreenCanvas(256,256).getContext('2d',{willReadFrequently:true});
    ctx.drawImage(bitmap,0,0,256,256);bitmap.close();
    return ctx.getImageData(0,0,256,256).data;
  }
  // A single shared retry per source image, not per terrain chunk. All tiles
  // awaiting this image improve together when the delayed response arrives.
  function waitRetry(ms){return new Promise((resolve,reject)=>{
    signal.throwIfAborted();
    const stop=()=>{clearTimeout(timer);reject(signal.reason);};
    const timer=setTimeout(()=>{signal.removeEventListener('abort',stop);resolve();},ms);
    signal.addEventListener('abort',stop,{once:true});
  });}
  async function loadWithRetry(x,y){
    try{return await load(x,y);}catch(first){
      signal.throwIfAborted();await waitRetry(2500);
      try{return await load(x,y);}catch(error){
        if(!signal.aborted)console.warn('Satellite imagery unavailable after retry:',error.message);
        throw error;
      }
    }
  }
  const sample=async(east,north,size)=>{
    const [u,v]=tiles.at(east,north),span=size/tiles.span;
    const data=new Map(),jobs=[];
    for(let y=Math.floor(v-.01);y<=v+span+.01;y++)for(let x=Math.floor(u-.01);x<=u+span+.01;x++){
      const key=(x%tiles.n+tiles.n)%tiles.n+'/'+y;
      if(!cache.has(key)){
        const pending=loadWithRetry(x,y).catch(()=>{
          if(!signal.aborted)setTimeout(()=>{if(cache.get(key)===pending)cache.delete(key);},30000);
          return null;
        });
        pending.then(pixels=>{pending.pixels=pixels;pending.settled=true;
          // Pending images must stay deduplicated until the retry resolves.
          if(cache.size>36)for(const [k,value] of cache){if(cache.size<=36)break;if(value.settled&&k!==key)cache.delete(k);}
        });
        cache.set(key,pending);
      }
      jobs.push(cache.get(key).then(p=>data.set(x+'/'+y,p)));
    }
    await Promise.all(jobs);
    signal.throwIfAborted();
    if(!Array.from(data.values()).some(Boolean))return null;
    const rgb=new Uint8Array(66*66*4),forest=new Float32Array(4096).fill(-1),green=new Float32Array(4096).fill(-1);
    for(let j=-1;j<=64;j++)for(let i=-1;i<=64;i++){
      const a=(u+(i+.5)*span/64)*256-.5,b=(v+(j+.5)*span/64)*256-.5;
      const x=Math.floor(a),y=Math.floor(b);
      let r=0,g=0,blue=0,sum=0;
      for(let m=y;m<=y+1;m++)for(let n=x;n<=x+1;n++){
        const p=data.get(Math.floor(n/256)+'/'+Math.floor(m/256));
        if(!p)continue;
        const w=(1-Math.abs(a-n))*(1-Math.abs(b-m)),k=4*((m&255)*256+(n&255));
        r+=p[k]*w;g+=p[k+1]*w;blue+=p[k+2]*w;sum+=w;
      }
      if(sum<.95||r+g+blue<24||r+g+blue>=750)continue;
      const [presence,canopy]=vegetation(r,g,blue);
      rgb.set([r,g,blue,1+254*presence],((j+1)*66+i+1)*4);
      if(i>=0&&i<64&&j>=0&&j<64){green[j*64+i]=presence;forest[j*64+i]=canopy;}
    }
    return {rgb,green,forest,resolution:tiles.span/256};
  };
  // Zoomed-out navigation reuses terrain imagery or requests only the few
  // coarse satellite tiles on screen, never a new DEM or vector chunk.
  sample.raster=(x,y,zoom=13,request=false)=>{
    if(signal.aborted)return null;
    const n=2**zoom,u=(x%n+n)%n,key=u+'/'+y;
    if(zoom===13&&cache.has(key))return cache.get(key)?.pixels;
    const navKey=zoom+'/'+key,entry=overview.get(navKey);
    if(entry){
      if(entry.retryAt&&Date.now()>=entry.retryAt)overview.delete(navKey);
      else return entry.pixels;
    }
    if(!request||navActive>=2||zoom<7||zoom>13||y<0||y>=n)return null;
    const pending={};overview.set(navKey,pending);navActive++;
    load(u,y,zoom,'low').then(p=>{pending.pixels=p;},()=>{pending.retryAt=Date.now()+30000;}).finally(()=>{
      navActive--;while(overview.size>24)overview.delete(overview.keys().next().value);
    });
    return null;
  };
  return sample;
}
