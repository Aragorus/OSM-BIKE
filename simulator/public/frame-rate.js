// Count completed game frames, not the display's unthrottled RAF callbacks.
export class FrameRateCounter{
  constructor(){this.reset();}
  reset(){this.started=null;this.last=null;this.frames=0;this.value=null;}
  frame(now){
    if(!Number.isFinite(now))return null;
    if(this.last===null||now<this.last||now-this.last>1500){this.started=now;this.last=now;this.frames=0;this.value=null;return null;}
    this.last=now;this.frames++;const elapsed=now-this.started;
    if(elapsed<1000)return null;this.value=Math.round(this.frames*1000/elapsed);this.started=now;this.frames=0;return this.value;
  }
}
