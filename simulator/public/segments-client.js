import {drawTrialProfile,trialProgress} from './trial-profile.js?v=0.1.0-alpha.3-outland';
import {renderSegmentLeaderboard} from './segment-leaderboard.js?v=0.1.0-alpha.3-outland';
import {fetchAsset} from './assets.js?v=0.1.0-alpha.3-outland';
import {gateCrossing,SegmentReplay} from './segment-tracker.js?v=0.1.0-alpha.3-outland';
import {durationText} from './ride-session.js?v=0.1.0-alpha.3-outland';
import {worldUnits} from './units.js?v=0.1.0-alpha.3-outland';
import {prepareTimeTrial,timeTrialCatalog} from './time-trial-routes.js?v=0.1.0-alpha.3-outland';
const $=id=>document.getElementById(id);
// The Stormwind Crit flag uses a 0.7 scale, with roughly six metres between the posts.
const START_FLAG_WIDTH=6;
const sample=(seconds,state)=>[seconds,state.x,state.y,state.z,
  Number.isFinite(state.power)?state.power:null,Number.isFinite(state.heartRate)?state.heartRate:null,0];
export const segmentTime=seconds=>{const text=durationText(seconds);return seconds<3600?text.slice(3):text;};
const metric=(value,suffix,digits=0)=>Number.isFinite(value)?value.toFixed(digits)+suffix:'—';
function cells(row,values){for(const value of values){const td=document.createElement('td');td.textContent=value;row.append(td);}}
export function renderSegmentResults(results){
  const body=$('summary-segment-results');body.replaceChildren();$('summary-segments').hidden=false;$('summary-segment-count').textContent=String(results.length);$('summary-segments-empty').hidden=!!results.length;$('summary-segment-table').hidden=!results.length;$('summary-retry-segments').hidden=!results.some(r=>r.status?.startsWith('Not saved'));
  for(const result of results){const row=document.createElement('tr');cells(row,[result.name,metric(result.distance/1000,' km',2),segmentTime(result.duration),metric(result.speed,' km/h',1),metric(result.averageGradient,'%',1),metric(result.averagePower,' W'),metric(result.averageHeartRate,' BPM')]);
    const status=document.createElement('small');status.textContent=result.status||'Saving.';row.firstChild.append(document.createElement('br'),status);body.append(row);}
}
export class Segments{
  constructor({onTrial=()=>{},onTrialEnd=()=>{},onChange=()=>{},notify=()=>{},sharedRoads,onCatalog=()=>{}}){
    Object.assign(this,{onTrial,onTrialEnd,onChange,notify,sharedRoads,onCatalog});this.endpoint='./segments.php';this.results=[];this.ready=this.load();
    $('summary-retry-segments').onclick=()=>{for(const result of this.results)if(result.status!=='Saved')this.save(result);};
    $('trial-cancel').onclick=()=>this.cancel();
    $('segment-leaderboard-close').onclick=()=>this.closeLeaderboard();
    $('segment-leaderboard-retry').onclick=()=>{const result=this.completedResult;if(!result)return;if(result.status!=='Saved')void this.save(result);else void this.loadLeaderboard(result);};
  }
  async load(){
    try{
      const url=new URL('./data/segments.json',import.meta.url);
      url.search=new URL(import.meta.url).search;
      const r=await fetchAsset(url.href);
      if(!r.ok)throw Error('Segment map unavailable');
      this.baseCatalog=await r.json();
      this.applyChanges(this.pendingChanges??[]);
      void this.refresh();
      return this.catalog;
    }catch(error){this.error=error.message;return null;}
  }
  applyChanges(changes){
    if(!Array.isArray(changes))return;
    this.revision=(this.revision??0)+1;
    if(!this.baseCatalog){this.pendingChanges=changes;return;}
    const signature=JSON.stringify(changes);
    if(this.signature===signature)return;
    this.signature=signature;
    this.catalog=timeTrialCatalog(this.baseCatalog,changes);
    this.definitions=this.catalog.segments.filter(segment=>segment.trial).map(prepareTimeTrial);
    if(this.attempt&&!this.definitions.some(route=>route.id===this.attempt.segment.id)){
      this.cancel();
      this.notify('This time trial was removed.');
    }
    this.onCatalog(this.catalog,this.definitions);
  }
  async refresh(){
    if(!this.baseCatalog||!this.sharedRoads||this.refreshing)return;
    this.nextRefresh=performance.now()+30000;
    const revision=this.revision;
    this.refreshing=true;
    try{
      const changes=await this.sharedRoads.timeTrials();
      if(revision===this.revision)this.applyChanges(changes);
    }catch(error){console.warn('Shared time trials',error);}
    finally{this.refreshing=false;}
  }
  poll(now){if(now>=(this.nextRefresh??0))void this.refresh();}
  setRiderWeight(weight){
    if(!this.running||!this.identity||this.identity.riderWeight===weight)return;
    if(this.attempt){this.cancel();this.notify('Time trial cancelled: rider weight changed. Cross the start again to retry.');}
    this.identity.riderWeight=weight;
  }
  async api(input,query=''){const r=await fetch(this.endpoint+query,{method:input?'POST':'GET',cache:'no-store',credentials:'same-origin',headers:input?{'Content-Type':'application/json'}:undefined,body:input?JSON.stringify(input):undefined,signal:AbortSignal.timeout(20000)});let data;try{data=await r.json();}catch{throw Error('Segment server unavailable');}if(!r.ok)throw Error(data.error||'Segment server unavailable');return data;}
  start({mapId,player,riderWeight,token}){
    this.closeLeaderboard();this.cancel();this.identity={mapId,player,riderWeight,token};
    this.results=[];this.running=true;renderSegmentResults([]);
  }
  checkStart(now,state){
    const previous=this.beforeStart;
    this.beforeStart=state.startAllowed?{now,state}:null;
    if(!this.beforeStart||!previous||now<=previous.now||now-previous.now>1000)return;
    const a=sample(0,previous.state),b=sample((now-previous.now)/1000,state);
    let first=null;
    for(const segment of this.definitions??[]){
      if(segment.mapId!==this.identity.mapId)continue;
      const start=segment.points[0];
      if(Math.hypot(state.x-start[0],state.z-start[2])>worldUnits(50))continue;
      const crossing=gateCrossing(a,b,start,segment.startDirection,Math.min(segment.gateWidth,START_FLAG_WIDTH));
      if(crossing!==null&&(!first||crossing<first.crossing))first={segment,crossing};
    }
    if(!first)return;
    const replay=new SegmentReplay(first.segment);
    replay.push(a);replay.push(b);
    if(replay.invalid||replay.started===undefined)return;
    this.closeLeaderboard();this.attempt=replay;
    this.attemptOrigin=previous.now;
    this.lastSample=now;
    
    this.beforeStart=null;
    this.onTrial(first.segment);
    this.renderAttempt();
  }
  renderAttempt(){
    const replay=this.attempt;
    $('trial-status').hidden=!replay;
    if(!replay)return;
    const label=replay.segment.name;
    const heading=$('segment-hud');
    if(heading.textContent!==label)heading.textContent=label;
    $('trial-time').textContent=segmentTime(replay.previous[0]-replay.started);
    const {fraction,remaining}=trialProgress(replay.segment,replay.progress);
    $('trial-remaining').textContent=(remaining/1000).toFixed(2)+' km';
    drawTrialProfile($('trial-profile'),replay.segment,replay.progress);
    $('trial-progress').value=fraction;
    $('trial-percent').textContent=Math.min(99,Math.floor(fraction*100))+'%';
  }
  update(now,state,force=false){
    if(!this.running)return;
    if(!this.attempt){
      if(!force)this.checkStart(now,state);
      return;
    }
    
    if((!force&&now-this.lastSample<1000)||now<=this.lastSample)return;
    const row=sample((now-this.attemptOrigin)/1000,state);
    this.lastSample=now;
    const replay=this.attempt;
    replay.push(row);
    if(replay.result){
      const result={...replay.result,id:crypto.randomUUID().replaceAll('-',''),samples:replay.samples.map(p=>[...p]),identity:{...this.identity},practice:false,status:'Saving.'};
      this.results.push(result);
      this.notify(result.name+' - '+segmentTime(result.duration));
      this.cancel();
      this.completedResult=result;this.showLeaderboard(result,[],'Saving your result.');
      void this.save(result);
      this.onChange(this.results);
    }else if(replay.invalid){
      this.notify('Time trial ended. Cross the start flag again to retry.');
      this.cancel();
    }else this.renderAttempt();
  }
  cancel(){
    const hadAttempt=Boolean(this.attempt);
    this.attempt=null;this.lastSample=-Infinity;this.beforeStart=null;
    this.renderAttempt();
    if(hadAttempt)this.onTrialEnd();
  }

