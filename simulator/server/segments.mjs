import {analyzeSegment} from '../public/segment-tracker.js';
import {riderWeight} from '../public/rider-profile.js';
import {readTimeTrialCatalog} from './shared-time-trials.mjs';
export const MAX_SEGMENT_BYTES=2*1024*1024;
export function validateEffort(input,catalog){
  if(!input||!/^[a-f0-9]{64}$/.test(input.token||'')||!/^[a-f0-9]{32}$/.test(input.id||''))throw Error('Invalid segment session');
  if(typeof input.player!=='string'||!input.player.trim()||[...input.player.trim()].length>24||/[<>\p{Cc}\p{Cf}]/u.test(input.player))throw Error('Invalid player name');
  const weight=riderWeight(input.riderWeight);if(typeof input.riderWeight!=='number'||weight===null)throw Error('Enter your weight in kg');
  const segment=catalog.segments.find(s=>s.id===input.segmentId);if(!segment)throw Error('Unknown segment');
  const result=analyzeSegment(segment,input.samples);
  return{id:input.id,segment_id:segment.id,player:input.player.trim(),rider_weight:weight,duration:result.duration,speed:result.speed,average_gradient:result.averageGradient,average_power:result.averagePower,average_heart_rate:result.averageHeartRate};
}
export class SegmentStore{
  constructor(db){this.db=db;}
  async topTen(segmentId){return (await this.db.prepare('SELECT player,rider_weight,duration,average_power,average_heart_rate,created FROM segment_efforts WHERE segment_id=? ORDER BY duration,created,id LIMIT 10').bind(segmentId).all()).results;}
  async leaders(catalog){return Promise.all(catalog.segments.map(async s=>({segmentId:s.id,winner:await this.db.prepare('SELECT player,rider_weight,duration,speed,average_power,average_heart_rate,created FROM segment_efforts WHERE segment_id=? ORDER BY duration,created,id LIMIT 1').bind(s.id).first()})));}
  async save(effort,owner,now){
    const old=await this.db.prepare('SELECT owner FROM segment_efforts WHERE id=?').bind(effort.id).first();if(old){if(old.owner!==owner)throw Error('Segment result already exists');return;}
    const recent=await this.db.prepare('SELECT COUNT(*) AS n FROM segment_efforts WHERE owner=? AND created>?').bind(owner,now-3600000).first();if(recent.n>=60)throw Error('Too many segment results; try again later');
    await this.db.prepare('INSERT INTO segment_efforts (id,segment_id,owner,player,rider_weight,duration,speed,average_gradient,average_power,average_heart_rate,created) VALUES (?,?,?,?,?,?,?,?,?,?,?)').bind(effort.id,effort.segment_id,owner,effort.player,effort.rider_weight,effort.duration,effort.speed,effort.average_gradient,effort.average_power,effort.average_heart_rate,now).run();
  }
}
export function createSegmentHandler(store,baseCatalog,{shared=false}={}){return async request=>{
  const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'},reply=(data,status=200)=>Response.json(data,{status,headers}),url=new URL(request.url);
  if(!['GET','POST'].includes(request.method))return reply({error:'GET or POST required'},405);
  const origin=request.headers.get('origin');if(request.method==='POST'&&origin&&origin!==url.origin)return reply({error:'Same-origin request required'},403);
  try{
    const catalog=shared?await readTimeTrialCatalog(store.db,baseCatalog):baseCatalog;
    if(request.method==='GET'){
      const segmentId=url.searchParams.get('segment');
      if(segmentId!==null){
        const segment=catalog.segments.find(s=>s.id===segmentId);if(!segment)return reply({error:'Unknown segment'},404);
        return reply({segmentId,results:await store.topTen(segmentId)});
      }
      return reply({leaders:await store.leaders(catalog)});
    }
    const reader=request.body?.getReader();if(!reader)return reply({error:'Missing segment recording'},400);const parts=[];let size=0;
    for(;;){const{done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>MAX_SEGMENT_BYTES){await reader.cancel();return reply({error:'Segment recording is too large'},413);}parts.push(value);}
    const bytes=new Uint8Array(size);let at=0;for(const p of parts){bytes.set(p,at);at+=p.byteLength;}let input,effort;
    try{input=JSON.parse(new TextDecoder().decode(bytes));effort=validateEffort(input,catalog);}catch(error){return reply({error:error.message},400);}
    const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(input.token)),owner=[...new Uint8Array(hash)].map(x=>x.toString(16).padStart(2,'0')).join('');
    try{await store.save(effort,owner,Date.now());return reply({effort},201);}catch(error){return reply({error:error.message},409);}
  }catch{return reply({error:'Segment records are temporarily unavailable'},503);}
};}
