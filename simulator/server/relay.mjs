// Same fixed-route relay runs under local Node and Cloudflare Workers.
// It never accepts arbitrary URLs or persists game bytes.
export function createHandler(manifest,readAsset,multiplayer,objects,minimaps,routes,audio,chat,segments,sharedRoads,mounts){
  const allowed=new Map();
  for(const t of manifest.tiles){const map=t.mapId??1;allowed.set(`/api/terrain/${map}/${t.x}/${t.y}`,t);if(t.texture)allowed.set(`/api/terrain-texture/${map}/${t.x}/${t.y}`,t.texture);if(map===1){allowed.set(`/api/terrain/${t.x}/${t.y}`,t);if(t.texture)allowed.set(`/api/terrain-texture/${t.x}/${t.y}`,t.texture);}}
  for(const texture of manifest.textures||[])allowed.set(`/api/texture/${texture.fileDataID}`,texture);
  if(minimaps&&minimaps.build!==manifest.build)throw Error('Minimap and terrain builds must match');
  for(const[key,file]of Object.entries(minimaps?.tiles||{}))allowed.set(`/api/minimap/${key}`,{url:`https://wago.tools/api/casc/${file}?version=${encodeURIComponent(manifest.build)}`,maxBytes:2*1024*1024});
  if(audio&&audio.build!==manifest.build)throw Error('Audio and terrain builds must match');
  for(const[id,file]of Object.entries(audio?.files||{}))allowed.set(`/api/audio/${id}`,{url:`https://wago.tools/api/casc/${id}?version=${encodeURIComponent(manifest.build)}`,maxBytes:file.maxBytes});
  if(objects?.build!==undefined&&objects.build!==manifest.build)throw Error('Object and terrain builds must match');
  for(const[id,file]of Object.entries(objects?.files||{}))allowed.set(`/api/object/${id}`,{url:`https://wago.tools/api/casc/${id}${file.build==='latest'?'':'?version='+encodeURIComponent(file.build??manifest.build)}`,maxBytes:file.maxBytes});
  for(const[id,file]of Object.entries(objects?.creatureFiles||{}))allowed.set(`/api/creature/${id}`,{url:`https://wago.tools/api/casc/${id}?version=${encodeURIComponent(file.build||objects.creatureBuild)}`,maxBytes:file.maxBytes});
  if(mounts&&mounts.build!==manifest.build)throw Error('Mount and terrain builds must match');
  for(const [id,file] of Object.entries(mounts?.files||{}))allowed.set('/api/mount/'+id,{...file,maxBytes:file.size});
  for(const name of ['clouds','sun','moon','stars'])if(manifest.sky?.[name])allowed.set(`/api/sky/${name}`,manifest.sky[name]);
  for(const [id,file] of Object.entries(manifest.sky?.regionalFiles||{}))allowed.set('/api/sky/regional/'+id,file);
  for(const name of ['Light','LightParams','LightData','LightSkybox','ZoneLight','ZoneLightPoint'])allowed.set(`/api/lighting/${name}`,{url:`https://wago.tools/db2/${name}/csv?build=${encodeURIComponent(manifest.build)}`,csv:true});
  let active=0;
  return async function handle(request,env){
    const url=new URL(request.url);
    if(url.pathname==='/api/multiplayer'&&multiplayer)return multiplayer(request,env);
    if(url.pathname==='/api/shared-roads'&&sharedRoads)return sharedRoads(request,env);
    if(url.pathname==='/api/routes'&&routes)return routes(request,env);
    if(url.pathname==='/api/chat'&&chat)return chat(request,env);
    if(url.pathname==='/api/segments'&&segments)return segments(request,env);
    if(request.method!=='GET'&&request.method!=='HEAD')return new Response('Method not allowed',{status:405});
    const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
    if(url.pathname.startsWith('/api/')){
      const t=allowed.get(url.pathname);if(!t)return new Response('Asset outside the configured Classic terrain window',{status:404,headers});
      if(active>=8)return new Response('Terrain relay busy. Please retry.',{status:429,headers});
      active++;
      try{
        const upstream=await fetch(t.url,{headers:t.offset!==undefined?{Range:`bytes=${t.offset}-${t.offset+t.size-1}`}:{},cache:'no-store',signal:AbortSignal.timeout(45000)});
        if(upstream.status===429)return Response.json({error:'Asset service rate limited; retry shortly'},{status:429,headers:{...headers,'Retry-After':upstream.headers.get('retry-after')||'5'}});
        if(!upstream.ok)throw Error(`Blizzard CDN HTTP ${upstream.status}`);
        if(t.offset!==undefined&&(upstream.status!==206||!upstream.headers.get('content-range')?.startsWith(`bytes ${t.offset}-${t.offset+t.size-1}/`)))throw Error('CDN did not honor the terrain byte range');
        let data;if(t.maxBytes){const reader=upstream.body.getReader(),parts=[];let total=0;for(;;){const{done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>t.maxBytes){await reader.cancel();throw Error('Object file exceeds its memory limit');}parts.push(value);}const result=new Uint8Array(total);let at=0;for(const p of parts){result.set(p,at);at+=p.byteLength;}data=result.buffer;}else data=await upstream.arrayBuffer();if(t.size!==undefined&&data.byteLength!==t.size)throw Error('CDN terrain size mismatch');
        if(t.csv&&(data.byteLength>4*1024*1024||!new TextDecoder().decode(data.slice(0,4096)).split('\n')[0].split(',').includes('ID')))throw Error('Invalid Classic lighting table');
        return new Response(request.method==='HEAD'?null:data,{headers:{...headers,'Cache-Control':url.searchParams.has('asset')?'public, max-age=31536000, immutable':'no-store','Content-Type':t.csv?'text/csv; charset=utf-8':'application/octet-stream','Content-Length':String(data.byteLength)}});
      }catch(e){return Response.json({error:e.message},{status:502,headers});}finally{active--;}
    }
    const path=url.pathname==='/'?'index.html':url.pathname.slice(1);
    const result=await readAsset(path);if(!result)return new Response('Not found',{status:404,headers});
    return new Response(request.method==='HEAD'?null:result.body,{headers:{...headers,'Content-Type':result.type,'Referrer-Policy':'no-referrer'}});
  };
}
