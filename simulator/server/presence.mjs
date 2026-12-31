import {knownMount} from '../public/mount-catalog.js';
import {validBikePaint} from '../public/bike-paint-options.js';
import {FACE_MAX_LENGTH,isFaceRevision,isFaceTexture} from '../public/rider-face-data.js';
import {EARTH_MAP,EARTH_ROOM,isEarthState,earthPeersNear} from '../public/earth-multiplayer.js';
export const PRESENCE_TTL=20000,MAX_RIDERS=16;
export const MULTIPLAYER_MAX_BYTES=4096+FACE_MAX_LENGTH;

function faceFields(input,visible){
  const {faceRevision,faceTexture,knownFaces}=input;
  if(faceRevision!==undefined&&!isFaceRevision(faceRevision))throw Error('Invalid face revision');
  if(faceTexture!==undefined&&(!faceRevision||!isFaceTexture(faceTexture)))throw Error('Invalid face texture');
  if(knownFaces!==undefined&&(knownFaces===null||typeof knownFaces!=='object'||Array.isArray(knownFaces)||
    Object.keys(knownFaces).length>MAX_RIDERS||Object.entries(knownFaces).some(([id,revision])=>!isFaceRevision(id)||!isFaceRevision(revision))))
    throw Error('Invalid known face revisions');
  return visible&&faceRevision?{faceRevision,...(faceTexture?{faceTexture}:{})}:{};
}

