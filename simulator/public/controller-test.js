import {createZwiftUnlockApi} from './zwift-unlock-api.js?v=0.1.0-alpha.3-outland';
import {ZwiftControllers,CLICK_V2} from './zwift-controllers.js?v=0.1.0-alpha.3-outland';
import {ControllerDiagnostics} from './controller-diagnostics.js?v=0.1.0-alpha.3-outland';
import {restartClickV2,sendClickV2Acknowledgement} from './controller-recovery.js?v=0.1.0-alpha.3-outland';
import {LeftClickRecovery} from './left-click-recovery.js?v=0.1.0-alpha.3-outland';
import {SignedClickUnlock} from './signed-click-unlock.js?v=0.1.0-alpha.3-outland';
const $=id=>document.getElementById(id),diagnostics=new ControllerDiagnostics(),cards=new Map();
const labels={left:'←',up:'↑',right:'→',down:'↓',minus:'−',plus:'+',a:'A',b:'B',y:'Y',z:'Z'};
let signedUnlock;
const controllers=new ZwiftControllers({onPacket:packet=>{diagnostics.observe(packet);signedUnlock?.observe(packet);},onChange:()=>render(),onAction:action=>diagnostics.log({type:'action',action})});
const recovery=new LeftClickRecovery(controllers,{onEvent:event=>{diagnostics.log(event);if(event.type==='recovery-restarting'){diagnostics.release(event.deviceId);$('recovery-status').textContent='Restarting left Click · cycle '+event.cycle+'…';}else if(event.type==='recovery-reconnected')$('recovery-status').textContent='Left Click reconnected automatically · cycle '+event.cycle+'. Next restart in 45 seconds. Try − now.';else if(event.type==='recovery-failed')$('recovery-status').textContent=event.error;else if(event.type==='recovery-stopped')$('recovery-status').textContent+=' Automatic recovery stopped.';render();}});
$('stop-recovery').onclick=()=>recovery.stop();
const unlockApi=createZwiftUnlockApi();
signedUnlock=new SignedClickUnlock(controllers,{solve:async challenge=>(await unlockApi('solve',{challenge})).frame,onEvent:event=>{diagnostics.log(event);$('zwift-unlock-status').textContent=event.type==='signed-unlock-sent'?'Signed response sent to Click ('+event.responseBytes+' bytes). Press − to test.':event.type==='signed-unlock-error'?'Signed unlock failed: '+event.error:'Requesting signed response from Zwift…';}});
function showSignIn(signedIn){$('zwift-login').hidden=signedIn;$('zwift-sign-out').hidden=!signedIn;$('zwift-auth-status').textContent=signedIn?'Signed in · signed unlock enabled. Connect the left Click for a fresh challenge.':'Not signed in.';}
$('zwift-login').addEventListener('submit',async event=>{
 event.preventDefault();const email=$('zwift-email').value,password=$('zwift-password').value;$('zwift-password').value='';$('zwift-sign-in').disabled=true;$('zwift-auth-status').textContent='Signing in to Zwift…';
 try{await unlockApi('login',{email,password});recovery.stop();showSignIn(true);$('zwift-email').value='';signedUnlock.enable();}
 catch(error){$('zwift-auth-status').textContent=error.message;}
 finally{$('zwift-sign-in').disabled=false;}
});
$('zwift-sign-out').onclick=async()=>{signedUnlock.disable();try{await unlockApi('logout',{});showSignIn(false);$('zwift-unlock-status').textContent='Local Zwift session discarded.';}catch(error){$('zwift-auth-status').textContent=error.message;}};
unlockApi('status').then(data=>{showSignIn(data.signedIn);if(data.signedIn)signedUnlock.enable();}).catch(error=>{$('zwift-auth-status').textContent=error.message;});

