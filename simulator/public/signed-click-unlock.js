import {gattOperation,writeCharacteristic} from './ble.js';
export class SignedClickUnlock{
 constructor(controllers,{solve,onEvent=()=>{}}){Object.assign(this,{controllers,solve,onEvent});this.enabled=false;this.disposed=false;this.generation=0;this.pending=new Map();}
 observe({deviceId,value}){
  if(value.length<4||value[0]!==255||value[1]!==3||value[2]!==0)return;
  const record=this.controllers.devices.get(deviceId);if(!record||record.kind!=='click')return;
  let state=this.pending.get(deviceId);if(!state||state.record!==record){state={record,sequence:0,busy:false,challenge:null};this.pending.set(deviceId,state);}
  state.sequence++;state.challenge=Array.from(value);state.lastChallenge=[...state.challenge];if(this.enabled)void this.drain(deviceId,state);
 }
 enable(){this.enabled=true;this.generation++;for(const[id,s]of this.pending){if(!s.challenge&&s.lastChallenge)s.challenge=[...s.lastChallenge];void this.drain(id,s);}}
 disable(){this.enabled=false;this.generation++;}
 dispose(){this.disable();this.disposed=true;this.pending.clear();}
 async drain(id,state){
  if(state.busy)return;state.busy=true;
  try{while(this.enabled&&!this.disposed&&state.challenge){
   const challenge=state.challenge,sequence=state.sequence,generation=this.generation,record=state.record;state.challenge=null;
   const current=()=>this.enabled&&!this.disposed&&generation===this.generation&&!record.closed&&!this.controllers.disposed&&this.controllers.devices.get(id)===record&&this.pending.get(id)===state&&state.sequence===sequence;
   this.onEvent({type:'signed-unlock-requested',deviceId:id,challengeBytes:challenge.length});
   try{
    const frame=await this.solve(challenge);if(!current())continue;
    if(!Array.isArray(frame)||frame.length<4||frame.length>512||frame[0]!==255||frame[1]!==4||frame[2]!==0||!frame.every(n=>Number.isInteger(n)&&n>=0&&n<=255))throw Error('Invalid signed response.');
    const sent=await gattOperation(record.device,async()=>{if(!current()||!record.write||!record.device.gatt?.connected)return false;await writeCharacteristic(record.write,new Uint8Array(frame));return true;});
    if(sent)this.onEvent({type:'signed-unlock-sent',deviceId:id,responseBytes:frame.length});
   }catch(error){if(current())this.onEvent({type:'signed-unlock-error',deviceId:id,error:error.message});}
  }}finally{state.busy=false;}
 }
}
