import {RouteRecording,routeProgress,durationText,sharedRouteSamples} from './ride-session.js?v=0.1.0-alpha.3-outland';
import {START_LOCATIONS} from './start-locations.js?v=0.1.0-alpha.3-outland';
import {GRADIENT_MULTIPLIER} from './gradient.js?v=real-grade1';
import {smoothNavigationRoute} from './route-path.js?v=0.1.0-alpha.3-outland';
import {SavedCyclingPlans,RouteMenuPreferences,recordedTrack} from './saved-cycling-plans.js?v=route-library1';
const $=id=>document.getElementById(id),DRAFT_KEY='wowbike-route-draft-v1';
export class Routes{
  constructor(options){this.options=options;this.endpoint='./routes.php';this.recorder=new RouteRecording();this.saved=new SavedCyclingPlans();this.menuPreferences=new RouteMenuPreferences();this.lastSample=-1;this.lastBackup=0;this.lastProgress=0;
    try{const draft=JSON.parse(localStorage.getItem(DRAFT_KEY));if(Array.isArray(draft?.points)&&draft.points.length>0&&draft.points.length<=21601&&/^[a-f0-9]{32}$/.test(draft.id||'')&&(START_LOCATIONS.some(l=>l.id===draft.location)||draft.location==='earth'&&Array.isArray(draft.earthOrigin))){this.recorder.draft=draft;this.backedUp=true;$('route-title').value=draft.title||'';}}catch{}
    $('browse-routes').onclick=()=>this.open();$('close-routes').onclick=()=>this.close();$('record-route').onclick=()=>this.toggleRecord();$('save-route').onclick=()=>this.save();$('discard-route').onclick=()=>{this.recorder.recording=false;this.recorder.draft=null;this.backup();this.render();};$('reload-routes').onclick=()=>this.list();$('restore-shared-routes').onclick=()=>{try{this.menuPreferences.restore('shared:');this.list();}catch(e){$('routes-status').textContent=e.message;}};$('more-routes').onclick=()=>this.list(true);$('stop-following').onclick=()=>{this.following=null;this.progress=null;this.render();};$('route-title').oninput=()=>{if(this.recorder.draft){this.recorder.draft.title=$('route-title').value;this.backup();}};
    document.addEventListener('visibilitychange',()=>{if(document.hidden)this.backup();});window.addEventListener('pagehide',()=>this.backup());this.render();
  }
  async api(path='',body){const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),20000);try{const response=await fetch(this.endpoint+path,{method:body?'POST':'GET',headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined,cache:'no-store',signal:controller.signal});let data;try{data=await response.json();}catch{throw Error('Shared route service is unavailable');}if(!response.ok)throw Error(data.error||'Could not load routes');return data;}finally{clearTimeout(timer);}}
  async saveRide(draft,title,{geo}={}){
    if(draft?.usedTransport)throw Error('Save cycling sections with route recording on land. A dock transfer cannot be saved as one cycling route.');
    // One navigation sample per second is sufficient for replay, and avoids
    // filling the browser quota with the 5 Hz workout telemetry.
    const points=sharedRouteSamples(draft?.points||[]);
    const last=draft?.points?.at(-1);
    if(last&&points.length&&last[0]>points.at(-1)[0]&&last.slice(1,4).some((v,i)=>v!==points.at(-1)[i+1])){
      if(points.length<21601)points.push([...last]);
      else points[points.length-1]=[...last];
    }
    if(points.length<2)throw Error('Ride a little farther before saving a route.');
    const saved={...draft,points};
    if(geo||draft.location==='earth')return this.saved.saveTrack({coords:recordedTrack(saved,geo)},title,'recording',draft.id);
    // Keep traditional non-geographic rides replayable without requiring PHP.
    return this.saved.saveLegacy(saved,title);
  }
  async shareRide(route){
    if(route.kind!=='legacy')throw Error('Only traditional map routes can currently be shared to the server.');
    const points=sharedRouteSamples(route.points);
    if(points.length<2)throw Error('Ride a little farther before sharing a route.');
    const data=await this.api('',{...route,points,title:route.title.slice(0,64),id:route.id,token:this.options.getToken()});
    await this.list(false,true);return data.route;
  }
  open(){this.options.onOpen();$('routes-panel').hidden=false;this.options.refreshLocal?.();this.render();this.list();}
  close(){$('routes-panel').hidden=true;}
  backup(){try{if(this.recorder.draft)localStorage.setItem(DRAFT_KEY,JSON.stringify(this.recorder.draft));else localStorage.removeItem(DRAFT_KEY);this.backedUp=true;}catch{this.backedUp=false;}}
  stopForReset(message='Route recording stopped before resetting or flying. You can still save it.'){this.progress=null;if(this.recorder.recording){this.recorder.stop(performance.now(),this.options.getState());this.backup();if(message)this.options.notify(message);this.render();}}
  toggleRecord(){if(this.recorder.recording){this.recorder.stop(performance.now(),this.options.getState());this.backup();this.render();return;}if(this.recorder.draft?.points.length){this.open();return;}const state=this.options.getState(),location=this.options.getLocation();if(!state||!this.options.isJoined()){this.options.notify('Join a ride before recording a route.');return;}this.recorder.start(location.id,this.options.getAuthor(),performance.now(),state);$('route-title').value=location.label+' ride';this.recorder.draft.title=$('route-title').value;this.recorder.draft.token=this.options.getToken();const geo=this.options.getGeo?.();if(location.id==='earth'&&geo)this.recorder.draft.earthOrigin=geo(0,0);this.backup();this.render();this.options.notify('Recording your route once per second.');}
  update(now){const wasRecording=this.recorder.recording;if(this.recorder.sample(now,this.options.getState())||wasRecording&&!this.recorder.recording)this.render();if(this.recorder.recording&&now-this.lastBackup>=5000){this.lastBackup=now;this.backup();}if(this.following&&now-this.lastProgress>500){this.lastProgress=now;const state=this.options.getState();if(state){this.progress=routeProgress(this.following.points,state.x,state.z,this.progress?.index??this.following.startIndex??null);this.renderNavigation();}}}
  async save(){
    const draft=this.recorder.draft;if(!draft||draft.points.length<2)return;
    const title=$('route-title').value.trim();if(!title){$('route-title').reportValidity();return;}
    if(this.recorder.recording)this.recorder.stop(performance.now(),this.options.getState());
    this.saving=true;this.render();$('routes-status').textContent='Saving route.';
    try{
      const data=await this.saveRide(draft,title);this.recorder.draft=null;this.backup();
      this.options.refreshLocal?.();$('routes-status').textContent='Saved "'+data.title+'" in Saved routes.';
    }catch(e){$('routes-status').textContent=e.message+(this.backedUp?' Your recording is still saved on this device.':' Your recording is still available in this tab.');}
    finally{this.saving=false;this.render();}
  }
  async list(more=false,keepStatus=false){
    const generation=(this.listGeneration||0)+1;this.listGeneration=generation;
    const current=this.options.isJoined()?this.options.getLocation()?.id:null,location=current==='earth'?null:current,offset=more?this.nextOffset:0;
    const list=$('route-list');if(!more)list.replaceChildren();if(!keepStatus)$('routes-status').textContent='Loading shared routes.';
    try{
      const hidden=this.menuPreferences.hidden();
      $('restore-shared-routes').hidden=![...hidden].some(id=>id.startsWith('shared:'));
      const params=new URLSearchParams();if(location)params.set('location',location);if(offset)params.set('offset',offset);
      const data=await this.api('?'+params);if(generation!==this.listGeneration)return;
      for(const route of data.routes){
        if(hidden.has('shared:'+route.id))continue;
        const row=document.createElement('div');row.className='route-row';
        const info=document.createElement('div'),name=document.createElement('strong'),details=document.createElement('small'),actions=document.createElement('div'),button=document.createElement('button'),hide=document.createElement('button');
        name.textContent=route.title;details.textContent=[START_LOCATIONS.find(l=>l.id===route.location)?.label||route.location,route.author,(route.distance/1000).toFixed(2)+' km',Math.round(route.gain*GRADIENT_MULTIPLIER)+' m climb',durationText(route.duration)].join(' · ');
        info.append(name,details);button.type=hide.type='button';button.textContent='Follow';button.onclick=()=>this.follow(route.id,button);
        hide.textContent='Hide';hide.setAttribute('aria-label','Hide shared route '+route.title);
        hide.onclick=()=>{try{this.menuPreferences.hide('shared:'+route.id);row.remove();$('restore-shared-routes').hidden=false;$('routes-status').textContent='Hidden from this device. The shared route is still available to other riders.';}catch(e){$('routes-status').textContent=e.message;}};
        actions.className='route-choices';actions.append(button,hide);row.append(info,actions);list.append(row);
      }
      this.nextOffset=data.nextOffset;$('more-routes').hidden=this.nextOffset===null;
      if(!keepStatus)$('routes-status').textContent=list.children.length?'':data.routes.length?'No visible shared routes.':location?'No routes here yet.':'No routes yet.';
    }catch(e){if(generation===this.listGeneration)$('routes-status').textContent=e.message;}
  }
  followSaved(route){
    const navigation=smoothNavigationRoute(route);
    if(this.options.onFollow(navigation)===false)return false;
    this.following=navigation;this.progress=null;this.render();this.close();
    this.options.notify('Following '+navigation.title+' — the gold line marks your route.');return true;
  }
  async follow(id,button){
    button.disabled=true;try{const data=await this.api('?id='+encodeURIComponent(id));this.followSaved(data.route);}
    catch(e){$('routes-status').textContent=e.message;}finally{button.disabled=false;}
  }
  render(){const draft=this.recorder.draft,recording=this.recorder.recording,joined=this.options.isJoined();$('route-recording-controls').hidden=!joined&&!draft;$('route-title').disabled=!!this.saving;$('record-route').disabled=!joined&&!recording||this.saving;$('record-route').textContent=recording?'Stop recording':draft?.points.length?'Recording ready to save':'Start recording';if(draft?.points.length&&!recording)$('record-route').disabled=true;$('save-route').disabled=!draft||draft.points.length<2||this.saving;$('discard-route').disabled=!draft||this.saving;$('recording-status').textContent=draft?`${recording?'Recording':'Recording ready'} · ${draft.points.length} samples · ${durationText(draft.points.at(-1)?.[0]||0)} · ${this.backedUp?'backed up on this device':'kept in memory until saved'}`:'';this.renderNavigation();}
  renderNavigation(){
    const bar=$('route-progress'),route=this.following;
    bar.hidden=$('stop-following').hidden=!route;
    if(!route)return;
    const {travelled=0,remaining=0}=this.progress??{};
    const total=travelled+remaining;
    bar.value=total>0?travelled/total:0;
    bar.setAttribute('aria-label','Route progress · '+route.title);
  }
  draw(context,worldX,worldZ,pixelsPerUnit,radius){if(!this.following)return;const points=this.following.points;context.beginPath();let last=-2;for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i];if(Math.max(a[1],b[1])<worldX-radius||Math.min(a[1],b[1])>worldX+radius||Math.max(a[3],b[3])<worldZ-radius||Math.min(a[3],b[3])>worldZ+radius)continue;if(last!==i-1)context.moveTo((worldX-a[1])*pixelsPerUnit,(worldZ-a[3])*pixelsPerUnit);context.lineTo((worldX-b[1])*pixelsPerUnit,(worldZ-b[3])*pixelsPerUnit);last=i;}context.strokeStyle='#13271d';context.lineWidth=5;context.stroke();context.strokeStyle='#ffdc72';context.lineWidth=2.5;context.stroke();const start=points[0];context.beginPath();context.arc((worldX-start[1])*pixelsPerUnit,(worldZ-start[3])*pixelsPerUnit,4,0,Math.PI*2);context.fillStyle='#ffdc72';context.fill();}
}
