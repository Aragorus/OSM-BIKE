// Missing detail is not sea level. Reconstruct the absent quadrant from
// the next available DEM, in metres (never interpolate packed RGB bytes).
export function elevationSource(read){
  const cache=new Map();
  async function resolve(z,x,y){
    let raster;
    try{raster=await read(z,x,y);}
    catch(error){if(error.name==='AbortError'||z<=10)throw error;raster=null;}
    if(raster)return raster;
    if(z<=10)throw Error('Elevation coverage unavailable for this map tile.');
    const parent=await load(z-1,Math.floor(x/2),Math.floor(y/2));
    const out=new Float32Array(512*512);
    for(let j=0;j<512;j++){
      const v=Math.max(0,Math.min(511,(y&1)*256+j*.5-.25));
      const b=Math.min(510,Math.floor(v)),r=v-b;
      for(let i=0;i<512;i++){
        const u=Math.max(0,Math.min(511,(x&1)*256+i*.5-.25));
        const a=Math.min(510,Math.floor(u)),t=u-a,k=b*512+a;
        out[j*512+i]=(1-r)*((1-t)*parent[k]+t*parent[k+1])+r*((1-t)*parent[k+512]+t*parent[k+513]);
      }
    }
    return out;
  }
  function load(z,x,y){
    const key=z+'/'+x+'/'+y;
    let pending=cache.get(key);
    if(pending)cache.delete(key);
    else pending=resolve(z,x,y).catch(e=>{cache.delete(key);throw e;});
    cache.set(key,pending);
    if(cache.size>48)cache.delete(cache.keys().next().value);
    return pending;
  }
  return load;
}
