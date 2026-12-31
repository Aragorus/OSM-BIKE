// A hosting firewall can throttle all dynamic endpoints together. Share its
// cooldown with chat, presence and the welcome roster, including other tabs.
export class ServerConnection {
  constructor({now=()=>Date.now(),random=()=>Math.random(),storage=()=>globalThis.localStorage,key='wowbike-server-cooldown:'+new URL('./',import.meta.url).pathname}={}){Object.assign(this,{now,random,storage,key});this.until=0;this.strikes=0;}
  remaining(){try{const saved=JSON.parse(this.storage()?.getItem(this.key)||'null');if(saved?.until>this.until&&saved.until<this.now()+86400000){this.until=saved.until;this.strikes=Math.max(this.strikes,saved.strikes||0);}}catch{}return Math.max(0,this.until-this.now());}
  check(){const ms=this.remaining();if(ms){const e=new Error(`Server is busy. Retrying in ${Math.ceil(ms/1000)} seconds.`);e.retryAfter=ms;throw e;}}
  observe(response){
    if(response.status!==429&&response.status!==503){if(response.ok&&!this.remaining())this.strikes=0;return;}
    this.remaining();this.strikes++;
    const raw=response.headers.get('Retry-After'),seconds=raw===null?NaN:Number(raw),date=Date.parse(raw),specified=Number.isFinite(seconds)?seconds*1000:Number.isFinite(date)?date-this.now():0;
    const html=(response.headers.get('Content-Type')||'').includes('text/html');
    const base=html||!raw?30000:1000;
    const delay=Math.max(specified,Math.min(300000,base*2**Math.min(this.strikes-1,8)))+Math.floor(this.random()*1000);
    this.until=Math.max(this.until,this.now()+delay);
    try{this.storage()?.setItem(this.key,JSON.stringify({until:this.until,strikes:this.strikes}));}catch{}
  }
}
export const serverConnection=new ServerConnection();
export async function serverFetch(url,options,fetcher=(...args)=>fetch(...args)){
  serverConnection.check();const response=await fetcher(url,options);serverConnection.observe(response);
  if(response.status===429||response.status===503){await response.body?.cancel();serverConnection.check();}
  return response;
}
