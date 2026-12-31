export const GRADIENT_MULTIPLIER=1;
export class RideGradient{
  constructor({smoothingSeconds=4}={}){this.smoothingSeconds=smoothingSeconds;this.reset();}
  get multiplier(){return GRADIENT_MULTIPLIER;}
  reset(){this.raw=null;this.smoothed=null;}
  update(grade,dt){
    if(!Number.isFinite(grade)){this.reset();return null;}
    this.raw=grade;this.smoothed=this.smoothed===null?grade:this.smoothed+(grade-this.smoothed)*(1-Math.exp(-Math.max(0,dt)/this.smoothingSeconds));return this.effective;
  }
  get effective(){return this.smoothed===null?null:this.smoothed*this.multiplier;}
}
