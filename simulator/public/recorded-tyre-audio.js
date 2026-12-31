export const RECORDED_TYRE_REFERENCE_KPH=20;
export const RECORDED_GRAVEL_URL=new URL('./audio/gravel-loop.wav?v=5f78c0b89629',import.meta.url).href;
export const GAME_TYRE_LEVEL_DB=-12;
export const GAME_TYRE_GAIN=10**(GAME_TYRE_LEVEL_DB/20);
export const FILTERED_TYRE_CUTOFF_HZ=1000;
// Loose ground stays unfiltered; grass and paving share a filtered copy.
export function gameTyreState(state){const surface=state.surface||{};return{...state,surface:{...surface,gravel:Math.min(1,Math.max(0,surface.gravel||0)+Math.max(0,surface.dirt||0)),dirt:0}};}
const clamp=(v,min,max)=>Math.max(min,Math.min(max,Number.isFinite(v)?v:min));
export function recordedTyreProfile({active=false,speed=0,grounded=true,channels={},surface={gravel:1}}={}){
 const v=clamp(Math.abs(speed),0,35),contact=active&&grounded&&channels.tyres!==false&&v>.08,dry=clamp(surface.gravel||0,0,1),filtered=['grass','road','cobble','stone'].reduce((sum,name)=>sum+clamp(surface[name]||0,0,1),0),total=dry+filtered,weight=clamp(total,0,1),relative=v/(RECORDED_TYRE_REFERENCE_KPH/3.6);
 return{rollingGain:contact?.45*Math.min(1,relative)*Math.sqrt(Math.min(2,relative))*weight:0,rollingRate:clamp(.65+.35*relative,.65,1.55),filteredMix:total?filtered/total:0,grainGain:0,chainGain:0,freewheelGain:0,windGain:0};
}
// Media playback performs time stretching; changing an AudioBufferSource's
// playbackRate would also transpose the whole recording.
export class RecordedTyreAudio{
 constructor(context,{createMedia=()=>new Audio()}={}){
  this.context=context;this.media=createMedia();this.volume=1;this.state={};
  const pitchProperties=['preservesPitch','webkitPreservesPitch','mozPreservesPitch'].filter(name=>name in this.media);
  if(!pitchProperties.length)throw Error('This browser does not support pitch-preserving playback');
  for(const name of pitchProperties)this.media[name]=true;
  this.media.loop=true;this.media.preload='auto';
  this.source=context.createMediaElementSource(this.media);this.output=context.createGain();this.output.gain.value=0;
  this.dry=context.createGain();this.filtered=context.createGain();this.filter=context.createBiquadFilter();
  this.filter.type='lowpass';this.filter.frequency.value=FILTERED_TYRE_CUTOFF_HZ;this.filter.Q.value=0;
  this.dry.gain.value=1;this.filtered.gain.value=0;
  this.source.connect(this.dry);this.dry.connect(this.output);
  this.source.connect(this.filter);this.filter.connect(this.filtered);this.filtered.connect(this.output);this.output.connect(context.destination);
 }
 load(url){if(this.disposed)return Promise.resolve();this.media.pause();this.media.src=url;this.media.load();this.update(this.state);return this.play();}
 play(){return this.disposed?Promise.resolve():this.media.play();}
 update(state){
  if(this.disposed)return;this.state=state;this.profile=recordedTyreProfile(state);
  if(Math.abs(this.media.playbackRate-this.profile.rollingRate)>.001)this.media.playbackRate=this.profile.rollingRate;
  this.dry.gain.setTargetAtTime(1-this.profile.filteredMix,this.context.currentTime,.08);
  this.filtered.gain.setTargetAtTime(this.profile.filteredMix,this.context.currentTime,.08);
  this.output.gain.setTargetAtTime(this.profile.rollingGain*this.volume,this.context.currentTime,.08);
 }
 setVolume(value){this.volume=clamp(value,0,1);this.update(this.state);}
 silence(){if(this.disposed)return;this.state={...this.state,active:false};this.media.pause();this.output.gain.cancelScheduledValues(this.context.currentTime);this.output.gain.setValueAtTime(0,this.context.currentTime);}
 dispose(){if(this.disposed)return;this.silence();this.disposed=true;this.media.removeAttribute('src');this.media.load();this.media.remove?.();this.source.disconnect();this.dry.disconnect();this.filter.disconnect();this.filtered.disconnect();this.output.disconnect();}
}
