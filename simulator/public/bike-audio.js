import {SURFACE_SOUND} from './surface-audio.js?v=0.1.0-alpha.3-outland';
import {WHEEL_CIRCUMFERENCE} from './drivetrain.js?v=0.1.0-alpha.3-outland';

const clamp=(v,min,max)=>Math.max(min,Math.min(max,Number.isFinite(v)?v:min));
export function bikeSoundProfile({active=false,speed=0,grounded=true,surface={road:1},pedalling=false,cadence=0,chainring=52,channels={}}={}){
  const v=clamp(Math.abs(speed),0,35),moving=active&&v>.08,contact=moving&&grounded&&channels.tyres!==false;
  const mix={tone:0,body:0,grain:0,grainTone:0,pulse:0};let total=0;
  for(const [name,weight]of Object.entries(surface||{})){
    const p=SURFACE_SOUND[name],w=clamp(weight,0,1);if(!p||!w)continue;total+=w;
    for(const key of Object.keys(mix))mix[key]+=p[key]*w;
  }
  if(!total)Object.assign(mix,SURFACE_SOUND.dirt);else for(const key of Object.keys(mix))mix[key]/=total;
  const motion=clamp(v/12,0,1),level=contact?Math.min(1,v/1.5)*(.35+.65*Math.sqrt(motion)):0;
  const rpm=clamp(cadence,0,180);
  return{
    rollingGain:level*mix.body*.09,rollingFrequency:mix.tone*(.65+motion*.8),
    grainGain:level*mix.grain*.07,grainFrequency:mix.grainTone*(.75+motion*.5),
    rollingRate:.55+v/9,grainRate:.5+v/6,pulseDepth:contact?mix.pulse*.35:0,
    wheelRate:v/WHEEL_CIRCUMFERENCE,
    windGain:moving&&channels.wind!==false?.045*Math.pow(clamp(v/22,0,1),1.8):0,
    freewheelGain:moving&&grounded&&!pedalling&&channels.freehub!==false?.012*Math.min(1,v/1.5)*(.35+.65*Math.sqrt(motion)):0,
    freewheelRate:clamp(v*24/WHEEL_CIRCUMFERENCE/8,.1,60),
    chainGain:active&&grounded&&pedalling&&rpm>0&&channels.drivetrain!==false?.006*clamp(rpm/60,.1,1.5):0,
    chainRate:clamp(rpm/60*clamp(chainring/52,.5,1.5),.1,4.5),chainFrequency:1200+rpm*10,
  };
}

