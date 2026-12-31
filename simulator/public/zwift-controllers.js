import {gattOperation,writeCharacteristic} from './ble.js';
export const ZWIFT_SERVICE='00000001-19ca-4651-86e5-fa29dcdd09d1',ZWIFT_RIDE_SERVICE=0xfc82;
export const ZWIFT_ASYNC='00000002-19ca-4651-86e5-fa29dcdd09d1',ZWIFT_WRITE='00000003-19ca-4651-86e5-fa29dcdd09d1',ZWIFT_INDICATION='00000004-19ca-4651-86e5-fa29dcdd09d1';
// Click v2 active-low digital bitmap (distinct from Ride's shifter paddles).
export const CLICK_V2=Object.freeze({left:1,up:2,right:4,down:8,a:0x10,b:0x20,y:0x40,z:0x80,minus:0x100,plus:0x1000});
const bytes=value=>ArrayBuffer.isView(value)?new Uint8Array(value.buffer,value.byteOffset,value.byteLength):new Uint8Array(value),clamp=v=>Math.max(-1,Math.min(1,v));
// Read the small protobuf subset used by Zwift's publicly documented keypads.
// Unknown fields are skipped; malformed lengths/varints never become inputs.
export function protobufFields(data){
  const v=bytes(data);let at=0;const fields=[];
  const varint=()=>{let n=0,mult=1;for(let i=0;i<8;i++){if(at>=v.length)throw Error('Truncated controller varint');const b=v[at++];n+=(b&127)*mult;if(!(b&128)){if(!Number.isSafeInteger(n))throw Error('Invalid controller number');return n;}mult*=128;}throw Error('Controller varint too long');};
  while(at<v.length){const key=varint(),field=Math.floor(key/8),wire=key&7;if(!field)throw Error('Invalid controller field');if(wire===0)fields.push({field,wire,value:varint()});else if(wire===2){const n=varint();if(n>v.length-at)throw Error('Truncated controller field');fields.push({field,wire,value:v.subarray(at,at+n)});at+=n;}else if(wire===1||wire===5){at+=wire===1?8:4;if(at>v.length)throw Error('Truncated controller field');}else throw Error('Unsupported controller encoding');}return fields;
}
export function parseZwiftInput(value){
  const v=bytes(value);if(!v.length||v.length>512)throw Error('Invalid controller packet');
  if(v[0]===0x15||v[0]===0x19)return{kind:'idle'};
  if(v[0]===0x52){const text=new TextDecoder().decode(v.subarray(0,6));if(text==='RideOn'){if(v[6]===0xff&&v[7]===5)throw Error('Click v2 is locked. Activate both controllers in Zwift, close Zwift, then reconnect here.');if(v.length>8)throw Error('Controller requests an encrypted session. This firmware needs a compatible controller bridge.');return{kind:'handshake'};}}
  if(v[0]!==0x23&&v[0]!==0x37)return{kind:'unknown'};
  const fields=protobufFields(v.subarray(1)),number=id=>fields.find(f=>f.field===id&&f.wire===0)?.value;
  if(v[0]===0x37){const plus=number(1),minus=number(2);if(plus===undefined&&minus===undefined)throw Error('Missing Click buttons');return{kind:'click',left:minus===0,right:plus===0};}
  const mask=number(1),analog=[];
  const paddle=data=>{const f=protobufFields(data),location=f.find(v=>v.field===1&&v.wire===0)?.value,signed=f.find(v=>v.field===2&&v.wire===0)?.value;if(location!==undefined&&signed!==undefined&&location<4){const amount=(signed>>>1)^-(signed&1);if(Math.abs(amount)<=100)analog.push({location,amount});}};
  for(const f of fields)if(f.wire===2&&(f.field===2||f.field===3)){const inner=protobufFields(f.value),nested=inner.filter(p=>p.field===1&&p.wire===2);if(nested.length)for(const n of nested)paddle(n.value);else paddle(f.value);}
  if(mask===undefined&&!analog.length)throw Error('Missing Ride controls');if(mask!==undefined&&mask>0xffffffff)throw Error('Invalid Ride button map');return{kind:'ride',mask:mask===undefined?null:(~mask)>>>0,analog};
}
export class ZwiftControllers{
  constructor({getBluetooth=()=>globalThis.navigator?.bluetooth,now=()=>performance.now(),onChange=()=>{},onInput=()=>{},onAction=()=>{},onPacket=null,getErgMode=()=>false}={}){Object.assign(this,{getBluetooth,now,onChange,onInput,onAction,onPacket,getErgMode});this.devices=new Map();this.connecting=false;this.error='';}
  get supported(){return Boolean(this.getBluetooth()?.requestDevice);}
  notify(){this.onChange();}
  async connect(kind='ride',knownDevice=null){
    if(this.connecting||this.disposed)return;if(this.devices.size>=4){this.error='Disconnect a controller before connecting another.';this.notify();return;}if(!this.supported){this.error='Use Chrome/Edge with Web Bluetooth to connect controllers.';this.notify();return;}this.connecting=true;this.error='';this.notify();let record;
    try{
      const ids=kind==='ride'?[8]:[9,10,11],device=knownDevice||await this.getBluetooth().requestDevice({filters:ids.map(id=>({manufacturerData:[{companyIdentifier:0x094a,dataPrefix:new Uint8Array([id])}]})),optionalServices:[ZWIFT_RIDE_SERVICE,ZWIFT_SERVICE]});
      if(this.disposed)return;if(this.devices.has(device.id)&&!device.gatt?.connected)this.disconnect(device.id);if(this.devices.has(device.id)){this.error='That controller is already connected.';return;}
      record={device,kind,closed:false,listeners:[],mask:0,actionMask:0,paddles:[0,0,0,0],left:false,right:false,at:null,working:false,status:'Connecting…'};this.devices.set(device.id,record);
      const operation=fn=>gattOperation(device,()=>{if(record.closed||this.disposed)throw Error('Controller connection cancelled.');return fn();});
      const server=await operation(()=>device.gatt.connect());if(record.closed||this.disposed){device.gatt.disconnect();return;}let service;for(const id of[ZWIFT_RIDE_SERVICE,ZWIFT_SERVICE]){try{service=await operation(()=>server.getPrimaryService(id));break;}catch{}}
      if(!service)throw Error('No accessible Zwift controller service. Newer Ride/Click firmware may need unlocking in Zwift first.');
      const listen=(target,event,handler)=>{if(record.closed||this.disposed)throw Error('Controller connection cancelled.');target.addEventListener(event,handler);record.listeners.push([target,event,handler]);};
      listen(device,'gattserverdisconnected',()=>{record.status='Disconnected';record.working=false;record.mask=0;record.left=record.right=false;record.paddles.fill(0);this.notify();});
      const receive=e=>{this.onPacket?.({deviceId:device.id,characteristic:e.target.uuid||'unknown',value:bytes(e.target.value).slice(),at:this.now()});if(this.hidden||this.disposed||this.devices.get(device.id)!==record)return;try{const packet=parseZwiftInput(e.target.value);if(!['ride','click'].includes(packet.kind))return;
        if(record.kind==='click'){
          // Keep one button-state stream per connection. A second characteristic or
          // packet format can replay a complete release/press long after the first.
          if(record.buttonSource&&(record.buttonSource!==e.target||record.buttonFormat!==packet.kind))return;
          if(packet.kind==='click'||packet.mask!==null){
            record.buttonSource=e.target;
            record.buttonFormat=packet.kind;
          }
        }
        if(record.at!==null&&this.now()-record.at>5000){record.mask=0;record.actionMask=0;record.left=record.right=false;record.paddles.fill(0);record.working=false;}record.at=this.now();
        if(packet.kind==='ride'){record.protocol=record.kind==='click'?'clickV2':'ride';const before=record.actionMask;if(packet.mask!==null){record.mask=packet.mask;record.actionMask=packet.mask;}for(const p of packet.analog)record.paddles[p.location]=p.amount;record.working=true;
          const pressed=record.actionMask&~before;
          if(packet.mask!==null){
            const toggles=record.protocol==='clickV2'?[CLICK_V2.a,CLICK_V2.b,CLICK_V2.y,CLICK_V2.z]:[0x40];
            record.releasedAt??=new Map();
            for(const bit of toggles)if((before&bit)&&!(record.actionMask&bit))record.releasedAt.set(bit,record.at);
          }
          if(record.protocol==='clickV2'){for(const[bits,action]of[[CLICK_V2.minus,'gear-down'],[CLICK_V2.plus,'gear-up'],[CLICK_V2.up,'front-gear'],[CLICK_V2.a,'map'],[CLICK_V2.b,'auto-pilot'],[CLICK_V2.y,'camera'],[CLICK_V2.z,'jump']])if(pressed&bits){if(['map','auto-pilot','camera','jump'].includes(action))this.toggleAction(record,bits,action);else this.action(record,action,75);}}
          else{if(pressed&0x40)this.toggleAction(record,0x40,'camera');if(this.getErgMode()){const up=Boolean(pressed&0x2200),down=Boolean(pressed&0x4400);if(up!==down)this.onAction(up?'gear-up':'gear-down');}}}
        if(packet.kind==='click'){record.protocol='click';const plus=packet.right&&!record.right,minus=packet.left&&!record.left;record.left=packet.left;record.right=packet.right;record.working=true;if(plus&&!minus)this.action(record,'gear-up',75);if(minus&&!plus)this.action(record,'gear-down',75);}
        record.status=record.working?'Receiving buttons':'Connected · press a button';this.error='';this.notify();const input=this.sample();if(input.steering||input.braking||input.reverse)this.onInput();
      }catch(error){record.working=false;record.mask=0;record.left=record.right=false;record.paddles.fill(0);record.status=error.message;this.error=error.message;this.notify();}};
      const async=await operation(()=>service.getCharacteristic(ZWIFT_ASYNC));listen(async,'characteristicvaluechanged',receive);await gattOperation(device,()=>async.startNotifications());
      try{const indication=await gattOperation(device,()=>service.getCharacteristic(ZWIFT_INDICATION));listen(indication,'characteristicvaluechanged',receive);await gattOperation(device,()=>indication.startNotifications());}catch{}
      const write=await gattOperation(device,()=>service.getCharacteristic(ZWIFT_WRITE));record.write=write;await gattOperation(device,()=>writeCharacteristic(write,new TextEncoder().encode('RideOn')));record.status=record.working?'Receiving buttons':'Connected · press a button';record.handshakeTimer=setTimeout(()=>{if(this.devices.get(device.id)===record&&!record.working){record.status='No button data. For Click v2, activate both controllers in Zwift, close Zwift, then reconnect each here.';this.notify();}},10000);
    }catch(error){this.error=error.message||'Controller connection failed.';if(record)this.disconnect(record.device.id);}finally{this.connecting=false;this.notify();}
  }
  toggleAction(record,bit,action){
    // A replayed release followed immediately by a held button must not re-arm it,
    // even after the initial action debounce has elapsed.
    if(record.at-(record.releasedAt?.get(bit)??-Infinity)<75)return;
    this.action(record,action);
  }
  action(record,action,debounceMs=300){
    // BLE notifications/indications may briefly replay release/press packets.
    // Debounce per device and action. Click shifts use a shorter window than toggles.
    const now=this.now();record.lastActions??=new Map();
    if(now-(record.lastActions.get(action)??-Infinity)<debounceMs)return;
    if(record.kind==='click'){
      // A paired Click can mirror the other Click's button state over BLE.
      // Suppress the same action across devices while keeping different actions independent.
      this.lastClickActions??=new Map();
      const last=this.lastClickActions.get(action);
      if(last&&last.record!==record&&now-last.at<120)return;
      this.lastClickActions.set(action,{record,at:now});
    }
    record.lastActions.set(action,now);this.onAction(action);
  }
  sample(){let left=0,right=0,braking=false,reverse=false;for(const r of this.devices.values()){if(this.hidden||!r.working||r.at===null||this.now()-r.at>5000||!r.device.gatt?.connected)continue;
    if(r.protocol==='clickV2'){left=Math.max(left,Number(Boolean(r.mask&CLICK_V2.left)));right=Math.max(right,Number(Boolean(r.mask&CLICK_V2.right)));if(r.mask&CLICK_V2.down)reverse=true;}
    else if(r.protocol==='click'){/* V1 has only shifters; it cannot steer. */}
    else{const l=(r.mask&(this.getErgMode()?1:1|0x200|0x400))?1:Math.abs(r.paddles[0])>=25?Math.abs(r.paddles[0])/100:0,rr=(r.mask&(this.getErgMode()?4:4|0x2000|0x4000))?1:Math.abs(r.paddles[1])>=25?Math.abs(r.paddles[1])/100:0;left=Math.max(left,l);right=Math.max(right,rr);if(r.mask&(0x8|0x20)||l>.25&&rr>.25)braking=true;}
  }return{steering:braking?0:clamp(left-right),braking,reverse};}
  release(){for(const r of this.devices.values()){r.mask=0;r.left=r.right=false;r.paddles.fill(0);}}
  disconnect(id){const r=this.devices.get(id);if(!r)return;r.closed=true;clearTimeout(r.handshakeTimer);this.devices.delete(id);for(const[t,e,f]of r.listeners)t.removeEventListener(e,f);r.device.gatt?.disconnect();this.notify();}
  suspend(){this.hidden=true;this.release();}
  resume(){this.hidden=false;this.release();}
  dispose(){this.disposed=true;for(const id of [...this.devices.keys()])this.disconnect(id);}
}
