export const HOP_HEIGHT=.5,HOP_GRAVITY=9.80665,UNSTUCK_DISTANCE=.5;
const launchSpeed=Math.sqrt(2*HOP_GRAVITY*HOP_HEIGHT),duration=2*launchSpeed/HOP_GRAVITY;
// Heights/distances are metres; rendering converts them to native world units.
export class BikeHop{
  constructor(){this.reset();}
  reset(){this.active=false;this.height=0;this.verticalSpeed=0;this.backRemaining=0;}
  start(speed){if(this.active)return false;this.active=true;this.verticalSpeed=launchSpeed;this.backRemaining=Math.abs(speed)<.1?UNSTUCK_DISTANCE:0;return true;}
  update(dt){
    if(!this.active||!Number.isFinite(dt)||dt<=0)return 0;
    const backward=Math.min(this.backRemaining,UNSTUCK_DISTANCE*dt/duration);this.backRemaining-=backward;
    this.height+=this.verticalSpeed*dt-.5*HOP_GRAVITY*dt*dt;this.verticalSpeed-=HOP_GRAVITY*dt;
    if(this.height<=0){this.reset();}return backward;
  }
  rise(metres){if(!this.active)return;this.height=Math.max(0,this.height-metres);if(!this.height&&this.verticalSpeed<0)this.reset();}
}