function riderForClient(rider,knownFaces){
  const {faceRevision,faceTexture,...state}=rider.state;
  if(!state.visible||!faceTexture||knownFaces===undefined)return {...rider,state};
  return {...rider,state,faceRevision,...(knownFaces[rider.id]!==faceRevision?{faceTexture}:{})};
}
export function validatePacket(input){
  if(!input||typeof input.token!=='string'||!/^[a-f0-9]{64}$/.test(input.token))throw Error('Invalid rider session');
  if(input.leave===true)return{token:input.token,leave:true};
  const name=typeof input.name==='string'?input.name.replace(/\s+/gu,' ').trim():'';
  if(!name||[...name].length>24||/[<>\p{Cc}\p{Cf}]/u.test(name))throw Error('Use a rider name of 1–24 printable characters');
  if(!Number.isSafeInteger(input.sequence)||input.sequence<0||input.sequence>1e9)throw Error('Invalid rider sequence');
  const s=input.state;if(!s||typeof s!=='object')throw Error('Missing rider state');
  const map=s.map??1,room=s.room??'world',earth=map===EARTH_MAP&&room===EARTH_ROOM;if(!earth&&![0,1,530,571,25832,25834].includes(map))throw Error('Invalid rider continent');if(!earth&&(!['world','stormwind-crit','mirage-raceway'].includes(room)||(map>=25832&&room!=='world')))throw Error('Invalid ride location');
  for(const[key,min,max]of[...(earth?[['lat',-85,85],['lon',-180,180],['elevation',-12000,12000]]:[['x',-18000,18000],['y',-5000,10000],['z',-18000,18000]]),['heading',-1e9,1e9],['speed',-3,60],['incline',-90,90],['steering',-1,1]])if(typeof s[key]!=='number'||!Number.isFinite(s[key])||s[key]<min||s[key]>max)throw Error('Invalid rider '+key);
  if(typeof s.pedalling!=='boolean'||typeof s.visible!=='boolean')throw Error('Invalid rider animation');
  if(s.aero!==undefined&&(!Number.isFinite(s.aero)||s.aero<0||s.aero>150))throw Error('Invalid rider aero');
  if(s.paint!==undefined&&!validBikePaint(s.paint))throw Error('Invalid bike paint');
  if(s.bikeLights!==undefined&&typeof s.bikeLights!=='boolean')throw Error('Invalid bike light state');
  if(s.cadence!==undefined&&s.cadence!==null&&(typeof s.cadence!=='number'||!Number.isFinite(s.cadence)||s.cadence<0||s.cadence>400))throw Error('Invalid rider cadence');
  if(s.areaId!==undefined&&(!Number.isSafeInteger(s.areaId)||s.areaId<0||s.areaId>1e7))throw Error('Invalid rider area');
  const face=faceFields(input,s.visible);
  return{token:input.token,name,sequence:input.sequence,...(input.knownFaces===undefined?{}:{knownFaces:input.knownFaces}),state:{map,room,...(earth?{lat:s.lat,lon:s.lon,elevation:s.elevation}:{x:s.x,y:s.y,z:s.z}),heading:Math.atan2(Math.sin(s.heading),Math.cos(s.heading)),speed:s.speed,incline:s.incline,steering:s.steering,pedalling:s.pedalling,visible:s.visible,...s.aero===undefined?{}:{aero:s.aero},...s.paint===undefined?{}:{paint:s.paint},...s.bikeLights===undefined?{}:{bikeLights:s.bikeLights},...s.cadence===undefined?{}:{cadence:s.cadence},...s.areaId===undefined?{}:{areaId:s.areaId},...knownMount(s.mount)?{mount:s.mount}:{},...face}};
}
export class MemoryPresenceStore{
  constructor(){this.riders=new Map();}
  async online(now){for(const[key,rider]of this.riders)if(rider.updated<now-PRESENCE_TTL)this.riders.delete(key);return[...this.riders.values()];}
  async exchange(id,packet,now){
    for(const[key,rider]of this.riders)if(rider.updated<now-PRESENCE_TTL)this.riders.delete(key);
    if(packet.leave)this.riders.delete(id);
    else{
      const old=this.riders.get(id);
      if(!old&&this.riders.size>=MAX_RIDERS)return null;
      if(!old||packet.sequence>old.sequence&&now-old.updated>=100){
        const state={...packet.state};
        if(!state.faceTexture&&old?.state.faceTexture&&old.state.faceRevision===state.faceRevision)
          state.faceTexture=old.state.faceTexture;
        this.riders.set(id,{id,name:packet.name,sequence:packet.sequence,state,updated:now});
      }
    }
    return [...this.riders.values()];
  }
}
export class D1PresenceStore{
  constructor(db){this.db=db;}
  async online(now){if(!this.db)throw Error('Multiplayer storage unavailable');const out=await this.db.batch([this.db.prepare('DELETE FROM rider_presence WHERE updated < ?').bind(now-PRESENCE_TTL),this.db.prepare('SELECT id,name,state,sequence,updated FROM rider_presence ORDER BY id')]);return out[1].results.map(r=>({...r,state:JSON.parse(r.state)}));}
  async exchange(id,packet,now){
    const db=this.db;if(!db)throw Error('Multiplayer storage unavailable');
    const cleanup=db.prepare('DELETE FROM rider_presence WHERE updated < ?').bind(now-PRESENCE_TTL);
    const write=packet.leave?db.prepare('DELETE FROM rider_presence WHERE id = ?').bind(id):db.prepare(`INSERT INTO rider_presence (id,name,state,sequence,updated)
      SELECT ?,?,?,?,? WHERE EXISTS (SELECT 1 FROM rider_presence WHERE id=?) OR (SELECT COUNT(*) FROM rider_presence) < ?
      ON CONFLICT(id) DO UPDATE SET name=excluded.name,state=CASE
        WHEN json_extract(excluded.state,'$.faceRevision')=json_extract(rider_presence.state,'$.faceRevision')
          AND json_extract(excluded.state,'$.faceTexture') IS NULL
          AND json_type(rider_presence.state,'$.faceTexture')='text'
        THEN json_set(excluded.state,'$.faceTexture',json_extract(rider_presence.state,'$.faceTexture'))
        ELSE excluded.state END,sequence=excluded.sequence,updated=excluded.updated
      WHERE excluded.sequence > rider_presence.sequence AND excluded.updated-rider_presence.updated >= 100`).bind(id,packet.name,JSON.stringify(packet.state),packet.sequence,now,id,MAX_RIDERS);
    const results=await db.batch([cleanup,write,db.prepare('SELECT id,name,state,sequence,updated FROM rider_presence ORDER BY id')]);
    const riders=results[2].results.map(r=>({...r,state:JSON.parse(r.state)}));
    return !packet.leave&&!riders.some(r=>r.id===id)?null:riders;
  }
}
export function createPresenceHandler(store,clock=Date.now,readWorldClock=()=>null){return async request=>{
  const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
  if(!['GET','POST'].includes(request.method))return Response.json({error:'GET or POST required'},{status:405,headers});
  const origin=request.headers.get('origin');if(origin&&origin!==new URL(request.url).origin)return Response.json({error:'Same-origin request required'},{status:403,headers});
  try{
    if(request.method==='GET'){const now=clock(),riders=await store.online(now);return Response.json({serverTime:now,online:riders.map(r=>({id:r.id,name:r.name,map:r.state.map??1,room:r.state.room??'world',areaId:r.state.areaId||0,updated:r.updated}))},{headers});}
    const body=await request.text();if(body.length>MULTIPLAYER_MAX_BYTES)return Response.json({error:'Rider update too large'},{status:413,headers});
    let packet;try{packet=validatePacket(JSON.parse(body));}catch(e){return Response.json({error:e.message},{status:400,headers});}
    const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(packet.token)),id=[...new Uint8Array(hash)].map(x=>x.toString(16).padStart(2,'0')).join('').slice(0,24),now=clock();
    const riders=await store.exchange(id,packet,now);if(!riders)return Response.json({error:'This ride is full (16 riders). Try again shortly.'},{status:429,headers});
    const online=riders.map(r=>({id:r.id,name:r.name,map:r.state.map??1,room:r.state.room??'world',areaId:r.state.areaId||0,updated:r.updated}));
    const self=riders.find(r=>r.id===id)?.state;
    const nearby=riders.filter(r=>!packet.leave&&r.id!==id&&(packet.leave||(r.state.map??1)===packet.state.map&&(r.state.room??'world')===packet.state.room&&(!isEarthState(packet.state)||earthPeersNear(packet.state,r.state))));
    const worldClock=await readWorldClock();
    return Response.json({id,serverTime:now,worldClock,online,...(self?.faceTexture?{faceRevision:self.faceRevision}:{}),
      riders:nearby.map(r=>riderForClient(r,packet.knownFaces))}, {headers});
  }catch{return Response.json({error:'Multiplayer is temporarily unavailable'}, {status:503,headers});}
};}
