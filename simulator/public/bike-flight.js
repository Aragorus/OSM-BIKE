export const GRAVITY=9.80665,JUMP_HEIGHT=.5,FORWARD_JUMP_BOOST=2,BACKWARD_HOP_DISTANCE=.5,MAX_FALL_SPEED=60;
const jumpSpeed=Math.sqrt(2*GRAVITY*JUMP_HEIGHT),jumpDuration=2*jumpSpeed/GRAVITY;
// Velocities and displacement are in metres. World/render coordinates are
// converted at the movement boundary, including native moving-platform speed.
export class BikeFlight{
 constructor(){this.reset();}
 reset(){this.active=false;this.vx=0;this.vy=0;this.vz=0;this.height=0;this.elapsed=0;this.stopOnLanding=false;}
 get horizontalSpeed(){return Math.hypot(this.vx,this.vz);}
 get pitch(){return this.stopOnLanding?0:Math.max(-35,Math.min(35,Math.atan2(this.vy,Math.max(3,this.horizontalSpeed))*180/Math.PI*.55));}
 start({heading=0,speed=0,forward=false,backward=false,verticalSpeed=0}={}){
  if(this.active)return false;
  const back=backward||!forward&&Math.abs(speed)<.1;
  const horizontal=back?-BACKWARD_HOP_DISTANCE/jumpDuration:forward?Math.max(speed,Math.min(12,Math.max(0,speed)+FORWARD_JUMP_BOOST)):speed;
  this.fall({vx:-Math.sin(heading)*horizontal,vz:-Math.cos(heading)*horizontal,vy:jumpSpeed+verticalSpeed});this.stopOnLanding=back;return true;
 }
 fall({vx=0,vy=0,vz=0}={}){this.active=true;this.vx=vx;this.vy=vy;this.vz=vz;this.height=0;this.elapsed=0;this.stopOnLanding=false;}
 step(dt){
  if(!this.active||!Number.isFinite(dt)||dt<=0)return {dx:0,dy:0,dz:0};
  const next=Math.max(-MAX_FALL_SPEED,this.vy-GRAVITY*dt),dy=(this.vy+next)*.5*dt;this.vy=next;this.height+=dy;this.elapsed+=dt;
  return {dx:this.vx*dt,dy,dz:this.vz*dt};
 }
 hitWall(){this.vx=0;this.vz=0;}
 land(heading=0){const speed=this.stopOnLanding?0:-Math.sin(heading)*this.vx-Math.cos(heading)*this.vz;this.reset();return speed;}
}

export function crossesLandingSurface(fromY,toY,floor,verticalSpeed,supportSpeed=0,supportRise=0,epsilon=.02){
 return floor!==null&&verticalSpeed<=supportSpeed&&fromY>=floor-Math.max(epsilon,supportRise+epsilon)&&toY<=floor+epsilon;
}
