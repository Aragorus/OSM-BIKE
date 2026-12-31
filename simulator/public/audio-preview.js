import {RecordedTyreAudio,recordedTyreProfile,RECORDED_TYRE_REFERENCE_KPH,RECORDED_GRAVEL_URL,gameTyreState} from './recorded-tyre-audio.js?v=0.1.0-alpha.3-outland';
import {GEARS,WHEEL_CIRCUMFERENCE} from './drivetrain.js?v=0.1.0-alpha.3-outland';
const $=id=>document.getElementById(id),rpm=$('rpm'),speed=$('speed'),surface=$('surface'),gear=$('gear'),coast=$('coast'),volume=$('volume'),play=$('play');
surface.value='gravel';speed.value=RECORDED_TYRE_REFERENCE_KPH;
for(const option of surface.options)if(!['gravel','dirt','grass','road','cobble','stone'].includes(option.value)){option.disabled=true;option.textContent+=' · sample needed';}
for(const name of ['drivetrain','freehub','wind']){$('layer-'+name).checked=false;$('layer-'+name).disabled=true;}gear.disabled=true;
const channelNames=['drivetrain','tyres','freehub','wind'];
const descriptions={road:'A low, even tyre hum with very little grit.',cobble:'Hard, rhythmic contact over uneven stones.',stone:'A firmer, brighter roll over rock.',gravel:'Loose grains and a coarse, crunchy roll.',dirt:'A softer rumble with a little earth and grit.',grass:'Soft contact with a light, leafy rustle.',sand:'A loose, fine-grained hiss under the tyres.',snow:'A muted roll with a compressed, crunchy texture.',wood:'A hollow roll with a gentle deck rhythm.',water:'A bright, irregular splash from shallow water.'};
for(const g of GEARS){const option=document.createElement('option');option.value=g.label;option.textContent=g.front+' × '+g.back;gear.append(option);}gear.value='52/23';
let context,audio,playing=false,starting=false,lastCadence=75,last=performance.now(),wheelAngle=0,crankAngle=0;
function state(){const cadence=Number(rpm.value);return gameTyreState({active:playing,grounded:true,speed:Number(speed.value)/3.6,cadence,pedalling:cadence>0,surface:{[surface.value]:1},gear:gear.value,chainring:Number(gear.value.split('/')[0]),channels:Object.fromEntries(channelNames.map(name=>[name,$('layer-'+name).checked]))});}
function render(){
 const value=state(),profile=recordedTyreProfile(value);$('rpm-value').value=rpm.value;$('speed-value').value=Number(speed.value).toLocaleString(undefined,{maximumFractionDigits:1});$('volume-value').value=volume.value+'%';
 coast.checked=value.cadence===0;$('surface-description').textContent=['grass','road','cobble','stone'].includes(surface.value)?'Your gravel recording with a 1 kHz low-pass filter. Speed changes timing and level while pitch stays fixed.':'Your recorded gravel texture. Speed changes timing and level while pitch stays fixed.';
 const audible={drivetrain:profile.chainGain>0,tyres:profile.rollingGain>0,freehub:profile.freewheelGain>0,wind:profile.windGain>0};
 for(const name of channelNames){const output=$('state-'+name);output.value=name!=='tyres'?'Sample needed':!value.channels[name]?'Muted':!playing?'Ready':audible[name]?'Playing':name==='freehub'&&value.pedalling?'Pedalling':name==='drivetrain'&&!value.pedalling?'Coasting':'Stopped';output.dataset.audible=String(audible[name]&&Number(volume.value)>0);}
 $('motion-state').textContent=!playing?'Ready':value.speed<.08?'Stationary':value.pedalling?'Pedalling':'Coasting';
 play.textContent=playing?'Stop sound':'Start sound';play.setAttribute('aria-pressed',String(playing));
 if(audio){audio.setVolume(Number(volume.value)/100);audio.update(value);}
}
function stop(message='Sound is stopped'){playing=false;audio?.silence();render();$('play-status').textContent=message;}
play.addEventListener('click',async()=>{
 if(playing){stop();return;}if(starting)return;starting=true;
 try{
  context??=new AudioContext();const resuming=context.state==='suspended'?context.resume():Promise.resolve();let playback;
  if(!audio){
   audio=new RecordedTyreAudio(context);audio.media.hidden=true;audio.media.dataset.recordedTyrePlayer='true';audio.media.setAttribute('aria-hidden','true');document.body.append(audio.media);
   audio.update({...state(),active:false});$('play-status').textContent='Loading your gravel recording…';playback=audio.load(RECORDED_GRAVEL_URL);
  }else playback=audio.play();
  // Start media playback during the gesture, before awaiting either promise.
  await Promise.all([resuming,playback]);if(context.state!=='running')throw Error('Audio did not start');
  if(document.hidden){stop('Paused while the page is hidden');return;}playing=true;render();$('play-status').textContent='Recorded gravel is live · pitch preserved';
 }
 catch(error){console.warn('Recorded gravel preview could not start',error);audio?.dispose();audio=null;$('play-status').textContent='Recording could not start. Try Start sound again.';}finally{starting=false;}
});
for(const control of[rpm,speed,surface,gear,volume,...channelNames.map(name=>$('layer-'+name))])control.addEventListener('input',()=>{if(control===rpm&&Number(rpm.value)>0)lastCadence=Number(rpm.value);for(const button of document.querySelectorAll('[data-preset]'))button.setAttribute('aria-pressed','false');render();});
coast.addEventListener('change',()=>{if(coast.checked){if(Number(rpm.value)>0)lastCadence=Number(rpm.value);rpm.value=0;}else rpm.value=lastCadence||75;render();});
const presets={road:{rpm:80,speed:28,surface:'road'},gravel:{rpm:70,speed:RECORDED_TYRE_REFERENCE_KPH,surface:'gravel'},coast:{rpm:0,speed:30,surface:'road'},snow:{rpm:65,speed:12,surface:'snow'}};
for(const button of document.querySelectorAll('[data-preset]'))button.addEventListener('click',()=>{const p=presets[button.dataset.preset];rpm.value=p.rpm;speed.value=p.speed;surface.value=p.surface==='snow'?'gravel':p.surface;if(p.rpm)lastCadence=p.rpm;for(const item of document.querySelectorAll('[data-preset]'))item.setAttribute('aria-pressed',String(item===button));render();});
function animate(now){const dt=Math.min(.1,(now-last)/1000);last=now;if(playing&&!document.hidden){wheelAngle=(wheelAngle+Number(speed.value)/3.6/WHEEL_CIRCUMFERENCE*360*dt)%360;crankAngle=(crankAngle+Number(rpm.value)/60*360*dt)%360;$('rear-wheel').style.transform='rotate('+wheelAngle+'deg)';$('front-wheel').style.transform='rotate('+wheelAngle+'deg)';$('crank').style.transform='rotate('+crankAngle+'deg)';}requestAnimationFrame(animate);}requestAnimationFrame(animate);
document.addEventListener('visibilitychange',()=>{if(document.hidden&&playing)stop('Paused while the page is hidden');});
const recordingPlayers=[$('loop-recording')];
for(const player of recordingPlayers)player.addEventListener('play',()=>{stop('Playing your prepared gravel loop');for(const other of recordingPlayers)if(other!==player)other.pause();});
play.addEventListener('click',()=>{for(const player of recordingPlayers)player.pause();});
document.addEventListener('visibilitychange',()=>{if(document.hidden)for(const player of recordingPlayers)player.pause();});
for(const button of document.querySelectorAll('[data-preset]'))if(button.dataset.preset==='snow')button.hidden=true;
window.addEventListener('pagehide',event=>{stop();if(!event.persisted){audio?.dispose();context?.close();}});render();
