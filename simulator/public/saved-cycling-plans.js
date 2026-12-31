import {validatePoint,lengthOf,earthFrame} from './earth-track.js?v=router1';
import {routingProfiles,MAX_WAYPOINTS} from './earth-router.js?v=river3';
import {METRES_PER_WORLD_UNIT as M} from './units.js';

export const SAVED_PLANS_KEY='wowbike-saved-cycling-plans-v1';
export const ROUTE_MENU_KEY='wowbike-route-menu-v1';
const titleOf=s=>String(s??'').trim().slice(0,70)||'Planned ride';
const point=p=>validatePoint(p?.[0],p?.[1]);
const uid=()=>globalThis.crypto?.randomUUID?.()??Date.now()+'-'+Math.random().toString(36).slice(2);
const kindOf=p=>['gpx','recording','legacy'].includes(p?.kind)?p.kind:'planned';

function normalized(plan){
  if(!Array.isArray(plan?.coords)||plan.coords.length<2||plan.coords.length>100000)throw Error('Choose a route with 2 to 100,000 points before saving it.');
  const coords=plan.coords.map(p=>[...point(p),Number.isFinite(p[2])?p[2]:null]);
  const metres=lengthOf(coords);
  if(metres<1)throw Error('Choose a longer route.');
  const kind=kindOf(plan);
  return {kind,title:titleOf(plan.title),coords,metres,preference:Object.hasOwn(routingProfiles,plan.preference)?plan.preference:'balanced',
    ...(kind==='planned'||plan.routingProvider==='BRouter'?{routingProvider:'BRouter'}:{})};
}
function normalizedLegacy(route){
  if(typeof route?.location!=='string'||!route.location||route.location==='earth'||!Array.isArray(route.points)||route.points.length<2||route.points.length>21601)
    throw Error('Record a rideable land route before saving it.');
  const points=route.points.map(p=>{
    if(!Array.isArray(p)||p.length!==5||!p.every(Number.isFinite))throw Error('Invalid ride position.');
    return [...p];
  });
  const metres=points.reduce((s,p,i)=>i?s+Math.hypot(p[1]-points[i-1][1],p[3]-points[i-1][3])*M:s,0);
  if(metres<1)throw Error('Ride a little farther before saving a route.');
  return {kind:'legacy',title:titleOf(route.title),location:route.location,author:String(route.author??'Rider').slice(0,24),points,metres};
}
// Recorded scene coordinates are relative to the starting map frame. Keep
// geographic coordinates instead, so replay can reconstruct any new frame.
export function recordedTrack(draft,geo){
  if(draft?.usedTransport)throw Error('Save individual cycling sections on land, without a dock transfer.');
  if(!geo&&draft?.earthOrigin){
    const frame=earthFrame(point(draft.earthOrigin));
    geo=(x,z)=>frame.inverse(x*M,z*M);
  }
  if(typeof geo!=='function')throw Error('This recording is missing its original GPS frame. Export it before resetting.');
  const coords=[];
  for(const p of draft?.points??[]){
    if(!Array.isArray(p)||!p.every(Number.isFinite))throw Error('Invalid ride position.');
    const [lat,lon]=point(geo(p[1],p[3]));
    const prev=coords.at(-1),q=[lat,lon,p[2]*M];
    if(!prev||Math.abs(lat-prev[0])+Math.abs(lon-prev[1])>1e-7)coords.push(q);
  }
  return coords;
}
export class SavedCyclingPlans{
  constructor(storage){this.storage=storage;}
  get store(){return this.storage??globalThis.localStorage;}
  list(){
    if(!this.store)throw Error('Browser storage is unavailable. Use Export GPX to keep your route.');
    const raw=this.store.getItem(SAVED_PLANS_KEY);
    if(!raw)return [];
    const data=JSON.parse(raw);
    if(!Array.isArray(data))throw Error('Saved routes could not be read. Export GPX to keep your new route.');
    return data;
  }
  put(entry){
    const list=this.list().filter(p=>p.id!==entry.id);
    try{this.store.setItem(SAVED_PLANS_KEY,JSON.stringify([entry,...list]));}
    catch{throw Error('Could not save this route on this device. Export GPX instead.');}
    return entry;
  }
  save(result,waypoints,mode,title){
    const plan=normalized({...result,kind:'planned',preference:mode,title});
    const pins=waypoints.map(point);
    if(pins.length<2||pins.length>MAX_WAYPOINTS)throw Error('Invalid saved waypoints.');
    return this.put({id:uid(),waypoints:pins,...plan});
  }
  saveTrack(result,title=result?.title,kind='gpx',id=uid()){
    if(!['gpx','recording'].includes(kind))throw Error('Invalid track type.');
    const plan=normalized({...result,kind,title});
    return this.put({id,...plan});
  }
  saveLegacy(route,title){
    return this.put({id:route.id??uid().replaceAll('-',''),...normalizedLegacy({...route,title})});
  }
  load(id){
    const entry=this.list().find(p=>p.id===id);
    if(!entry)throw Error('Saved route not found.');
    const kind=kindOf(entry);
    if(kind==='legacy')return {id,...normalizedLegacy(entry)};
    const plan=normalized(entry);
    if(kind!=='planned')return {id,...plan};
    const waypoints=entry.waypoints.map(point);
    if(waypoints.length<2||waypoints.length>MAX_WAYPOINTS)throw Error('Invalid saved waypoints.');
    return {id,waypoints,...plan};
  }
  remove(id){
    this.store.setItem(SAVED_PLANS_KEY,JSON.stringify(this.list().filter(p=>p.id!==id)));
  }
}
export class RouteMenuPreferences{
  constructor(storage){this.storage=storage;}
  get store(){return this.storage??globalThis.localStorage;}
  hidden(){
    const raw=this.store.getItem(ROUTE_MENU_KEY),data=raw?JSON.parse(raw):[];
    return new Set(Array.isArray(data)?data.filter(v=>typeof v==='string'):[]);
  }
  hide(id){const hidden=this.hidden();hidden.add(id);this.store.setItem(ROUTE_MENU_KEY,JSON.stringify([...hidden]));}
  restore(prefix){this.store.setItem(ROUTE_MENU_KEY,JSON.stringify([...this.hidden()].filter(id=>!id.startsWith(prefix))));}
}
export function plannedRouteGPX(result,title=result?.title){
  const plan=normalized({...result,title}),escape=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&apos;');
  const points=plan.coords.map(([lat,lon,ele])=>'<trkpt lat="'+lat.toFixed(7)+'" lon="'+lon.toFixed(7)+'">'+(Number.isFinite(ele)?'<ele>'+ele.toFixed(2)+'</ele>':'')+'</trkpt>');
  return '<?xml version="1.0" encoding="UTF-8"?><gpx version="1.1" creator="WOW Bike" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>'+escape(plan.title)+'</name><trkseg>'+points.join('')+'</trkseg></trk></gpx>';
}
