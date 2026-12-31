import {continentAssetRequest,validAssetVersion} from './asset-sources.js?v=0.1.0-alpha.3-outland';

// Only public game assets live here. Rider names, sessions and presence never do.
const DATABASE='wowbike-assets-v1',DEFAULT_LIMIT=4*1024*1024*1024;
const APP_VERSION=new URL(import.meta.url).searchParams.get('v')||'0.28.5-forever';
const initial=()=>({bytes:0,count:0,generation:0});
export const STORAGE_TIMEOUT_MS=10000;
const bounded=(promise,ms=STORAGE_TIMEOUT_MS)=>new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Browser storage timed out')),ms);Promise.resolve(promise).then(value=>{clearTimeout(timer);resolve(value);},error=>{clearTimeout(timer);reject(error);});});
const done=tx=>new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error||Error('Asset storage transaction aborted'));tx.onerror=()=>{};});

export class IndexedAssetStore{
  constructor(factory=globalThis.indexedDB,name=DATABASE){this.factory=factory;this.name=name;}
  async open(){
    if(!this.factory)throw Error('Browser storage is unavailable');
    this.db=await new Promise((resolve,reject)=>{let settled=false;const request=this.factory.open(this.name,1);request.onupgradeneeded=()=>{const db=request.result;db.createObjectStore('bodies');db.createObjectStore('entries',{keyPath:'key'}).createIndex('used','used');db.createObjectStore('state');};request.onsuccess=()=>{if(settled){request.result.close();return;}settled=true;resolve(request.result);};request.onerror=()=>{settled=true;reject(request.error);};request.onblocked=()=>{settled=true;reject(Error('Browser storage is busy in another tab'));};});
    this.db.onversionchange=()=>this.db.close();return this.stats();
  }
  async stats(){const tx=this.db.transaction('state'),finished=done(tx),r=tx.objectStore('state').get('totals');await finished;return r.result||initial();}
  async read(key){
    const tx=this.db.transaction(['bodies','entries','state'],'readonly'),finished=done(tx),body=tx.objectStore('bodies').get(key),state=tx.objectStore('state').get('totals'),entry=tx.objectStore('entries').get(key);
    await finished;
    const value=body.result,meta=entry.result;if(meta)this.touch(key);return{entry:value&&meta&&value.data?.byteLength===meta.bytes?value:null,...state.result||initial()};
  }
  touch(key){const tx=this.db.transaction('entries','readwrite'),finished=done(tx),entries=tx.objectStore('entries');entries.get(key).onsuccess=event=>{if(event.target.result)entries.put({...event.target.result,used:Date.now()});};void finished.catch(()=>{});}
  // All totals, replacements and LRU removals share one transaction, including
  // across tabs. A generation check prevents downloads refilling a cleared cache.
  async write(key,value,limit,generation){
    const size=value.data.byteLength;if(size>limit)return this.stats();
    const tx=this.db.transaction(['bodies','entries','state'],'readwrite'),finished=done(tx),entries=tx.objectStore('entries'),bodies=tx.objectStore('bodies'),state=tx.objectStore('state');let totals;
    state.get('totals').onsuccess=e=>{totals=e.target.result||initial();if(totals.generation!==generation)return;entries.get(key).onsuccess=e=>{const old=e.target.result;totals={...totals,bytes:totals.bytes+size-(old?.bytes||0),count:totals.count+(old?0:1)};bodies.put(value,key);entries.put({key,bytes:size,used:Date.now()});
      const prune=entries.index('used').openCursor();prune.onsuccess=e=>{const cursor=e.target.result;if(totals.bytes<=limit||!cursor){state.put(totals,'totals');return;}if(cursor.key!==undefined&&cursor.value.key!==key){totals.bytes-=cursor.value.bytes;totals.count--;bodies.delete(cursor.value.key);cursor.delete();}cursor.continue();};};};
    await finished;return totals||initial();
  }
  async trim(limit){const tx=this.db.transaction(['bodies','entries','state'],'readwrite'),finished=done(tx),state=tx.objectStore('state');let totals;state.get('totals').onsuccess=e=>{totals=e.target.result||initial();const cursor=tx.objectStore('entries').index('used').openCursor();cursor.onsuccess=e=>{const c=e.target.result;if(totals.bytes<=limit||!c){state.put(totals,'totals');return;}totals.bytes-=c.value.bytes;totals.count--;tx.objectStore('bodies').delete(c.value.key);c.delete();c.continue();};};await finished;return totals;}
  async clear(){const tx=this.db.transaction(['bodies','entries','state'],'readwrite'),finished=done(tx);let totals;tx.objectStore('state').get('totals').onsuccess=e=>{totals={...initial(),generation:(e.target.result?.generation||0)+1};tx.objectStore('bodies').clear();tx.objectStore('entries').clear();tx.objectStore('state').put(totals,'totals');};await finished;return totals;}
}