  showLeaderboard(result,rows=[],status=''){
    renderSegmentLeaderboard(result,rows,status);
    clearTimeout(this.leaderboardTimer);
    this.leaderboardTimer=setTimeout(()=>this.closeLeaderboard(),10000);
    this.leaderboardTimer.unref?.();
  }
  closeLeaderboard(){clearTimeout(this.leaderboardTimer);this.leaderboardTimer=null;this.completedResult=null;this.leaderboardRequest=(this.leaderboardRequest??0)+1;const panel=$('segment-leaderboard');if(panel)panel.hidden=true;}
  async loadLeaderboard(result){
    const request=this.leaderboardRequest=(this.leaderboardRequest??0)+1;
    try{
      const data=await this.api(undefined,'?segment='+encodeURIComponent(result.segmentId));
      if(this.completedResult!==result||request!==this.leaderboardRequest)return;
      if(data.segmentId!==result.segmentId||!Array.isArray(data.results))throw Error('Invalid leaderboard response');
      this.showLeaderboard(result,data.results,data.results.length?'Top 10 recorded efforts':'No recorded efforts yet.');
    }catch(error){if(this.completedResult===result&&request===this.leaderboardRequest)this.showLeaderboard(result,[],'Leaderboard unavailable: '+error.message+' Use Retry.');}
  }

  finish(now,state){this.update(now,state,true);this.running=false;this.cancel();return this.results;}
  async save(result){if(result.saving)return;result.saving=true;result.status='Saving…';this.onChange(this.results);try{await this.api({id:result.id,token:result.identity.token,segmentId:result.segmentId,player:result.identity.player,riderWeight:result.identity.riderWeight,samples:result.samples});result.status='Saved';if(this.completedResult===result)void this.loadLeaderboard(result);}catch(error){if(this.completedResult===result)this.showLeaderboard(result,[],'Your result was not saved: '+error.message+' Use Retry.');result.status='Not saved · '+error.message;}finally{result.saving=false;this.onChange(this.results);}}
}
