export const validAssetVersion = value => typeof value === 'string' &&
  value.length > 0 && value.length <= 80 && !/[^A-Za-z0-9._-]/.test(value);

export function continentAssetRequest(url) {
  if (!url.pathname.endsWith('/relay.php')) return null;
  const path = url.searchParams.get('path') ?? '';
  const match = /^\/api\/continent\/(0|[1-9]\d{0,9})\/(terrain|file)\/([1-9]\d{0,9})$/.exec(path);
  const build = url.searchParams.get('build');
  const revision = url.searchParams.get('revision');
  if (!match || match[0] !== path || !validAssetVersion(build) || !validAssetVersion(revision)) return null;
  const id = Number(match[3]);
  if (id > 0xffffffff) return null;
  return {path, mapId: Number(match[1]), kind: match[2], id, build, revision};
}

const cascUrl = (id, build) => `https://wago.tools/api/casc/${id}?version=${encodeURIComponent(build)}`;

// Public Forever CASC downloads support CORS. Keep the logical API URL as the
// cache key; only the network destination changes. Presence/routes stay local.
export class AssetSources{
 constructor(base=globalThis.location?.href||'https://wowbike.test/'){this.base=base;this.files=new Map();this.packs=new Map();}
 configure(manifest){
  if(manifest.creatureBuild&&manifest.creatureFiles){this.creatureBuild=manifest.creatureBuild;this.creatureFiles=new Map(Object.entries(manifest.creatureFiles));}
  else if(manifest.edition==='forever'&&Array.isArray(manifest.tiles)){
   this.build=manifest.build;this.files.clear();
   for(const t of manifest.tiles){const map=t.mapId??1;this.files.set(`/api/terrain/${map}/${t.x}/${t.y}`,t.fileDataID);if(t.texture)this.files.set(`/api/terrain-texture/${map}/${t.x}/${t.y}`,t.texture.fileDataID);}
   for(const name of ['clouds','sun','moon','stars'])if(manifest.sky?.[name]?.fileDataID)this.files.set('/api/sky/'+name,manifest.sky[name].fileDataID);
   for(const id of Object.keys(manifest.sky?.regionalFiles||{}))this.files.set('/api/sky/regional/'+id,id);
  }else if(this.build===manifest.build&&manifest.tiles&&!Array.isArray(manifest.tiles)){for(const [key,id]of Object.entries(manifest.tiles))this.files.set('/api/minimap/'+key,id);}
 }
 configurePack(mapId,build,revision,files,{relayFallback=true}={}){
  this.packs.set(mapId,{build,revision,files,relayFallback});
 }
 candidates(input){
  const direct=this.url(input),request=continentAssetRequest(new URL(input,this.base));
  if(request&&this.packs.get(request.mapId)?.relayFallback===false)return direct?[direct]:[];
  return direct?[direct,input]:[input];
 }
 url(input){
  let u;try{u=new URL(input,this.base);}catch{return null;}if(u.origin!==new URL(this.base).origin)return null;
  const packAsset=continentAssetRequest(u);
  if(packAsset){
   const {mapId,kind,id,build,revision}=packAsset,pack=this.packs.get(mapId);
   return pack?.build===build&&pack.revision===revision&&pack.files.get(id)===kind?cascUrl(id,build):null;
  }
  if(!this.build)return null;
  const path=u.pathname.endsWith('/relay.php')?u.searchParams.get('path'):u.pathname;if(!path)return null;
  const creature=/^\/api\/creature\/(\d{1,10})$/.exec(path);if(creature)return this.creatureFiles?.has(creature[1])?`https://wago.tools/api/casc/${creature[1]}?version=${encodeURIComponent(this.creatureFiles.get(creature[1]).build||this.creatureBuild)}`:null;
  const lighting=/^\/api\/lighting\/(Light|LightParams|LightData|LightSkybox|ZoneLight|ZoneLightPoint)$/.exec(path);if(lighting)return new URL('./data/lighting/'+lighting[1]+'.csv',this.base).href;
  const id=this.files.get(path)||/^\/api\/(?:object|texture|audio)\/(\d{1,10})$/.exec(path)?.[1];
  return id?cascUrl(id,this.build):null;
 }
}
