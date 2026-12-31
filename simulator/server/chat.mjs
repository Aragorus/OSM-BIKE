export const CHAT_TTL=120000,CHAT_LIMIT=100,CHAT_LENGTH=280,CHAT_INTERVAL=1000;
export function validateChat(input){
  if(!input||typeof input.token!=='string'||!/^[a-f0-9]{64}$/.test(input.token))throw Error('Invalid rider session');
  if(typeof input.clientId!=='string'||!/^[a-f0-9]{32}$/.test(input.clientId))throw Error('Invalid message ID');
  const name=typeof input.name==='string'?input.name.replace(/\s+/gu,' ').trim():'';
  if(!name||[...name].length>24||/[<>\p{Cc}\p{Cf}]/u.test(name))throw Error('Use a rider name of 1–24 printable characters');
  const message=typeof input.message==='string'?input.message.trim():'';
  if(!message||[...message].length>CHAT_LENGTH||/[\p{Cc}\p{Cf}]/u.test(message))throw Error('Write a message of 1–280 printable characters');
  return{token:input.token,clientId:input.clientId,name,message};
}
const publicMessage=m=>m?{id:m.id,name:m.name,message:m.message,created:m.created}:null;
export class ChatStore{
  constructor(db){this.db=db;}
  statements(now){return[
    this.db.prepare('DELETE FROM world_chat WHERE created <= ?').bind(now-CHAT_TTL),
    this.db.prepare('DELETE FROM world_chat_limits WHERE last_sent <= ?').bind(now-CHAT_TTL),
  ];}
  async recent(now){
    const result=await this.db.batch([...this.statements(now),this.db.prepare('SELECT id,name,message,created FROM (SELECT id,name,message,created FROM world_chat WHERE created > ? ORDER BY id DESC LIMIT ?) ORDER BY id').bind(now-CHAT_TTL,CHAT_LIMIT)]);
    return result.at(-1).results.map(publicMessage);
  }
  async send(session,packet,now){
    const q=this.db.prepare('INSERT INTO world_chat (session,client_id,name,message,created) SELECT ?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM world_chat_limits WHERE session=? AND last_sent>?) ON CONFLICT(session,client_id) DO NOTHING').bind(session,packet.clientId,packet.name,packet.message,now,session,now-CHAT_INTERVAL);
    const result=await this.db.batch([...this.statements(now),q,
      this.db.prepare('INSERT INTO world_chat_limits (session,last_sent) SELECT session,created FROM world_chat WHERE session=? AND client_id=? ON CONFLICT(session) DO UPDATE SET last_sent=MAX(world_chat_limits.last_sent,excluded.last_sent)').bind(session,packet.clientId),
      this.db.prepare('DELETE FROM world_chat WHERE id NOT IN (SELECT id FROM world_chat ORDER BY id DESC LIMIT ?)').bind(CHAT_LIMIT),
      this.db.prepare('SELECT id,name,message,created FROM world_chat WHERE session=? AND client_id=?').bind(session,packet.clientId),
    ]);return publicMessage(result.at(-1).results[0]);
  }
}
export function createChatHandler(store,clock=Date.now){return async request=>{
  const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
  if(!['GET','POST'].includes(request.method))return Response.json({error:'GET or POST required'},{status:405,headers});
  const origin=request.headers.get('origin');if(origin&&origin!==new URL(request.url).origin)return Response.json({error:'Same-origin request required'},{status:403,headers});
  try{
    const now=clock();
    if(request.method==='GET')return Response.json({serverTime:now,messages:await store.recent(now)},{headers});
    const body=await request.text();if(body.length>4096)return Response.json({error:'Message too large'},{status:413,headers});
    let packet;try{packet=validateChat(JSON.parse(body));}catch(error){return Response.json({error:error.message},{status:400,headers});}
    const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(packet.token)),session=[...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,'0')).join('').slice(0,24);
    const message=await store.send(session,packet,now);
    if(!message)return Response.json({error:'Please wait a second before sending another message.'},{status:429,headers:{...headers,'Retry-After':'1'}});
    return Response.json({serverTime:now,message},{status:201,headers});
  }catch{return Response.json({error:'World chat is temporarily unavailable. Try again shortly.'},{status:503,headers});}
};}
