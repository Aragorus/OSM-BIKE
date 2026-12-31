import {IndexedAssetStore} from './asset-cache.js?v=0.1.0-alpha.3-outland';

// Raw public provider responses, never generated geometry or GPX tracks.
// Globally addressed URLs allow different ride starts to share the same data.
const day=86400000,limit=512*1024*1024;
const age={terrain:90*day,satellite:180*day,osm:7*day,metadata:day,detail:7*day,ecologyRaster:180*day,ecologyJson:30*day};
const timeout=(promise,ms=2000)=>new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(Error('Map cache timeout')),ms);
  Promise.resolve(promise).then(v=>{clearTimeout(timer);resolve(v);},e=>{clearTimeout(timer);reject(e);});
});
export function mapExpiry(kind,headers,now=Date.now()){
  const cc=headers.get('cache-control')??'';
  if(/(?:^|,)\s*(?:no-store|no-cache|private)(?:[=,\s]|$)/i.test(cc))return now;
  const seconds=/\bmax-age\s*=\s*"?([0-9]+)/i.exec(cc);
  const remaining=seconds?Math.max(0,+seconds[1]-Number(headers.get('age')||0))*1000:Infinity;
  return now+Math.min(age[kind]??day,remaining);
}
export function validMapBody(kind,data){
  if(!data?.byteLength)return false;
  const b=new Uint8Array(data);
  if(kind==='terrain')return b.length>=20&&String.fromCharCode(...b.slice(0,4))==='RIFF'&&String.fromCharCode(...b.slice(8,12))==='WEBP'&&new DataView(data).getUint32(4,true)+8===b.length;
  if(kind==='satellite')return b.length>4&&b[0]===255&&b[1]===216&&b.at(-2)===255&&b.at(-1)===217;
  if(kind==='ecologyRaster')return b.length>20&&(b[0]===137&&b[1]===80&&b[2]===78&&b[3]===71||String.fromCharCode(...b.slice(0,4))==='Lerc'||String.fromCharCode(...b.slice(0,4))==='CntZ');
  if(kind==='ecologyJson'){try{const j=JSON.parse(new TextDecoder().decode(data));return Array.isArray(j.features)||Array.isArray(j.results);}catch{return false;}}
  if(kind==='metadata'||kind==='detail'){
    try{const json=JSON.parse(new TextDecoder().decode(data));return kind==='metadata'?Array.isArray(json.tiles):Array.isArray(json.elements)&&!json.remark;}catch{return false;}
  }
  // An MVT tile is a protobuf sequence of length-delimited layer fields.
  return kind==='osm'&&b[0]===26;
}
export class MapDataCache{
  constructor(store=new IndexedAssetStore(globalThis.indexedDB,'wowbike-map-data-v1'),now=Date.now){
    this.store=store;this.now=now;this.opening=null;this.available=undefined;
  }
  async open(){
    if(!this.opening)this.opening=Promise.resolve().then(()=>this.store.open()).then(t=>{this.available=true;return t;},()=>{this.available=false;return null;});
    try{return await timeout(this.opening);}catch{return null;}
  }
  async read(kind,url,decode=false){
    if(!await this.open())return null;
    const key=kind+'|'+url;
    try{
      const {entry,generation}=await timeout(this.store.read(key));
      return {key,generation,entry:entry?.expires>this.now()&&(decode||validMapBody(kind,entry.data))?entry:null};
    }catch{return null;}
  }
  async save(ticket,kind,response,data,decoded=false){
    if(!ticket||response.status!==200||(!decoded&&!validMapBody(kind,data)))return;
    const now=this.now(),expires=mapExpiry(kind,response.headers,now);
    if(!(expires>now))return;
    try{await timeout(this.store.write(ticket.key,{data,type:response.headers.get('content-type')||'application/octet-stream',expires},limit,ticket.generation));}
    catch(e){if(e.name==='QuotaExceededError')try{const stats=await this.store.stats();await this.store.trim(Math.max(0,stats.bytes-data.byteLength*2-16*1024*1024));}catch{}}
  }
  async clear(){if(await this.open())await this.store.clear();}
}
export const mapDataCache=new MapDataCache();
const categories={terrain:'terrain',satellite:'satellite',osm:'osm',metadata:'osm',detail:'osm',ecologyRaster:'osm',ecologyJson:'osm'};
export function mapProgressText(s){
  if(!s||!s.requested)return 'Waiting';
  const parts=[];
  if(s.cached)parts.push(s.cached+' cached');
  if(s.downloaded)parts.push(s.downloaded+' downloaded');
  if(s.pending)parts.push(s.pending+' loading');
  if(s.unavailable)parts.push(s.unavailable+' unavailable');
  return parts.join(' · ')||'Waiting';
}
export class MapDataLoader{
  constructor(onChange=()=>{},cache=mapDataCache,fetcher=(...args)=>fetch(...args)){
    this.onChange=onChange;this.cache=cache;this.fetcher=fetcher;
    this.stats=Object.fromEntries(['osm','terrain','satellite'].map(k=>[k,{requested:0,pending:0,cached:0,downloaded:0,unavailable:0}]));
  }
  emit(){this.onChange(this.stats,this.cache.available);}
  async fetch(kind,url,options={},decode,cacheOnly=false){
    const s=this.stats[categories[kind]],signal=options.signal;
    if(!cacheOnly){s.requested++;s.pending++;this.emit();}
    try{
      signal?.throwIfAborted();
      // Large detail responses are validated and decoded once, inside the
      // street worker. A damaged cache entry falls through to the network.
      const ticket=await this.cache.read(kind,url,!!decode);
      signal?.throwIfAborted();
      if(ticket?.entry){
        if(!decode){s.cached++;return new Response(ticket.entry.data,{headers:{'content-type':ticket.entry.type}});}
        try{
          const detail=await decode(ticket.entry.data);
          signal?.throwIfAborted();if(cacheOnly)s.requested++;s.cached++;
          return {ok:true,detail};
        }catch{signal?.throwIfAborted();}
      }
      if(cacheOnly)return null;
      const response=await this.fetcher(url,options);
      if(!response.ok||response.status===204){s.unavailable++;return response;}
      const data=await response.arrayBuffer();
      signal?.throwIfAborted();
      const detail=decode?await decode(data):null;
      signal?.throwIfAborted();
      if(kind==='detail'&&!decode&&!validMapBody(kind,data))throw Error('Overpass returned an invalid or incomplete response');
      s.downloaded++;
      await this.cache.save(ticket,kind,response,data,!!decode);
      if(decode)return {ok:true,detail};
      return new Response(data,{status:response.status,statusText:response.statusText,headers:response.headers});
    }catch(error){if(!cacheOnly&&(!signal?.aborted||signal.reason?.name==='TimeoutError'))s.unavailable++;throw error;}
    finally{if(!cacheOnly)s.pending--;this.emit();}
  }
}