// A small, continuous Web Audio graph: no per-frame buffers or sound downloads.
// Tyre hiss, irregular grains, freehub clicks and chain ticks remain separate.
export class BikeAudio{
  constructor(context,{random=Math.random}={}){this.context=context;this.random=random;this.nodes=[];this.sources=[];this.targets=new WeakMap();this.oneShots=new Set();this.volume=1;this.disposed=false;}
  remember(node){this.nodes.push(node);return node;}
  noise(seconds,grains=false){
    const buffer=this.context.createBuffer(1,Math.ceil(this.context.sampleRate*seconds),this.context.sampleRate),data=buffer.getChannelData(0);let pink=0,envelope=0;
    for(let i=0;i<data.length;i++){
      const white=this.random()*2-1;pink=.96*pink+.04*white;
      if(grains){if(this.random()<.0025)envelope=.25+this.random()*.75;envelope*=.985;data[i]=white*envelope;}
      else data[i]=pink*2.7+white*.16;
    }return buffer;
  }
  ticks(){
    const buffer=this.context.createBuffer(1,Math.ceil(this.context.sampleRate*.5),this.context.sampleRate),data=buffer.getChannelData(0),spacing=this.context.sampleRate/8;
    for(let tick=0;tick<4;tick++)for(let j=0;j<this.context.sampleRate*.008;j++){
      const at=Math.floor(tick*spacing+j);if(at<data.length)data[at]=(this.random()*2-1)*Math.exp(-j/(this.context.sampleRate*.0012));
    }return buffer;
  }
  layer(buffer,type,frequency){
    const context=this.context,source=this.remember(context.createBufferSource()),filter=this.remember(context.createBiquadFilter()),gain=this.remember(context.createGain());
    source.buffer=buffer;source.loop=true;filter.type=type;filter.frequency.value=frequency;filter.Q.value=.55;gain.gain.value=0;
    source.connect(filter);filter.connect(gain);gain.connect(this.output);source.start();this.sources.push(source);return{source,filter,gain};
  }
  start(){
    const context=this.context;this.output=this.remember(context.createGain());this.output.gain.value=.8*this.volume;this.output.connect(context.destination);
    const noise=this.noise(4),grains=this.noise(4,true),ticks=this.ticks();this.shiftBuffer=ticks;
    this.rolling=this.layer(noise,'bandpass',700);this.grain=this.layer(grains,'highpass',2000);this.wind=this.layer(noise,'lowpass',700);
    this.freewheel=this.layer(ticks,'highpass',2300);this.chain=this.layer(ticks,'bandpass',1700);
    this.pulse=this.remember(context.createOscillator());this.pulse.type='sine';this.pulse.frequency.value=0;
    this.pulseGain=this.remember(context.createGain());this.pulseGain.gain.value=0;
    this.pulse.connect(this.pulseGain);this.pulseGain.connect(this.rolling.gain.gain);this.pulse.start();this.sources.push(this.pulse);
  }
  target(parameter,value,time=.08){
    const previous=this.targets.get(parameter);if(previous!==undefined&&Math.abs(previous-value)<Math.max(.000001,Math.abs(value)*.003))return;
    this.targets.set(parameter,value);parameter.setTargetAtTime(value,this.context.currentTime,time);
  }
  setVolume(value){this.volume=clamp(value,0,1);if(this.output)this.target(this.output.gain,this.volume*.8);}
  shift(cadence){
    const context=this.context,now=context.currentTime,source=context.createBufferSource(),filter=context.createBiquadFilter(),gain=context.createGain(),shot={source,filter,gain};
    source.buffer=this.shiftBuffer;source.playbackRate.value=.9+clamp(cadence/160,0,.8);filter.type='bandpass';filter.frequency.value=1400+clamp(cadence,0,180)*8;filter.Q.value=.7;
    gain.gain.setValueAtTime(0,now);gain.gain.linearRampToValueAtTime(.035,now+.004);gain.gain.exponentialRampToValueAtTime(.0001,now+.09);
    source.connect(filter);filter.connect(gain);gain.connect(this.output);this.oneShots.add(shot);
    source.onended=()=>{source.disconnect();filter.disconnect();gain.disconnect();this.oneShots.delete(shot);};source.start(now,0,.1);
  }
  update(state){
    if(this.disposed)return;const profile=bikeSoundProfile(state);this.profile=profile;
    const shifted=this.lastGear!==undefined&&state?.gear!==this.lastGear;this.lastGear=state?.gear;
    if(!this.output){if(!state?.active||!(profile.rollingGain||profile.windGain||profile.chainGain))return;this.start();}
    if(shifted&&state.active&&state.grounded!==false&&state.pedalling&&state.cadence>0&&state.channels?.drivetrain!==false)this.shift(state.cadence);
    this.target(this.rolling.gain.gain,profile.rollingGain);this.target(this.rolling.filter.frequency,profile.rollingFrequency);
    this.target(this.rolling.source.playbackRate,profile.rollingRate);this.target(this.grain.gain.gain,profile.grainGain);
    this.target(this.grain.filter.frequency,profile.grainFrequency);this.target(this.grain.source.playbackRate,profile.grainRate);
    this.target(this.wind.gain.gain,profile.windGain);this.target(this.freewheel.gain.gain,profile.freewheelGain);
    this.target(this.freewheel.source.playbackRate,profile.freewheelRate);this.target(this.chain.gain.gain,profile.chainGain);this.target(this.chain.source.playbackRate,profile.chainRate);this.target(this.chain.filter.frequency,profile.chainFrequency);
    this.target(this.pulse.frequency,Math.max(.1,profile.wheelRate*2));this.target(this.pulseGain.gain,profile.rollingGain*profile.pulseDepth);
  }
  silence(){if(!this.output)return;this.targets=new WeakMap();for(const shot of this.oneShots){shot.gain.gain.cancelScheduledValues(this.context.currentTime);shot.gain.gain.setValueAtTime(0,this.context.currentTime);}for(const layer of[this.rolling,this.grain,this.wind,this.freewheel,this.chain]){layer.gain.gain.cancelScheduledValues(this.context.currentTime);layer.gain.gain.setValueAtTime(0,this.context.currentTime);}this.pulseGain.gain.cancelScheduledValues(this.context.currentTime);this.pulseGain.gain.setValueAtTime(0,this.context.currentTime);}
  dispose(){if(this.disposed)return;this.disposed=true;for(const shot of this.oneShots){shot.source.stop();shot.source.disconnect();shot.filter.disconnect();shot.gain.disconnect();}this.oneShots.clear();for(const source of this.sources)source.stop();for(const node of this.nodes)node.disconnect();this.sources=[];this.nodes=[];}
}
