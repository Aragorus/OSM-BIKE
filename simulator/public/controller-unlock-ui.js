import {SignedClickUnlock} from './signed-click-unlock.js?v=0.1.0-alpha.3-outland';
import {createZwiftUnlockApi} from './zwift-unlock-api.js?v=0.1.0-alpha.3-outland';
import {parseZwiftInput,CLICK_V2} from './zwift-controllers.js?v=0.1.0-alpha.3-outland';
export class ControllerUnlockUI{
 constructor(controllers,{document=globalThis.document,api=createZwiftUnlockApi()}={}){
  Object.assign(this,{controllers,document,api});const $=id=>document.getElementById(id);this.$=$;
  this.dialog=$('zwift-unlock-dialog');this.trigger=$('unlock-click');this.form=$('click-unlock-form');this.disposed=false;this.signedIn=false;this.sent=new Set();
  this.unlock=new SignedClickUnlock(controllers,{solve:async challenge=>(await this.api('solve',{challenge})).frame,onEvent:event=>this.onUnlock(event)});
  this.trigger.onclick=()=>void this.open();$('click-unlock-close').onclick=$('click-unlock-done').onclick=()=>this.close();
  this.dialog.addEventListener('cancel',event=>{event.preventDefault();this.close();});
  this.dialog.addEventListener('keydown',event=>event.stopPropagation());
  this.dialog.addEventListener('close',()=>{$('click-unlock-password').value='';this.trigger.focus();});
  this.form.addEventListener('submit',event=>{event.preventDefault();void this.login();});
  $('click-unlock-signout').onclick=()=>void this.signout();$('click-unlock-retry').onclick=()=>{this.unlock.enable();this.message('Requesting activation for the connected Click.');};
  void this.checkStatus();
 }
 message(text){this.$('click-unlock-message').textContent=text;this.$('controller-unlock-status').textContent=text;}
 showAccount(){this.form.hidden=this.signedIn;this.$('click-unlock-account').hidden=!this.signedIn;}
 async checkStatus(){try{const data=await this.api('status');if(this.disposed)return;this.signedIn=data.signedIn;this.showAccount();if(this.signedIn&&!this.unlock.enabled)this.unlock.enable();else if(!this.signedIn)this.unlock.disable();this.$('click-unlock-submit').disabled=false;return true;}catch(error){if(!this.disposed){this.message(error.message);this.$('click-unlock-submit').disabled=true;}return false;}}
 async open(){
  if(this.disposed)return;if(!this.dialog.open)this.dialog.showModal();this.$('click-unlock-password').value='';this.message('Checking Zwift sign-in…');
  if(await this.checkStatus()){this.message(this.signedIn?'Signed in. A connected left Click will be activated when it requests authorization.':'Sign in to revive the left Click. Connect it in Settings if it is not paired yet.');if(!this.signedIn)this.$('click-unlock-email').focus();}
 }
 close(){this.$('click-unlock-password').value='';this.dialog.close();}
 async login(){
  const email=this.$('click-unlock-email').value,password=this.$('click-unlock-password').value;this.$('click-unlock-password').value='';this.$('click-unlock-submit').disabled=true;this.message('Signing in to Zwift…');
  try{await this.api('login',{email,password});if(this.disposed)return;this.signedIn=true;this.$('click-unlock-email').value='';this.showAccount();this.message('Signed in. Requesting activation for the connected left Click…');this.unlock.enable();}
  catch(error){if(!this.disposed)this.message(error.message);}
  finally{if(!this.disposed)this.$('click-unlock-submit').disabled=false;}
 }
 async signout(){
  this.unlock.disable();this.sent.clear();try{await this.api('logout',{});if(this.disposed)return;this.signedIn=false;this.showAccount();this.message('Signed out. The saved server session has been discarded.');}catch(error){if(!this.disposed)this.message(error.message);}
 }
 onUnlock(event){
  if(this.disposed)return;
  if(event.type==='signed-unlock-requested')this.message('Activating left Click…');
  else if(event.type==='signed-unlock-sent'){this.sent.add(event.deviceId);this.message('Activation response sent. Press a left Click button to test.');}
  else if(event.type==='signed-unlock-error')this.message('Click activation failed: '+event.error);
 }
 observe(packet){
  this.unlock.observe(packet);if(!this.sent.has(packet.deviceId))return;
  try{const input=parseZwiftInput(packet.value);if(input.kind==='ride'&&input.mask!==null&&(input.mask&(CLICK_V2.left|CLICK_V2.up|CLICK_V2.right|CLICK_V2.down|CLICK_V2.minus))){this.message('Left Click is receiving buttons.');this.sent.delete(packet.deviceId);}}catch{}
 }
 dispose(){this.disposed=true;this.unlock.dispose();this.$('click-unlock-password').value='';}
}
