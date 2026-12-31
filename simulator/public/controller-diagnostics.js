import {CLICK_V2,parseZwiftInput} from './zwift-controllers.js?v=0.1.0-alpha.3-outland';

export class ControllerDiagnostics{
  constructor({now=()=>performance.now(),limit=2000}={}){this.now=now;this.limit=limit;this.started=now();this.devices=new Map();this.events=[];this.phase='First controller alone';this.dropped=0;}
  log(event){this.events.push({ms:Math.round(this.now()-this.started),phase:this.phase,...event});if(this.events.length>this.limit){this.events.shift();this.dropped++;}}
  mark(phase){this.phase=phase;this.log({type:'phase',label:phase});}
  observe({deviceId,characteristic,value}){
    let r=this.devices.get(deviceId);if(!r){r={packets:0,buttonPackets:0,presses:{},buttons:[],channels:{},lastAt:null,lastButtonAt:null,lastHex:'',lastKind:'',lastError:'',mask:0};this.devices.set(deviceId,r);}
    r.packets++;r.channels[characteristic]=(r.channels[characteristic]||0)+1;r.lastAt=this.now();r.lastHex=Array.from(value,b=>b.toString(16).padStart(2,'0')).join(' ');
    const event={type:'packet',deviceId,characteristic,hex:r.lastHex};
    try{
      const packet=parseZwiftInput(value);r.lastKind=packet.kind==='unknown'&&value[0]===0xff&&value[1]===3&&value[2]===0?'authorization challenge':packet.kind;r.lastError='';event.kind=r.lastKind;
      if(packet.kind==='click'||packet.kind==='ride'){
        r.buttonPackets++;r.lastButtonAt=this.now();
        // Analog-only messages do not release a held digital button.
        if(packet.kind==='click'||packet.mask!==null){
          const mask=packet.kind==='click'?(packet.left?CLICK_V2.minus:0)|(packet.right?CLICK_V2.plus:0):packet.mask;
          r.buttons=Object.entries(CLICK_V2).filter(([,bit])=>mask&bit).map(([name])=>name);
          const pressed=mask&~r.mask;for(const[name,bit]of Object.entries(CLICK_V2))if(pressed&bit)r.presses[name]=(r.presses[name]||0)+1;
          r.mask=mask;event.buttons=[...r.buttons];
        }
      }
    }catch(error){r.lastKind='decode error';r.lastError=error.message;event.error=error.message;}
    this.log(event);
  }
  release(deviceId){const r=this.devices.get(deviceId);if(r){r.mask=0;r.buttons=[];}}
  report(controllers,extra={}){return{test:'WoW Bike physical controller test',created:new Date().toISOString(),phase:this.phase,droppedEvents:this.dropped,...extra,devices:[...controllers.devices].map(([id,r])=>({id,name:r.device.name,kind:r.kind,connected:Boolean(r.device.gatt?.connected),status:r.status,...this.devices.get(id)})),events:[...this.events]};}
}
