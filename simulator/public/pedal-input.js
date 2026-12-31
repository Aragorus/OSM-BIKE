// A captured two-axis pointer may leave the button. Positive yaw turns left;
// positive drive accelerates and negative drive brakes to a stop, then reverses.
const axis=delta=>-Math.sign(delta)*Math.min(1,Math.max(0,Math.abs(delta)-6)/66)||0;
export class PedalSteering{
  constructor(){this.reset();}
  start(id,x,y=0){if(this.pointers.has(id))return;this.pointers.set(id,{start:x,x,startY:y,y});if(this.owner===null)this.owner=id;}
  move(id,x,y){const p=this.pointers.get(id);if(!p)return;p.x=x;if(Number.isFinite(y))p.y=y;if(id!==this.owner)return;this.value=axis(p.x-p.start);this.drive=axis(p.y-p.startY);}
  get throttle(){return Math.max(0,this.drive);}
  get reverse(){return this.drive<-.05;}
  end(id){this.pointers.delete(id);if(id!==this.owner)return;this.value=0;this.drive=0;this.owner=this.pointers.keys().next().value??null;if(this.owner!==null){const p=this.pointers.get(this.owner);p.start=p.x;p.startY=p.y;}}
  reset(){this.pointers=new Map();this.owner=null;this.value=0;this.drive=0;}
}