function element(tag,text){const node=document.createElement(tag);if(text!==undefined)node.textContent=text;return node;}
function makeCard(id,record){
 const card=element('section');card.className='card';card.append(element('h2',record.device.name||'Zwift controller'),element('code',id));
 const status=element('p'),buttons=element('div');buttons.className='buttons';const keys={};
 for(const name of Object.keys(CLICK_V2)){const key=element('span',labels[name]);key.className='key';key.title=name;buttons.append(key);keys[name]=key;}
 const stats=element('pre'),raw=element('code'),remove=element('button','Disconnect'),ack=element('button','Send community ACK (FF 04 00)'),recover=element('button','Start automatic LEFT Click recovery (test)'),restart=element('button','Restart Click v2 (test)');remove.onclick=()=>{if(recovery.state?.device.id===id)recovery.stop();controllers.disconnect(id);};
 ack.hidden=record.kind!=='click';ack.onclick=async()=>{ack.disabled=true;if(recovery.state)recovery.stop();diagnostics.log({type:'community-ack-requested',deviceId:id,hex:'ff 04 00'});try{await sendClickV2Acknowledgement(controllers,id);diagnostics.log({type:'community-ack-sent',deviceId:id,hex:'ff 04 00'});$('recovery-status').textContent='Sent FF 04 00 to this Click. No restart was sent. Press − three times and check the counter.';}catch(error){diagnostics.log({type:'community-ack-error',deviceId:id,error:error.message});$('recovery-status').textContent='Acknowledgement write failed: '+error.message;}render();};
 recover.hidden=record.kind!=='click';recover.onclick=()=>{try{recovery.start(id);void recovery.tick();}catch(error){$('recovery-status').textContent=error.message;}};
 restart.hidden=record.kind!=='click';restart.onclick=async()=>{if(recovery.state?.device.id===id)recovery.stop();restart.disabled=true;diagnostics.log({type:'restart-requested',deviceId:id});diagnostics.release(id);try{await restartClickV2(controllers,id);diagnostics.log({type:'restart-command-sent',deviceId:id});$('recovery-status').textContent='Restart command sent. Click Connect Click, choose the same left controller, then press − three times.';}catch(error){diagnostics.log({type:'restart-write-error',deviceId:id,error:error.message});$('recovery-status').textContent='Restart write was interrupted: '+error.message+'. Reconnect the same Click and check whether button input returns.';}render();};
 card.append(status,buttons,stats,element('p','Last raw packet'),raw,element('p'),ack,recover,restart,remove);$('devices').append(card);return{card,status,keys,stats,raw,restart,recover,ack};
}
function render(){
 $('connect').disabled=$('connect-ride').disabled=controllers.connecting||!controllers.supported;
 $('status').textContent=controllers.error||(controllers.connecting?'Choose and connect a controller…':!controllers.supported?'Web Bluetooth is unavailable. Open this page in Chrome or Edge on this computer.':controllers.devices.size+' controller(s) connected/listed');
 $('status').className=controllers.error?'error':'';$('phase').textContent='Current phase: '+diagnostics.phase;
 for(const[id,r]of controllers.devices){let card=cards.get(id);if(!card){card=makeCard(id,r);cards.set(id,card);}const d=diagnostics.devices.get(id),age=d?.lastButtonAt==null?null:(performance.now()-d.lastButtonAt)/1000;card.restart.disabled=Boolean(recovery.state?.recovering)||!r.write||!r.device.gatt?.connected;card.recover.disabled=Boolean(recovery.state)||!r.write||!r.device.gatt?.connected;card.ack.disabled=Boolean(recovery.state?.recovering)||!r.write||!r.device.gatt?.connected;card.status.textContent=(r.device.gatt?.connected?'BLE connected':'BLE disconnected')+' · '+(age===null?'No button packets yet':age<1.5?'Button packet just received':'Last button packet '+age.toFixed(1)+'s ago · press a button to check');
  for(const[name,key]of Object.entries(card.keys))key.classList.toggle('active',Boolean(r.device.gatt?.connected&&age!==null&&age<5&&d?.buttons.includes(name)));
  card.stats.textContent='Packets: '+(d?.packets||0)+'   Button packets: '+(d?.buttonPackets||0)+'\nLast packet: '+(d?.lastAt==null?'none':((performance.now()-d.lastAt)/1000).toFixed(1)+'s ago')+' · '+(d?.lastKind||'none')+'\nLast button packet: '+(age===null?'none':age.toFixed(1)+'s ago')+'\nPresses: '+(d?Object.entries(d.presses).map(([k,n])=>labels[k]+' '+n).join(' · '):'none')+'\n'+Object.entries(d?.channels||{}).map(([channel,n])=>channel+': '+n).join('\n')+(d?.lastError?'\nERROR: '+d.lastError:'');card.raw.textContent=d?.lastHex||'Waiting for a packet…';
 }
 for(const[id,card]of cards)if(!controllers.devices.has(id)){card.status.textContent='Disconnected · recorded data retained';card.restart.disabled=true;card.recover.disabled=true;card.ack.disabled=true;for(const key of Object.values(card.keys))key.classList.remove('active');}
 const text=diagnostics.events.slice(-16).map(e=>(e.ms/1000).toFixed(1)+'s '+e.phase+' · '+(e.deviceId||'test')+' · '+(e.type==='packet'?(e.error||e.kind)+' '+(e.buttons?.join(', ')||'')+' ['+e.hex+']':e.action||e.label||e.type)).join('\n');if($('events').textContent!==text)$('events').textContent=text;
}
for(const phase of ['First controller alone','Both connected','First again','Alternating','After 75s idle']){const b=element('button',phase);b.setAttribute('aria-pressed',String(phase===diagnostics.phase));b.onclick=()=>{diagnostics.mark(phase);for(const other of $('phases').children)other.setAttribute('aria-pressed',String(other===b));render();};$('phases').append(b);}
$('connect').onclick=()=>controllers.connect('click');$('connect-ride').onclick=()=>controllers.connect('ride');
$('disconnect').onclick=()=>{recovery.stop();for(const id of [...controllers.devices.keys()])controllers.disconnect(id);diagnostics.log({type:'disconnect-all'});render();};
function report(){const result=diagnostics.report(controllers,{userAgent:navigator.userAgent,visible:!document.hidden});for(const[id,card]of cards)if(!controllers.devices.has(id))result.devices.push({id,connected:false,...diagnostics.devices.get(id)});return JSON.stringify(result,null,2);}
$('report').onclick=()=>{$('report-text').hidden=false;$('report-text').value=report();};
$('save').onclick=()=>{const url=URL.createObjectURL(new Blob([report()],{type:'application/json'})),link=element('a');link.href=url;link.download='zwift-click-button-test.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
document.addEventListener('visibilitychange',()=>{diagnostics.log({type:'visibility',hidden:document.hidden});if(document.hidden)controllers.suspend();else controllers.resume();render();});
window.addEventListener('pagehide',()=>{clearInterval(timer);signedUnlock.dispose();recovery.stop();controllers.dispose();});
const timer=setInterval(render,250);diagnostics.mark(diagnostics.phase);render();
