import {MapDataLoader} from './map-data-cache.js?v=regional-landscape1';
import {detailQuery,streetscapeQuery,readDetail} from './osm-detail.js?v=building-gen1';

// Regional endpoints use continent extracts. At seams or where coverage is
// uncertain prefer the global endpoint, and never cache a provider error.
const globalOSM='https://overpass.private.coffee/api/interpreter';
export function regionalOSM([lat,lon]){
  let code;
  if(lat>=35&&lat<73&&lon>=-25&&lon<40)code='';
  else if(lat>=23&&lon>=-170&&lon<=-52)code='-na';
  else if(lat>=14&&lat<23&&lon>=-118&&lon<=-92)code='-na';
  else if(lat>=8&&lat<23&&lon>=-92&&lon<=-60)code='-ca';
  else if(lat>=-56&&lat<13&&lon>=-82&&lon<=-34)code='-sa';
  else if(lat>=-36&&lat<35&&lon>=-18&&lon<=52)code='-af';
  else if(lat>=-48&&lat<0&&lon>=110&&lon<=180)code='-oc';
  else if(lat>=-11&&lat<72&&lon>=40&&lon<=180)code='-as';
  return code===undefined?null:'https://ovp.dresel.systems/api'+code+'/interpreter';
}

export function roadDetails(frame,signal,loader=new MapDataLoader(),endpoint,decode=bytes=>decodeOSM(bytes,frame)){
  // Two 487.68m ride tiles per axis. The first four tiles share the same query.
  const span=975.36,cache=new Map(),waiting=[],cooldown=new Map();
  let running=0;
  function pump(){
    while(running<2&&waiting.length){
      const {x,z,resolve,reject}=waiting.shift();
      if(signal.aborted){reject(signal.reason);continue;}
      running++;
      fetchArea(x,z).then(resolve,reject).finally(()=>{running--;pump();});
    }
  }
  signal.addEventListener('abort',pump,{once:true});
  function request(x,z){
    return new Promise((resolve,reject)=>{waiting.push({x,z,resolve,reject});pump();});
  }
  async function query(host,q,ms,cacheOnly=false){
    const response=await loader.fetch('detail',host+(host.includes('?')?'&':'?')+'data='+encodeURIComponent(q),
      {credentials:'omit',referrerPolicy:'origin',signal:AbortSignal.any([signal,AbortSignal.timeout(ms)])},decode,cacheOnly);
    if(!response)return null;
    if(!response.ok||response.status===204){
      const error=Error('HTTP '+response.status);
      error.retry=Number(response.headers.get('retry-after'))||0;
      throw error;
    }
    return response.detail??decode(await response.arrayBuffer());
  }
  async function fetchArea(x,z){
    function bbox(pad){
      const sw=frame.inverse(x+span/2+pad,z-span/2-pad),ne=frame.inverse(x-span/2-pad,z+span/2+pad);
      return sw[1]>ne[1]?null:[...sw,...ne].map(n=>n.toFixed(5)).join(',');
    }
    const region=bbox(620),local=bbox(135);
    if(!region||!local)return null;
    const regional=regionalOSM(frame.inverse(x,z));
    const hosts=endpoint?[endpoint]:[globalOSM,regional].filter(Boolean);
    let result,source,focused=false;
    // Check both stored responses before waiting for a stalled network.
    // A provider cooldown only limits network access, never cached detail.
    const probes=loader.cache?.read?hosts.map(host=>[host,true]):[];
    for(const [host,cacheOnly] of probes.concat(hosts.map(host=>[host,false]))){
      if(!cacheOnly&&cooldown.get(host)>Date.now())continue;
      focused=host!==hosts[0];
      try{
        result=await query(host,focused?streetscapeQuery(local):detailQuery(region),focused?45000:27000,cacheOnly);
        if(!result)continue;
        source=new URL(host,globalOSM).hostname;
        break;
      }catch(error){
        signal.throwIfAborted();
        if(cacheOnly)continue;
        const delay=Math.max(60,error.retry||0);
        cooldown.set(host,Date.now()+delay*1000);
        console.warn('OSM detail provider paused',new URL(host,globalOSM).hostname,error.message);
      }
    }
    if(!result)throw Error('No OSM detail provider available');
    return {...result,rail:railLookup(result.rails),status:{...result.status,source,focused}};
  }
  return (x,z)=>{
    const a=span*Math.round(x/span),b=span*Math.round(z/span),key=a+'/'+b;
    const previous=cache.get(key);
    if(previous&&previous.expires>Date.now())return previous.promise;
    const entry={expires:Infinity,pending:true};
    entry.promise=request(a,b).catch(error=>{
      if(!signal.aborted)entry.expires=Date.now()+60000;
      return null;
    }).finally(()=>{
      entry.pending=false;
      for(const [id,item] of cache){
        if(cache.size<=24)break;
        if(!item.pending)cache.delete(id);
      }
    });
    cache.set(key,entry);
    return entry.promise;
  };
}

