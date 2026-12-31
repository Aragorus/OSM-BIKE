import {gattOperation,writeCharacteristic} from './ble.js';
// Click v2 SyncRX reboot command, documented by zwiftboard's BLE transport:
// https://github.com/thomaschampagne/zwiftboard/blob/dev/internal/ble/ble.go
// Manual diagnostic only. This reboots the pod; it does not renew authorization.
export async function restartClickV2(controllers,id){
 const record=controllers.devices.get(id);
 if(!record||record.kind!=='click'||record.protocol==='click'||!record.write||!record.device.gatt?.connected)throw Error('Connect a Click v2 before restarting it.');
 try{
  await gattOperation(record.device,()=>{
   if(controllers.disposed||record.closed||controllers.devices.get(id)!==record)throw Error('Controller connection cancelled.');
   return writeCharacteristic(record.write,new Uint8Array([0x18]));
  });
 }finally{
  // The reboot may leave GATT marked connected. Reconnect from fresh services.
  if(controllers.devices.get(id)===record)controllers.disconnect(id);
 }
}

// Historical empty challenge acknowledgement. It is NOT a server-signed unlock.
// Keep this explicit/manual so its effect can be tested without a reboot.
export async function sendClickV2Acknowledgement(controllers,id){
 const record=controllers.devices.get(id);
 if(!record||record.kind!=='click'||record.protocol==='click'||!record.write||!record.device.gatt?.connected)throw Error('Connect a Click v2 before sending the acknowledgement.');
 await gattOperation(record.device,()=>{
  if(controllers.disposed||record.closed||controllers.devices.get(id)!==record)throw Error('Controller connection cancelled.');
  return writeCharacteristic(record.write,new Uint8Array([0xff,0x04,0x00]));
 });
}
