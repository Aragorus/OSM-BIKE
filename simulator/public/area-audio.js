import {fetchAsset} from './assets.js?v=0.1.0-alpha.3-outland';
import {RecordedTyreAudio,RECORDED_GRAVEL_URL,GAME_TYRE_GAIN,gameTyreState} from './recorded-tyre-audio.js?v=0.1.0-alpha.3-outland';

// Reuse pinned native ambience from a neighbouring region where the area table
// has no assignment. Unknown terrain keeps its last known region in AreaAudio.
const AMBIENCE_NEIGHBOURS={21:1,308:214,377:14,408:33,1583:25,1584:25,1941:440,16756:130,17065:130,17066:214};
export function playableSoundKit(manifest,id){const kit=manifest.kits[id];return Boolean(kit?.volume>0&&kit.entries?.some(e=>e.file&&e.volume>0&&(!manifest.files||manifest.files[e.file])));}
export function resolveAreaAudio(manifest,areaId,wmo=null,night=false,mapId=0){
  const overrides=[];if(wmo){const root=manifest.roots[wmo.root];for(const group of new Set([wmo.group,-1])){const entry=manifest.wmo.find(a=>a.root===root&&a.nameSet===(wmo.nameSet||0)&&a.group===group);if(entry)overrides.push(entry);}}
  const chain=[...overrides],visited=new Set();let area=manifest.areas[overrides.find(a=>a.area)?.area||areaId];
  while(area&&!visited.has(area.id)){chain.push(area);visited.add(area.id);area=manifest.areas[area.parent];}
  // WMO overrides can omit a field which is still supplied by the outdoor area.
  area=manifest.areas[areaId];while(area&&!visited.has(area.id)){chain.push(area);visited.add(area.id);area=manifest.areas[area.parent];}
  const phase=night?'night':'day',otherPhase=night?'day':'night',index=night?1:0;
  const kitFor=definition=>[definition?.[phase],definition?.[otherPhase]].find(id=>playableSoundKit(manifest,id))||0;
  const music=chain.map(a=>manifest.music[a.music]).find(m=>kitFor(m));
  const introEntry=chain.find(a=>playableSoundKit(manifest,manifest.intros[a.intro]?.kit)),introId=introEntry?.intro||0,intro=manifest.intros[introId];
  const neighbours=chain.map(a=>manifest.areas[AMBIENCE_NEIGHBOURS[a.id]]).filter(Boolean);
  const map=manifest.areas[areaId]?.map??mapId;
  const defaults=[manifest.areas[map===1?14:12],manifest.areas[214]];
  const ambienceKits=[...new Set([...chain,...neighbours,...defaults].map(a=>kitFor(manifest.ambience[a?.ambience])).filter(Boolean))];
  return{areaId,name:manifest.areas[areaId]?.name||'',musicKit:kitFor(music),ambienceKit:ambienceKits[0]||0,ambienceFallbackKits:ambienceKits.slice(1),introId,intro,min:Math.max(0,music?.min[index]||0),max:Math.max(0,music?.max[index]||0)};
}
export function chooseSound(kit,last,failed=new Set(),random=Math.random){const all=(kit?.entries||[]).filter(e=>!failed.has(e.file)&&e.volume>0),alternatives=all.filter(e=>e.file!==last),choices=alternatives.length?alternatives:all;if(!choices.length)return null;let weight=random()*choices.reduce((n,e)=>n+Math.max(1,e.weight),0);for(const entry of choices){weight-=Math.max(1,entry.weight);if(weight<=0)return entry;}return choices.at(-1);}

