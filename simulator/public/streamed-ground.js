import {assetCache} from './asset-cache.js?v=0.1.0-alpha.3-outland';
import {decodeAsset} from './asset-decode.js?v=ride-balance1';

// Shader order is significant. Build IDs are pinned to the original material set.
export const groundCatalog=[
  ['foliage',895581,512],['asphalt',5760446,1024],
  ['grass',187332,256],['light grass',187338,256],['woodland',189024,256],
  ['dirt',187350,256],['stone',187633,256],['cliff',187542,256],
  ['sand',187613,256],['crops',187538,256]
].map(([name,id,size],i)=>({name,id,size,build:i<2?'1.60.1.70862':'3.4.3.54261'}));

export async function fetchGroundTexture({name,id,size,build},signal,cache=assetCache,request=fetch){
  const key='ground/'+build+'/'+id;
  const ticket=await cache.read(key);
  const decode=async bytes=>{
    const image=await decodeAsset('blp',[bytes],{signal});
    if(image.width!==size||image.height!==size)throw Error('Incorrect '+name+' dimensions');
    return image;
  };
  if(ticket?.entry){
    try{return await decode(ticket.entry.data);}
    catch{signal.throwIfAborted();}
  }
  signal.throwIfAborted();
  const response=await request('https://wago.tools/api/casc/'+id+'?version='+build,{
    signal:AbortSignal.any([signal,AbortSignal.timeout(10000)]),credentials:'omit'
  });
  if(!response.ok)throw Error(name+' texture HTTP '+response.status);
  const bytes=await response.arrayBuffer();
  // Decoding transfers its input to a worker. Cache the original only after
  // a successful decode, so an error page can never replace a good texture.
  const image=await decode(bytes.slice(0));
  cache.downloaded();
  await cache.save(ticket,response,bytes);
  return image;
}

export async function streamedGround(signal){
  const layers=[];
  let next=0;
  async function worker(){
    while(next<groundCatalog.length){
      const i=next++;
      try{layers[i]=await fetchGroundTexture(groundCatalog[i],signal);}
      catch(error){
        signal.throwIfAborted();
        console.warn('Ground texture unavailable',groundCatalog[i].name,error);
      }
    }
  }
  await Promise.all([worker(),worker(),worker()]);
  // Prefer a related streamed layer during a partial provider outage.
  // Leave navigation and the terrain usable even when the asset server is down.
  const substitutes=[-1,-1,3,2,2,6,7,6,5,3];
  const colors=[[54,88,40],[38,37,37],[85,106,52],[108,120,59],[68,80,40],
    [125,110,86],[134,129,120],[99,96,88],[187,167,122],[110,119,51]];
  return groundCatalog.map(({size},i)=>{
    if(layers[i])return layers[i];
    if(layers[substitutes[i]])return layers[substitutes[i]];
    const data=new Uint8Array(size*size*4),rgba=[...colors[i],255];
    for(let k=0;k<data.length;k+=4)data.set(rgba,k);
    return {width:size,height:size,data};
  });
}