// A plain structured-cloneable record. Rebind the rail lookup on the caller.
export function decodeOSM(bytes,frame){
    const body=new TextDecoder().decode(bytes);
    if(body.trimStart().startsWith('<'))throw Error('XML/HTML error from Overpass');
    const {elements,remark}=JSON.parse(body);
    if(remark||!Array.isArray(elements))throw Error(remark||'Incomplete Overpass response');
    const tags=new Map(),rails=new Map(),key=(i,j)=>i*1e6+j;
    for(const {tags:t,id,geometry} of elements){
      if(t?.highway)tags.set(id,t);
      if(t?.barrier!=='guard_rail'||!geometry)continue;
      let p;
      for(const point of geometry){
        if(!point){p=null;continue;}
        const end=frame.project([point.lat,point.lon]);
        if(p){
          const dx=end[0]-p[0],dz=end[1]-p[1],l=Math.hypot(dx,dz);
          for(let k=0;k<l;k+=3){
            const u=p[0]+dx*k/l,v=p[1]+dz*k/l,b=key(Math.floor(u/12),Math.floor(v/12));
            if(!rails.has(b))rails.set(b,[]);
            rails.get(b).push([u,v,dx/l,dz/l]);
          }
        }
        p=end;
      }
    }
    const result={tags,rails,...readDetail(elements,frame)};
    result.status={buildings:result.buildings.length,
      trees:result.features.filter(f=>f.t.natural==='tree').length,
      boundaries:result.features.filter(f=>f.t.barrier&&!f.node).length};
    return result;
}

export function paintAndRails(row,road,detail){
  const t=road.tags??detail?.tags.get(Math.floor(road.id/10))??{};
  const edges=t.edge_marking??t.edge_markings;
  const path=road.c==='path'&&!road.paved;
  const lines=road.dirt||path||edges==='no'?'none':
    t.lane_markings==='yes'?'full':
    t.lane_markings==='no'?'edge':
    road.attrs?.lanes===1?'edge':road.attrs?.lanes>=2?'full':row.length===10?'full':'edge';
  row.paint=lines;
  if(!row.shoulder||!detail)return;
  const [a,b]=row.shoulder;
  let guard=0;
  for(const sign of [-1,1]){
    const x=(a.x+b.x+sign*(a.dx+b.dx))/2,z=(a.z+b.z+sign*(a.dz+b.dz))/2;
    const d=Math.hypot(a.dx,a.dz)||1;
    if(t.guard_rail==='yes'||detail.rail(x,z,a.dx/d,a.dz/d))guard|=sign===1?1:2;
  }
  if(guard)row.guard=guard;
}

export function railLookup(rails){
    const key=(i,j)=>i*1e6+j;
    function rail(x,z,nx,nz){
      const i=Math.floor(x/12),j=Math.floor(z/12);
      for(let u=i-1;u<=i+1;u++)for(let v=j-1;v<=j+1;v++){
        for(const [a,b,dx,dz] of rails.get(key(u,v))??[]){
          if((x-a)**2+(z-b)**2<3.6**2&&Math.abs(dx*nx+dz*nz)<.6)return true;
        }
      }
      return false;
    }
    return rail;
}
