import {readRoadDocument,ROAD_EDIT_BUILD} from './road-edits.js?v=0.1.0-alpha.3-outland';
import {readRoadRemovals} from './road-removals.js?v=0.1.0-alpha.3-outland';

export class SharedRoads{
  endpoint='./shared-roads.php';
  token=null;
  async request(packet,token=this.token,endpoint=this.endpoint){
    const response=await fetch(endpoint,packet?{
      cache:'no-store',signal:AbortSignal.timeout(20000),
      method:'POST',headers:{'Content-Type':'application/json',...(token&&{Authorization:'Bearer '+token})},
      body:JSON.stringify(packet)
    }:{cache:'no-store',signal:AbortSignal.timeout(20000)});
    const body=await response.json();
    if(!response.ok){
      if(response.status===403&&token===this.token)this.token=null;
      throw Error(body.error||'Shared road server unavailable.');
    }
    return body;
  }
  async list(){
    const body=await this.request();
    return {roads:readRoadDocument(body).roads,removed:readRoadRemovals(body.removed)};
  }
  async network(mapId){
    const body=await this.request(null,null,this.endpoint+'?network='+mapId);
    if(body.graph?.mapId!==mapId||!Array.isArray(body.graph.nodes)||!Array.isArray(body.graph.edges))
      throw Error('The server did not return this road network.');
    return {graph:body.graph,defaults:readRoadDocument(body.defaults),
      roads:readRoadDocument(body).roads,removed:readRoadRemovals(body.removed)};
  }
  async timeTrials(){return (await this.request(null,null,this.endpoint+'?timeTrials=1')).changes;}
  createTimeTrial(route){return this.request({action:'create-time-trial',route});}
  deleteTimeTrial(id){return this.request({action:'delete-time-trial',id});}
  async setTime(minute){
    if(!this.token)throw Error('Use admin on to change the time for everyone.');
    return this.request({action:'set-time',minute});
  }
  async importRoads(value){
    const document=readRoadDocument(value);
    const body=await this.request({action:'import',document});
    return {roads:readRoadDocument(body).roads,removed:readRoadRemovals(body.removed)};
  }
  // Read old storage only for migration, never as part of the road network.
  async migrateLegacy(storage){
    if(this.migration)return this.migration;
    this.migration=this.migrateLegacyOnce(storage);
    try{return await this.migration;}finally{this.migration=null;}
  }
  async migrateLegacyOnce(storage){
    const key='wowbike-road-edits-'+ROAD_EDIT_BUILD;
    const saved=storage?.getItem(key);
    if(!saved)return null;
    if(!this.token)throw Error('Older roads on this device need migration. Enable admin rights to save them on the server.');
    const result=await this.importRoads(readRoadDocument(saved));
    // A different open tab may still be running the old editor.
    if(storage.getItem(key)!==saved)throw Error('Older road edits changed during migration. Reopen the map to retry.');
    storage.removeItem(key);
    return result;
  }
  publish(road,{allowUnanchored=false}={}){return this.request({action:'publish',road,...(allowUnanchored&&{allowUnanchored:true})});}
  replace(road,before){return this.request({action:'replace-road',road,before});}
  split(roads,before){return this.request({action:'split-road',roads,before});}
  replaceBase(key,roads){return this.request({action:'replace-base-road',key,roads});}
  merge(road,sources){return this.request({action:'merge-roads',road,sources});}
  async remove(mapId,key){
    return readRoadRemovals((await this.request({action:'remove',mapId,key})).removed);
  }
  command(message,notify){
    const action=message.trim().toLowerCase();
    if(!['admin on','admin off'].includes(action))return false;
    if(action==='admin off'){
      this.prompt?.close();
      this.generation=(this.generation??0)+1;
      const token=this.token;
      this.token=null;
      if(token)this.request({action},token).catch(error=>notify(error.message));
      notify('Route editor access is off.');
    }else queueMicrotask(()=>this.signIn(notify));
    return true;
  }
  signIn(notify){
    if(this.prompt?.open)return;
    const generation=this.generation=(this.generation??0)+1;
    const dialog=document.createElement('dialog'),form=document.createElement('form');
    const label=document.createElement('label'),input=document.createElement('input');
    const submit=document.createElement('button'),cancel=document.createElement('button');
    label.textContent='Route editor password';
    input.type='password';input.autocomplete='current-password';input.maxLength=256;input.required=true;
    submit.type='submit';submit.textContent='Enable editor access';
    cancel.type='button';cancel.textContent='Cancel';cancel.onclick=()=>dialog.close();
    label.append(input);form.append(label,submit,cancel);dialog.append(form);document.body.append(dialog);
    dialog.addEventListener('close',()=>{this.prompt=null;dialog.remove();},{once:true});
    form.onsubmit=async event=>{
      event.preventDefault();
      const password=input.value;
      input.value='';
      dialog.close();
      try{
        const {token}=await this.request({action:'admin on',password},null);
        if(this.generation===generation){
          this.token=token;
          notify('Route editor access is on. Roads save on the server for everyone.');
        }else await this.request({action:'admin off'},token);
      }catch(error){notify(error.message);}
    };
    this.prompt=dialog;dialog.showModal();input.focus();
  }
}
