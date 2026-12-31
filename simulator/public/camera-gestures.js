const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export function scrollRideCamera(chase,zoom,delta){
  if(!Number.isFinite(delta)||!delta)return {chase,zoom};
  if(!chase)return delta>0?{chase:true,zoom:1}:{chase,zoom};
  const next=zoom*Math.exp(clamp(delta,-200,200)*.0018);
  return next<=.55?{chase:false,zoom:1}:{chase:true,zoom:Math.min(next,2.8)};
}
export function scrollFirstPersonCamera(approach,delta){
  return Number.isFinite(delta)?clamp(approach-clamp(delta,-200,200)*.0025,0,1):approach;
}
// Canvas touches never pan. Two fingers translate/scale the chase camera;
// adding/removing a finger reanchors the gesture instead of jumping the zoom.
export class CameraTouchGesture{
  constructor(){this.reset();}
  reset(){this.pointers=new Map();this.previous=null;this.pending=0;}
  sample(){if(this.pointers.size!==2)return null;const [a,b]=this.pointers.values();return {y:(a.y+b.y)/2,span:Math.hypot(a.x-b.x,a.y-b.y)};}
  start(id,x,y){this.pointers.set(id,{x,y});this.previous=this.sample();this.pending=0;}
  move(id,x,y){if(!this.pointers.has(id))return 0;this.pointers.set(id,{x,y});const next=this.sample(),previous=this.previous;this.previous=next;if(!next||!previous)return 0;
    const pinch=next.span>10&&previous.span>10?-Math.log(next.span/previous.span)/.0018:0;
    this.pending+=previous.y-next.y+pinch;if(Math.abs(this.pending)<=.5)return 0;const delta=this.pending;this.pending=0;return delta;
  }
  end(id){this.pointers.delete(id);this.previous=this.sample();this.pending=0;}
}
