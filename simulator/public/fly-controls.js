// Free camera translation in metres. A/D moves across the camera's horizontal
// axis; it never changes yaw. Normalize combined input to keep diagonals even.
export function flyStep(yaw,pitch,forward,right,vertical,dt,speed=18){
  let x=-Math.sin(yaw)*Math.cos(pitch)*forward+Math.cos(yaw)*right;
  let y=Math.sin(pitch)*forward+vertical;
  let z=-Math.cos(yaw)*Math.cos(pitch)*forward-Math.sin(yaw)*right;
  const length=Math.max(1,Math.hypot(x,y,z)),distance=dt*speed/length;
  return{dx:x*distance||0,dy:y*distance||0,dz:z*distance||0};
}

// Local command. An exact match leaves ordinary world chat untouched.
export function flyCommand(message,change){
  const match=/^\/?fly\s+(on|off)$/i.exec(message.trim());
  if(!match)return false;
  change(match[1].toLowerCase()==='on');
  return true;
}
