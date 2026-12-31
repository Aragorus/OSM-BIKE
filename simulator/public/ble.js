// Serialize procedures on each physical GATT server. Notifications are outside
// this queue, so an indication can acknowledge a write without deadlocking it.
const queues=new WeakMap();
export function gattOperation(device,operation){const prior=queues.get(device)||Promise.resolve(),next=prior.catch(()=>{}).then(operation);queues.set(device,next.catch(()=>{}));return next;}
export const bleDelay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
export function transientGatt(error){return error?.name==='NetworkError'||/GATT.*(failed|progress)|disconnected|connection.*fail/i.test(error?.message||'');}
export function writeCharacteristic(characteristic,bytes){
  if(characteristic.properties?.writeWithoutResponse&&!characteristic.properties?.write&&characteristic.writeValueWithoutResponse)return characteristic.writeValueWithoutResponse(bytes);
  if(characteristic.writeValueWithResponse)return characteristic.writeValueWithResponse(bytes);
  if(characteristic.writeValue)return characteristic.writeValue(bytes);
  if(characteristic.writeValueWithoutResponse)return characteristic.writeValueWithoutResponse(bytes);
  throw Error('This Bluetooth characteristic cannot be written.');
}
