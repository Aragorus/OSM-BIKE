import {serverConnection,serverFetch} from './server-connection.js?v=0.1.0-alpha.3-outland';
export const CHAT_LIFETIME=120000;
export const liveMessages=(messages,now)=>messages.filter(m=>m.created>now-CHAT_LIFETIME).sort((a,b)=>a.id-b.id).slice(-100);
export class WorldChat{
  constructor({onOpen,onClose,canOpen,onCommand}){
    Object.assign(this,{onOpen,onClose,canOpen,onCommand});this.endpoint='./chat.php';this.messages=[];this.offset=0;this.generation=0;
    this.panel=document.getElementById('world-chat');this.log=document.getElementById('chat-log');this.form=document.getElementById('chat-form');this.input=document.getElementById('chat-input');this.status=document.getElementById('chat-status');this.button=document.getElementById('chat-toggle');
    this.button.onclick=()=>this.open();this.form.onsubmit=e=>{e.preventDefault();this.send();};
    this.key=e=>{
      if(this.editing){e.stopPropagation();if(e.isComposing)return;if(e.code==='Escape'){e.preventDefault();this.close(true);}else if(e.code==='Enter'||e.code==='NumpadEnter'){e.preventDefault();if(!e.repeat)this.send();}return;}
      if(!this.active||e.repeat||e.isComposing||!['Enter','NumpadEnter'].includes(e.code)||e.target.closest?.('input,textarea,select,button,a,[contenteditable=true]')||!this.canOpen())return;
      e.preventDefault();e.stopPropagation();this.open();
    };
    window.addEventListener('keydown',this.key,true);
    this.visibility=()=>{if(!document.hidden&&this.active){this.prune();this.poll();}};document.addEventListener('visibilitychange',this.visibility);
  }
  start({token,name,sharedTransport=false}){this.stop();this.token=token;this.name=name;this.sharedTransport=sharedTransport;this.failures=0;this.retryAt=0;this.active=true;this.panel.hidden=false;this.status.textContent='';if(!sharedTransport){this.poll();this.pollTimer=setInterval(()=>{if(!document.hidden)this.poll();},2000);}this.expiryTimer=setInterval(()=>this.prune(),1000);}
  stop(){this.active=false;this.generation++;clearInterval(this.pollTimer);clearInterval(this.expiryTimer);this.reader?.abort();this.writer?.abort();this.reader=this.writer=null;this.pending=false;this.input.readOnly=false;this.form.querySelector('button').disabled=false;this.close(true,false);this.messages=[];this.render();this.panel.hidden=true;this.outgoing=null;}
  open(){if(!this.active||!this.canOpen())return;this.editing=true;this.panel.classList.add('editing');this.form.hidden=false;this.button.setAttribute('aria-expanded','true');this.onOpen();this.prune();this.input.focus({preventScroll:true});this.log.scrollTop=this.log.scrollHeight;}
  close(clear=false,focus=true){const wasEditing=this.editing;this.editing=false;this.panel.classList.remove('editing');this.form.hidden=true;this.button.setAttribute('aria-expanded','false');if(clear)this.input.value='';if(wasEditing&&focus)this.onClose();}
  accept(messages,serverTime){
    if(Number.isFinite(serverTime))this.offset=serverTime-Date.now();
    const byId=new Map(this.messages.map(m=>[m.id,m]));
    for(const m of messages||[])if(Number.isSafeInteger(m.id)&&m.id>0&&typeof m.name==='string'&&typeof m.message==='string'&&Number.isFinite(m.created))byId.set(m.id,m);
    this.messages=liveMessages([...byId.values()],Date.now()+this.offset);this.render();
  }
  prune(){const next=liveMessages(this.messages,Date.now()+this.offset);if(next.length!==this.messages.length){this.messages=next;this.render();}}
  render(){
    const bottom=this.log.scrollHeight-this.log.scrollTop-this.log.clientHeight<30,ids=new Set(this.messages.map(m=>String(m.id))),existing=new Set();
    for(const row of [...this.log.children])if(!ids.has(row.dataset.messageId))row.remove();else existing.add(row.dataset.messageId);
    for(const m of this.messages){if(existing.has(String(m.id)))continue;const row=document.createElement('p'),name=document.createElement('strong'),body=document.createElement('span');row.dataset.messageId=String(m.id);name.textContent='[World] '+m.name+': ';body.textContent=m.message;row.append(name,body);this.log.append(row);}if(bottom||!this.editing)this.log.scrollTop=this.log.scrollHeight;
  }
  async request(method,body,signal){
    const response=await serverFetch(this.endpoint,{method,headers:body?{'Content-Type':'application/json'}:undefined,body:body?JSON.stringify(body):undefined,cache:'no-store',signal});let data;try{data=await response.json();}catch{throw Error('World chat is unavailable. Try again shortly.');}if(!response.ok)throw Error(data.error||'World chat is unavailable.');return data;
  }
  async poll(){
    if(!this.active||this.reader||this.sharedTransport||serverConnection.remaining()||Date.now()<(this.retryAt||0))return;const generation=this.generation,controller=new AbortController();this.reader=controller;const timer=setTimeout(()=>controller.abort(),8000);
    try{const data=await this.request('GET',null,controller.signal);if(generation!==this.generation)return;this.failures=0;this.retryAt=0;this.accept(data.messages,data.serverTime);if(!this.pending)this.status.textContent='';}
    catch(error){if(generation===this.generation){this.failures=(this.failures||0)+1;this.retryAt=Date.now()+Math.min(30000,2000*2**Math.min(this.failures-1,4));if(!this.pending)this.status.textContent=error.retryAfter?'Server busy · reconnecting…':'Chat unavailable · retrying…';}}
    finally{clearTimeout(timer);if(this.reader===controller)this.reader=null;}
  }
  async send(){
    if(!this.active||this.pending)return;const message=this.input.value.trim();if(!message){this.close();return;}
    if(this.onCommand?.(message)){this.input.value='';this.status.textContent='';this.outgoing=null;this.close();return;}
    if([...message].length>280){this.status.textContent='Keep messages to 280 characters.';return;}
    if(this.outgoing?.message!==message)this.outgoing={token:this.token,name:this.name,message,clientId:crypto.randomUUID().replaceAll('-','')};
    this.pending=true;this.input.readOnly=true;this.form.querySelector('button').disabled=true;this.status.textContent='Sending…';const generation=this.generation,controller=new AbortController();this.writer=controller;const timer=setTimeout(()=>controller.abort(),10000);
    try{const data=await this.request('POST',this.outgoing,controller.signal);if(generation!==this.generation)return;this.accept([data.message],data.serverTime);this.outgoing=null;this.input.value='';this.status.textContent='';this.close();}
    catch(error){if(generation===this.generation)this.status.textContent=error.name==='AbortError'?'Message not confirmed. Press Enter to retry.':error.message;}
    finally{clearTimeout(timer);if(this.writer===controller){this.writer=null;this.pending=false;this.input.readOnly=false;this.form.querySelector('button').disabled=false;if(this.editing)this.input.focus({preventScroll:true});}}
  }
  dispose(){this.stop();window.removeEventListener('keydown',this.key,true);document.removeEventListener('visibilitychange',this.visibility);}
}