export function assetCacheKey(input,{build,creatureBuild,creatureFiles,version=APP_VERSION,base='https://wowbike.test/'}={}){
  let url;try{url=new URL(input,base);}catch{return null;}if(url.origin!==new URL(base).origin)return null;
  const remotePack=continentAssetRequest(url);
  if(remotePack)return `continent-casc/${remotePack.build}/${remotePack.revision}${url.pathname}${remotePack.path}`;
  const localPack=/\/data\/continents\/\d+\/(?:assets\/\d+\.bin|overview\.webp)$/.test(url.pathname);
  const packBuild=url.searchParams.get('build'), revision=url.searchParams.get('revision');
  if(localPack&&[packBuild,revision].every(validAssetVersion))
    return `continent/${packBuild}/${revision}${url.pathname}`;
  let path=url.pathname;if(path.endsWith('/relay.php'))path=url.searchParams.get('path')||'';
  const creature=/^\/api\/creature\/(\d{1,10})$/.exec(path);if(creature){const file=creatureFiles?.[creature[1]];return creatureBuild&&file?`creature/${file.build||creatureBuild}${path}`:`app/${version}${path}`;}
  if(/^\/api\/(?:terrain|terrain-texture)\/\d+\/\d+$/.test(path))path=path.replace('/api/terrain/','/api/terrain/1/').replace('/api/terrain-texture/','/api/terrain-texture/1/');
  if(build&&/^\/api\/(?:terrain(?:-texture)?\/[01]\/\d{1,2}\/\d{1,2}|texture\/\d+|object\/\d+|mount\/\d+|audio\/\d+|minimap\/[01]\/\d{1,2}\/\d{1,2}|sky\/(?:clouds|sun|moon|stars|regional\/\d{1,10})|lighting\/(?:Light|LightParams|LightData|LightSkybox))$/.test(path))return`classic/${build}${path}`;
  const match=/\/(data\/(?:(?:(?:classic|objects|minimap|audio)-manifest|planner-artwork|map-labels)\.json|creatures\/(?:catalog|[01]-\d{1,2}-\d{1,2})\.json)|maps\/overview-[01]\.webp|models\/(?:pinarello-dogma-gr|thin-human-rider|npcs\/(?:rabbit|sheep|boar|gnoll|peasant))\.glb)$/.exec(path);
  return match?`app/${version}/${match[1]}`:null;
}
export function validAssetBody(key,data){
  if(!data?.byteLength)return false;const bytes=new Uint8Array(data),magic=String.fromCharCode(...bytes.subarray(0,4));
  if(key.endsWith('.json')){try{const m=JSON.parse(new TextDecoder().decode(data));return typeof m.build==='string'&&(typeof m.tiles==='object'||/\/creatures\/[01]-\d{1,2}-\d{1,2}\.json$/.test(key)&&typeof m.key==='string'&&Array.isArray(m.spawns)||key.endsWith('/map-labels.json')&&Array.isArray(m.regions)&&typeof m.areas==='object'||key.endsWith('/planner-artwork.json')&&m.atlasSize===2048&&m.overviews?.['0']==='overview-0.webp'&&m.overviews?.['1']==='overview-1.webp'||key.endsWith('/audio-manifest.json')&&typeof m.areas==='object'&&typeof m.kits==='object');}catch{return false;}}
  if(key.endsWith('.webp'))return data.byteLength>=20&&magic==='RIFF'&&String.fromCharCode(...bytes.subarray(8,12))==='WEBP'&&new DataView(data).getUint32(4,true)+8===data.byteLength;
  if(key.endsWith('.glb'))return data.byteLength>=12&&magic==='glTF'&&new DataView(data).getUint32(8,true)===data.byteLength;
  if(key.includes('/audio/'))return data.byteLength>=12&&(magic==='OggS'||magic.slice(0,3)==='ID3'||magic==='RIFF'&&String.fromCharCode(...bytes.subarray(8,12))==='WAVE'||bytes[0]===255&&(bytes[1]&224)===224);
  if(key.includes('/lighting/'))return new TextDecoder().decode(bytes.subarray(0,4096)).split('\n')[0].trim().split(',').includes('ID');
  if(key.includes('/terrain/'))return ['BLTE','REVM'].includes(magic)&&data.byteLength>=8;
  return data.byteLength>=8&&['BLTE','BLP2','REVM','MD21','SKIN','MVER'].includes(magic);
}

