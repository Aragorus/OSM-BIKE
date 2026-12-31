import {serverFetch} from './server-connection.js?v=0.1.0-alpha.3-outland';
// Leave browser/PHP connection capacity for the once-per-second rider updates.
// Hold the slot until the entire response body arrives, not just its headers.
import {assetCache,validAssetBody} from './asset-cache.js?v=0.1.0-alpha.3-outland';
import {AssetSources,continentAssetRequest} from './asset-sources.js?v=0.1.0-alpha.3-outland';
export {assetCache};
const sources=new AssetSources(import.meta.url.startsWith('file:')?'https://wowbike.test/':new URL('./',import.meta.url).href);
export const configureAssetSources=manifest=>{sources.configure(manifest);if(manifest.edition==='forever'&&Array.isArray(manifest.tiles))assetCache.configure(manifest.build);assetCache.configureCreatures(manifest);};
export const configureContinentSource=(mapId,build,revision,files,options)=>sources.configurePack(mapId,build,revision,files,options);
export const ASSET_CONCURRENCY=2;
let active=0,cooldownUntil=0;const waiting=[];
function pump(){while(active<ASSET_CONCURRENCY&&waiting.length){const job=waiting.shift();job.signal?.removeEventListener('abort',job.abort);if(job.signal?.aborted){job.reject(job.signal.reason);continue;}active++;let released=false;job.resolve(()=>{if(released)return;released=true;active--;pump();});}}
export function assetPriority(input){const u=new URL(input,globalThis.location?.href||'https://wowbike.test/');return (/^\/api\/terrain\//.test(u.searchParams.get('path')||u.pathname)||continentAssetRequest(u)?.kind==='terrain')?10:0;}
function acquire(signal,priority){return new Promise((resolve,reject)=>{const job={resolve,reject,signal,priority};job.abort=()=>{const i=waiting.indexOf(job);if(i>=0)waiting.splice(i,1);reject(signal.reason);};if(signal?.aborted){reject(signal.reason);return;}signal?.addEventListener('abort',job.abort,{once:true});waiting.push(job);waiting.sort((a,b)=>b.priority-a.priority);pump();});}
export function networkAssetUrl(input,key){if(!key)return input;const separator=String(input).includes('?')?'&':'?';return input+separator+'asset='+encodeURIComponent(key);}
export function assetRetryDelay(response,attempt){const seconds=Number(response?.headers?.get('retry-after'));return Math.min(30000,Math.max(Number.isFinite(seconds)&&seconds>0?seconds*1000:0,1000*2**attempt));}
function waitForAsset(ms,signal){return new Promise((resolve,reject)=>{const stop=()=>{clearTimeout(timer);signal?.removeEventListener('abort',stop);reject(signal.reason||new DOMException('Aborted','AbortError'));};const timer=setTimeout(()=>{signal?.removeEventListener('abort',stop);resolve();},ms);signal?.addEventListener('abort',stop,{once:true});if(signal?.aborted)stop();});}
// Resolve disk hits before requesting a network slot. Only successful, recognized
// public assets are saved; live rider requests never pass through this cache.
export async function fetchAsset(url,signal){
  if(url.startsWith('/api/'))url='./relay.php?path='+encodeURIComponent(url);
  signal?.throwIfAborted();const ticket=await assetCache.read(assetCache.key(url));signal?.throwIfAborted();
  if(ticket?.entry)return new Response(ticket.entry.data,{headers:{'Content-Type':ticket.entry.type,'X-WoWBike-Cache':'hit'}});
  const {response,bytes}=await fetchNetwork(url,signal);signal?.throwIfAborted();
  if(response.status===200){if(ticket)assetCache.downloaded();await assetCache.save(ticket,response,bytes);}
  signal?.throwIfAborted();
  return response;
}
async function fetchNetwork(url,signal){
  const packAsset=continentAssetRequest(new URL(url,globalThis.location?.href||'https://wowbike.test/'));
  for(let attempt=0;attempt<3;attempt++){
    signal?.throwIfAborted();if(Date.now()<cooldownUntil)await waitForAsset(cooldownUntil-Date.now(),signal);let response,bytes;const release=await acquire(signal,assetPriority(url));
    try{const candidates=sources.candidates(url);if(!candidates.length)throw Error('Asset is outside the configured direct source');for(const candidate of candidates){
      const controller=new AbortController(),stop=()=>controller.abort(signal.reason),timer=setTimeout(()=>controller.abort(new DOMException('Asset download timed out','TimeoutError')),30000);signal?.addEventListener('abort',stop,{once:true});
      try{
        signal?.throwIfAborted();
        const isLocal=candidate===url;
        const fetcher=/^(?:\.\/)?relay\.php(?:\?|$)/.test(candidate)?serverFetch:fetch;
        const requestUrl=isLocal?networkAssetUrl(candidate,assetCache.key(url)):candidate;
        const upstream=await fetcher(requestUrl,{
          cache:'default',signal:controller.signal,priority:'low',
          credentials:candidate.startsWith('https://wago.tools/')?'omit':'same-origin'
        });
        bytes=await upstream.arrayBuffer();
        if(packAsset&&upstream.ok&&!validAssetBody(packAsset.path,bytes))throw Error('Invalid continent asset response');
        if(upstream.status===429)cooldownUntil=Math.max(cooldownUntil,Date.now()+assetRetryDelay(upstream,2));
        signal?.throwIfAborted();
        const headers=new Headers(upstream.headers);
        headers.delete('content-encoding');
        headers.delete('content-length');
        headers.set('X-WoWBike-Source',isLocal?'relay':'direct');
        const body=[204,205,304].includes(upstream.status)?null:bytes;
        response=new Response(body,{status:upstream.status,statusText:upstream.statusText,headers});
        const packRequestRejected=packAsset&&upstream.status>=400&&upstream.status<500;
        if(upstream.ok||isLocal||packRequestRejected)break;
      }
      catch(error){signal?.throwIfAborted();if(candidate===url||candidates.length===1)throw error;}
      finally{clearTimeout(timer);signal?.removeEventListener('abort',stop);}
    }}
    catch(error){if(error.name==='AbortError'||attempt===2)throw error;}
    finally{release();}
    if(response&&(![429,502,503,504].includes(response.status)||attempt===2))return{response,bytes};
    await response?.body?.cancel();
    await waitForAsset(assetRetryDelay(response,attempt),signal);
  }
}