export class AreaAudio{
  constructor({fetcher=fetchAsset,createContext=()=>new(globalThis.AudioContext||globalThis.webkitAudioContext)(),createBikeAudio=typeof globalThis.Audio==='function'?(context=>new RecordedTyreAudio(context)):null,random=Math.random}={}){
    this.fetcher=fetcher;this.createContext=createContext;this.createBikeAudio=createBikeAudio;this.random=random;this.failed=new Set();this.lastFiles=new Map();this.introTimes=new Map();this.voices=new Set();this.spectatorSounds=new Map();this.spectatorPending=0;this.musicGeneration=0;this.ambienceGeneration=0;this.controller=new AbortController();this.active=false;this.profile=null;
  }
  load(build,options={}){
    const epoch=this.loadEpoch=(this.loadEpoch??0)+1;this.build=build;this.loadOptions=options;
    this.musicRequest?.abort();this.ambienceRequest?.abort();clearTimeout(this.musicTimer);
    this.musicGeneration++;this.ambienceGeneration++;this.musicLoading=this.ambienceLoading=false;
    this.retire('music',this.musicVoice);this.retire('ambience',this.ambienceVoice);this.musicVoice=this.ambienceVoice=null;
    this.manifest=null;this.profile=null;this.profileKey=null;this.lastArea=null;this.failed.clear();this.lastFiles.clear();this.introTimes.clear();
    this.ready=(async()=>{try{
      const url=new URL('./data/audio-manifest.json',import.meta.url);url.search=new URL(import.meta.url).search;
      let manifest=options.catalog;if(!manifest){const response=await this.fetcher(options.catalogUrl??url.href,this.controller.signal);if(!response.ok)throw Error('Audio catalog HTTP '+response.status);manifest=await response.json();}
      if(manifest.build!==build)throw Error('Audio and terrain builds must match');
      this.controller.signal.throwIfAborted();if(this.loadEpoch!==epoch)return;
      options.register?.(Object.keys(manifest.files??{}).map(Number));
      this.manifest=manifest;this.audioAssetUrl=options.assetUrl;this.rootResolver=options.rootResolver;this.error=false;
    }catch(error){if(error.name!=='AbortError'&&this.loadEpoch===epoch){this.error=true;console.warn('Regional area audio catalog unavailable',error);}}})();return this.ready;
  }
  // Called directly from the Join gesture before any network await, including
  // on iOS. Later gestures resume a context suspended by the browser.
  unlock(){if(this.disposed)return;try{if(!this.context)this.context=this.createContext();this.unlockBike();if(this.context.state==='suspended'&&!this.resuming){this.resuming=this.context.resume().then(()=>{if(this.active&&!this.musicVoice&&!this.musicLoading&&this.profile)this.scheduleMusic(0);}).catch(()=>{}).finally(()=>this.resuming=null);}}catch(error){if(!this.contextError){this.contextError=true;console.warn('Browser audio unavailable',error);}}}
  start({environment=true}={}){
    this.active=true;this.profileKey=null;this.lastArea=null;this.lastCheck=undefined;
    if(!environment){clearTimeout(this.musicTimer);this.profile=null;void this.playMusic(0);void this.playAmbience(0);}
  }
  // Start the muted media element inside the same gesture that unlocks Web Audio.
  // Later terrain/speed updates only change its level and pitch-preserving rate.
  unlockBike(){
    if(this.disposed||!this.createBikeAudio||this.bikeStarting||this.bikeUnavailable)return;
    try{
      if(!this.bikeAudio){this.bikeAudio=this.createBikeAudio(this.context);this.bikeAudio.setVolume(GAME_TYRE_GAIN);this.bikeAudio.update({active:false});}
      if(this.bikeLoaded&&this.bikeAudio.media.paused===false)return;
      const playback=this.bikeLoaded?this.bikeAudio.play():this.bikeAudio.load(RECORDED_GRAVEL_URL);
      this.bikeStarting=Promise.resolve(playback).then(()=>{this.bikeLoaded=true;}).catch(error=>{if(!this.disposed&&!this.hidden&&!this.bikeWarned){this.bikeWarned=true;console.warn('Recorded gravel could not start',error);}}).finally(()=>{this.bikeStarting=null;});
    }catch(error){this.bikeUnavailable=true;this.bikeAudio?.dispose();this.bikeAudio=null;console.warn('Recorded gravel audio unavailable',error);}
  }
  updateBike(state){if(!this.active||this.hidden||this.context?.state!=='running'||!this.bikeAudio)return;this.bikeAudio.update(gameTyreState(state));}
  silenceBike(){this.bikeAudio?.silence();}
  update(now,areaId,wmo=null,{night=false,mapId=0}={}){
    if(!this.active||!this.manifest||this.context?.state!=='running'||this.hidden||now-(this.lastCheck||0)<400)return;this.lastCheck=now;
    if(wmo&&this.rootResolver){const id=this.rootResolver(wmo.root);if(id!==undefined)this.manifest.roots[wmo.root]=id;}
    const area=this.manifest.areas[areaId];
    if(area&&(area.map===undefined||area.map===mapId))this.lastArea={id:areaId,map:mapId};
    const resolvedId=area?areaId:((this.lastArea?.map===mapId&&this.lastArea.id)||0);
    const profile=resolveAreaAudio(this.manifest,resolvedId,wmo,night,mapId),key=`${profile.musicKit}/${profile.ambienceKit}/${profile.introId}`;if(key===this.profileKey){this.pendingKey=null;if(profile.ambienceKit&&!this.ambienceVoice&&!this.ambienceLoading&&now>=(this.ambienceRetryAt||0)){this.failed.clear();this.playAmbience(profile.ambienceKit);}return;}
    if(this.profileKey!==undefined&&this.profileKey!==null&&this.pendingKey!==key){this.pendingKey=key;this.pendingSince=now;return;}if(this.pendingKey===key&&now-this.pendingSince<500)return;
    const previous=this.profile;this.profile=profile;this.profileKey=key;this.pendingKey=null;
    if(!previous||previous.ambienceKit!==profile.ambienceKit)this.playAmbience(profile.ambienceKit);
    const intro=profile.intro,canIntro=intro?.kit&&(!this.introTimes.has(profile.introId)||now-this.introTimes.get(profile.introId)>=intro.cooldown*1000);
    if(canIntro){this.introTimes.set(profile.introId,now);this.playMusic(intro.kit,true);}else if(!previous||previous.musicKit!==profile.musicKit)this.playMusic(profile.musicKit,false);
  }
  async decode(kitId,signal){const manifest=this.manifest,assetUrl=this.audioAssetUrl,kit=manifest?.kits[kitId];for(let i=0;i<(kit?.entries.length||0);i++){const entry=chooseSound(kit,this.lastFiles.get(kitId),this.failed,this.random);if(!entry)return null;try{const r=await this.fetcher(assetUrl?assetUrl(entry.file):`/api/audio/${entry.file}`,signal);if(!r.ok)throw Error('Classic audio HTTP '+r.status);const raw=await r.arrayBuffer();signal.throwIfAborted();if(raw.byteLength>(manifest.files?.[entry.file]?.maxBytes??16*1024*1024))throw Error('Oversized audio asset');const buffer=await this.context.decodeAudioData(raw);signal.throwIfAborted();if(this.manifest!==manifest)return null;this.lastFiles.set(kitId,entry.file);return{buffer,file:entry.file,volume:Math.min(1,Math.max(0,kit.volume*entry.volume))};}catch(error){if(signal.aborted)throw error;this.failed.add(entry.file);console.warn('Classic sound unavailable',entry.file,error);}}return null;}
  makeVoice(data,loop,level,channel,{attack=2,pan}={}){
    const context=this.context,source=context.createBufferSource(),gain=context.createGain();
    const panner=Number.isFinite(pan)?context.createStereoPanner?.():null;
    source.buffer=data.buffer;source.loop=loop;source.connect(gain);
    if(panner){panner.pan.value=Math.max(-1,Math.min(1,pan));gain.connect(panner);panner.connect(context.destination);}
    else gain.connect(context.destination);
    const voice={source,gain,panner,file:data.file,channel};
    gain.gain.setValueAtTime(0,context.currentTime);
    gain.gain.linearRampToValueAtTime(data.volume*level,context.currentTime+attack);
    this.voices.add(voice);source.start();return voice;
  }
  release(voice){if(!voice||!this.voices.has(voice))return;this.voices.delete(voice);voice.source.disconnect();voice.gain.disconnect();voice.panner?.disconnect();}
  async playSpectatorEmote(voiceSet,emote,distance,pan){
    const kit=this.manifest?.spectatorEmotes?.[voiceSet]?.[emote];
    if(!kit||distance>=30||this.hidden||!this.active||this.context?.state!=='running')return;
    if(this.spectatorPending+[...this.voices].filter(voice=>voice.channel==='spectator').length>=3)return;
    const started=performance.now(),signal=this.controller.signal;
    this.spectatorPending++;
    try{
      let sound=this.spectatorSounds.get(kit);
      if(!sound){sound=this.decode(kit,signal);this.spectatorSounds.set(kit,sound);}
      const data=await sound;
      if(!data){this.spectatorSounds.delete(kit);return;}
      if(this.hidden||this.disposed||this.context?.state!=='running'||performance.now()-started>1400)return;
      const voice=this.makeVoice(data,false,.5*(1-distance/30)**2,'spectator',{attack:.03,pan});
      voice.source.onended=()=>this.release(voice);
    }catch(error){this.spectatorSounds.delete(kit);if(!signal.aborted)console.warn('Spectator audio unavailable',error);}
    finally{this.spectatorPending--;}
  }
  fade(voice){if(!voice||!this.voices.has(voice))return;const now=this.context.currentTime,value=voice.gain.gain.value;voice.gain.gain.cancelScheduledValues(now);voice.gain.gain.setValueAtTime(value,now);voice.gain.gain.linearRampToValueAtTime(0,now+2);voice.source.stop(now+2);}
  retire(channel,current,incoming=null){for(const voice of [...this.voices])if(voice.channel===channel&&voice!==current&&voice!==incoming){try{voice.source.stop();}catch{}this.release(voice);}this.fade(current);}
  async playMusic(kitId,intro=false){
    const generation=++this.musicGeneration;clearTimeout(this.musicTimer);this.musicRequest?.abort();const request=this.musicRequest=new AbortController();
    if(!kitId){this.musicLoading=false;this.retire('music',this.musicVoice);this.musicVoice=null;return;}this.musicLoading=true;
    try{const data=await this.decode(kitId,request.signal);if(!data||this.disposed||generation!==this.musicGeneration)return;const previous=this.musicVoice,voice=this.makeVoice(data,false,.22,'music');this.musicVoice=voice;this.retire('music',previous,voice);voice.source.onended=()=>{this.release(voice);if(this.musicVoice===voice){this.musicVoice=null;if(this.active&&generation===this.musicGeneration&&!this.hidden){const p=this.profile||{min:0,max:0},delay=intro?1000:p.min+this.random()*Math.max(0,p.max-p.min);this.scheduleMusic(delay);}}};console.debug('Classic area music playing',data.file,intro?'intro':'zone');}
    catch(error){if(!request.signal.aborted)console.warn('Classic music could not start',error);}
    finally{if(generation===this.musicGeneration)this.musicLoading=false;}
  }
  scheduleMusic(delay){clearTimeout(this.musicTimer);if(this.active&&!this.hidden)this.musicTimer=setTimeout(()=>this.playMusic(this.profile?.musicKit||0,false),delay);}
  async playAmbience(kitId){
    const generation=++this.ambienceGeneration;this.ambienceRequest?.abort();const request=this.ambienceRequest=new AbortController();
    if(!kitId){this.retire('ambience',this.ambienceVoice);this.ambienceVoice=null;return;}this.ambienceLoading=true;
    try{
      let data;for(const id of new Set([kitId,...(this.profile?.ambienceFallbackKits||[])])){data=await this.decode(id,request.signal);if(data)break;}
      if(!data||this.disposed||generation!==this.ambienceGeneration)return;
      const previous=this.ambienceVoice,voice=this.makeVoice(data,true,.32,'ambience');this.ambienceVoice=voice;this.retire('ambience',previous,voice);voice.source.onended=()=>this.release(voice);console.debug('Classic area ambience playing',data.file);
    }catch(error){if(!request.signal.aborted)console.warn('Classic ambience could not start',error);}
    finally{if(generation===this.ambienceGeneration){this.ambienceLoading=false;this.ambienceRetryAt=performance.now()+30000;}}
  }
  suspend(){this.silenceBike();this.hidden=true;clearTimeout(this.musicTimer);if(this.context?.state==='running')this.context.suspend().catch(()=>{});}
  resume(){this.hidden=false;this.unlock();}
  retry(){if(this.bikeUnavailable){this.bikeUnavailable=false;this.bikeWarned=false;}this.failed.clear();this.profileKey=null;this.profile=null;if(this.error)this.load(this.build,this.loadOptions);}
  dispose(){this.bikeAudio?.dispose();this.disposed=true;this.active=false;clearTimeout(this.musicTimer);this.controller.abort();this.musicRequest?.abort();this.ambienceRequest?.abort();for(const voice of [...this.voices]){try{voice.source.stop();}catch{}this.release(voice);}this.context?.close().catch(()=>{});}
}