export class AssetCache{
  constructor({store=new IndexedAssetStore(),storage=globalThis.navigator?.storage,limit=DEFAULT_LIMIT,base=globalThis.location?.href||'https://wowbike.test/',version=APP_VERSION}={}){
    this.store=store;this.storage=storage;this.base=base;this.version=version;this.limit=limit;this.listeners=new Set();this.hits=0;this.downloads=0;this.epoch=0;this.ready=this.initialize();
  }
  async acceptStorage(totals){this.totals=totals;this.available=true;this.storageError='';try{const[persistent,estimate]=await bounded(Promise.all([this.storage?.persisted?.(),this.storage?.estimate?.()]),1500);this.persistent=!!this.persistent||!!persistent;if(estimate?.quota)this.limit=Math.min(this.limit,Math.max(1024*1024,Math.floor(estimate.quota*.25)));}catch{}if(this.totals.bytes>this.limit)this.totals=await bounded(this.store.trim(this.limit));this.emit();}
  async initialize(){let opening;try{opening=this.store.open();await this.acceptStorage(await bounded(opening,10000));}catch(error){this.available=false;this.storageError=error.message;if(typeof window!=='undefined')console.warn('Disk asset cache unavailable',error);if(error.message==='Browser storage timed out')opening?.then(totals=>this.acceptStorage(totals)).catch(()=>{});this.emit();}}
  configure(build){this.build=build;}
  configureCreatures(manifest){if(manifest.creatureBuild&&manifest.creatureFiles){this.creatureBuild=manifest.creatureBuild;this.creatureFiles=manifest.creatureFiles;}}
  key(url){return assetCacheKey(url,{build:this.build,creatureBuild:this.creatureBuild,creatureFiles:this.creatureFiles,version:this.version,base:this.base});}
  async read(key){if(!key)return null;if(this.available===undefined)try{await bounded(this.ready,300);}catch{}if(!this.available)return null;const epoch=this.epoch;try{const result=await bounded(this.store.read(key));this.totals={bytes:result.bytes,count:result.count,generation:result.generation};this.storageError='';if(epoch!==this.epoch)return null;const entry=result.entry&&validAssetBody(key,result.entry.data)?result.entry:null;if(entry)this.hits++;this.emit();return{key,generation:result.generation,epoch,entry};}catch(error){if(error.message!=='Browser storage timed out')this.available=false;this.storageError=error.message;console.warn('Disk asset cache read failed',error);this.emit();return null;}}
  async save(ticket,response,data){if(!ticket||!this.available||ticket.epoch!==this.epoch||response.status!==200||!validAssetBody(ticket.key,data))return;const value={data,type:response.headers.get('content-type')||'application/octet-stream'};try{this.totals=await bounded(this.store.write(ticket.key,value,this.limit,ticket.generation));this.full=false;this.storageError='';}catch(error){if(error.name==='QuotaExceededError'){try{this.totals=await bounded(this.store.trim(Math.max(0,(this.totals?.bytes||0)-Math.max(data.byteLength*2,16*1024*1024))));this.limit=Math.max(1024*1024,Math.min(this.limit,Math.floor((this.totals.bytes+data.byteLength)*.9)));this.full=true;}catch{this.available=false;}}else if(error.message!=='Browser storage timed out')this.available=false;this.storageError=error.message;}this.emit();}
  downloaded(){this.downloads++;this.emit();}
  async clear(){await this.ready;if(!this.available)return;this.epoch++;this.totals=await bounded(this.store.clear());this.hits=0;this.downloads=0;this.full=false;this.emit();}
  // Invoke persist synchronously from the menu gesture: waiting for IndexedDB
  // first can lose the browser's transient user activation. Never block a ride.
  async keep(){if(this.persistent)return true;if(this.available===false)return false;if(this.keepRequest)return this.keepRequest;this.keepRequest=(async()=>{try{this.persistent=!!await bounded(this.storage?.persist?.(),5000)||!!this.persistent;}catch{this.persistent=!!this.persistent;}this.emit();return this.persistent;})();try{return await this.keepRequest;}finally{this.keepRequest=null;}}
  subscribe(listener){this.listeners.add(listener);listener(this.status);return()=>this.listeners.delete(listener);}
  get status(){return{available:this.available,storageError:this.storageError||'',bytes:this.totals?.bytes||0,count:this.totals?.count||0,limit:this.limit,persistent:!!this.persistent,hits:this.hits,downloads:this.downloads,full:this.full};}
  emit(){for(const listener of this.listeners)listener(this.status);}
}
export const assetCache=new AssetCache();
