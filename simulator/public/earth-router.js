import {validatePoint,distance,lengthOf} from './earth-track.js?v=router1';

export const routingProfiles=Object.freeze({
  balanced:{profile:'trekking',label:'Balanced'},
  paved:{profile:'fastbike',label:'Prefer paved roads'},
  trails:{profile:'mtb',label:'Prefer trails'}
});
export const MAX_WAYPOINTS=32;
const endpoint='https://brouter.de/brouter';
const point=p=>validatePoint(p?.[0],p?.[1]);

export function routeURL(waypoints,mode,base=endpoint){
  if(!Object.hasOwn(routingProfiles,mode))throw Error('Choose a cycling preference.');
  if(waypoints.length<2||waypoints.length>MAX_WAYPOINTS)throw Error('Choose 2 to '+MAX_WAYPOINTS+' waypoints.');
  const lonlats=waypoints.map(p=>point(p).reverse().map(n=>n.toFixed(7)).join(',')).join('|');
  const url=new URL(base);
  url.search=new URLSearchParams({lonlats,profile:routingProfiles[mode].profile,alternativeidx:'0',format:'geojson',
    'profile:allow_ferries':'0'}).toString();
  return url.href;
}

export function decodeRoute(data,waypoints,mode){
  // BRouter emits a FeatureCollection with one track in longitude/latitude
  // order. Route coordinates, rather than a line between pins, feed navigation.
  const feature=data?.type==='FeatureCollection'&&data.features?.find(f=>f.geometry?.type==='LineString');
  const raw=feature?.geometry?.coordinates;
  if(!Array.isArray(raw)||raw.length<2||raw.length>100000)throw Error('No usable cycling route returned.');
  const coords=[];
  for(const p of raw){
    const ll=validatePoint(p?.[1],p?.[0]);
    if(coords.length&&distance(coords.at(-1),ll)<.05)continue;
    coords.push([...ll,Number.isFinite(p[2])?p[2]:null]);
  }
  const metres=lengthOf(coords);
  if(coords.length<2||metres<1)throw Error('Choose waypoints farther apart.');
  if(distance(coords[0],waypoints[0])>125||distance(coords.at(-1),waypoints.at(-1))>125)
    throw Error('A route endpoint is too far from a cycling road. Move the pin closer to a road or trail.');
  return {title:'Planned ride',coords,metres,preference:mode,routingProvider:'BRouter'};
}

export async function fetchCyclingRoute(waypoints,mode,signal,fetcher=globalThis.fetch){
  const res=await fetcher(routeURL(waypoints,mode),{signal:AbortSignal.any([signal,AbortSignal.timeout(45000)]),
    credentials:'omit',referrerPolicy:'origin'});
  if(!res.ok){
    if(res.status===429||res.status===403){
      const err=Error('Routing service is busy. Keep your waypoints and try again shortly.');
      const retry=res.headers?.get('Retry-After');
      const seconds=Number(retry)||((Date.parse(retry)-Date.now())/1000)||0;
      err.retry=Math.max(60,seconds)*1000;
      throw err;
    }
    throw Error('Could not calculate a cycling route. Check that the waypoints are connected by rideable roads or paths.');
  }
  return decodeRoute(await res.json(),waypoints,mode);
}

// One explicit calculation per draft. Editing invalidates both the preview
// and any in-flight result. A tiny session cache makes undo/retry inexpensive.
export class CyclingDraft{
  constructor(load=fetchCyclingRoute){
    this.load=load;this.points=[];this.mode='balanced';this.cache=new Map();this.cooldown=0;this.revision=0;
  }
  invalidate(){
    this.controller?.abort();this.controller=null;this.revision++;this.result=null;
  }
  restore(plan){
    this.invalidate();
    const mode=plan.preference;
    if(!Object.hasOwn(routingProfiles,mode))throw Error('Invalid cycling preference.');
    const points=plan.waypoints.map(point);
    if(points.length<2||points.length>MAX_WAYPOINTS)throw Error('Invalid saved waypoints.');
    this.mode=mode;this.points=points;
    this.result={title:plan.title,coords:plan.coords.map(p=>[...p]),metres:plan.metres,preference:mode,routingProvider:plan.routingProvider};
    return this.result;
  }
  reset(start){
    this.invalidate();this.points=start?[point(start)]:[];
  }
  add(ll){
    const p=point(ll);
    if(this.points.length>=MAX_WAYPOINTS)throw Error('Maximum '+MAX_WAYPOINTS+' waypoints. Undo or clear to make room.');
    if(this.points.length&&distance(this.points.at(-1),p)<1)throw Error('Choose a point at least 1 m away.');
    this.invalidate();this.points.push(p);
  }
  undo(){if(this.points.length){this.invalidate();this.points.pop();}}
  preference(mode){
    if(!Object.hasOwn(routingProfiles,mode))throw Error('Choose a cycling preference.');
    if(this.mode!==mode){this.invalidate();this.mode=mode;}
  }
  async calculate(){
    const key=routeURL(this.points,this.mode);
    if(this.controller)return null;
    const cached=this.cache.get(key);
    if(cached){this.result=cached;return cached;}
    if(this.cooldown>Date.now())throw Error('Routing service is busy. Try again in '+Math.ceil((this.cooldown-Date.now())/1000)+' seconds.');
    const revision=this.revision,controller=new AbortController();
    this.controller=controller;
    try{
      const result=await this.load(this.points.map(p=>[...p]),this.mode,controller.signal);
      if(controller.signal.aborted||revision!==this.revision)return null;
      this.result=result;this.cache.set(key,result);
      while(this.cache.size>12)this.cache.delete(this.cache.keys().next().value);
      return result;
    }catch(error){
      if(controller.signal.aborted||revision!==this.revision)return null;
      if(error.retry)this.cooldown=Date.now()+error.retry;
      if(error.name==='TimeoutError')throw Error('Route calculation timed out. Try again or use fewer waypoints.');
      throw error;
    }finally{
      if(this.controller===controller)this.controller=null;
    }
  }
}
