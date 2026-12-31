// Real-use ride profile recorded from the original hosted Sa Calobra TEST run.
// No fixed-pose replay, GPU fence, preflight, or persisted settings override.
export const realRideProfile=Object.freeze({fps:60,resolution:1,antiAliasing:2,
 renderDistance:2000,loadDistance:5000,distantImageryRange:30000,lowSatelliteBlend:70,
 pbrEnabled:true,pbrNormalStrength:100,pbrGrassStrength:100,pbrRoughness:100,pbrRange:100,
 filmGrain:20,motionBlur:true,motionBlurIntensity:50,cameraIncline:true,bikeLean:true,cyclingComputer:true,
 worldTime:790,dayNightCycle:true,localTime:false,weather:true,wildlife:true,bikeLights:true,zoneFog:true,fogDensity:50,fogHeight:20,
 canopyShafts:true,shadows:true,shadowMode:'treegen',shadowHz:10,shadowResolution:512,shadowDistance:1000,shadowRadius:150,shadowBlur:2,shadowIntensity:70,
 bloom:true,bloomStrength:.2,bloomThreshold:.2,bloomRadius:.5,bloomExposure:1});
export const realRideControls=Object.freeze({'tree-mode':'original','tree-detail':'high','tree-distance':'150','tree-budget':'160','grass-mode':'treegen','nav-layer':'satellite','live-traffic':'on'});
export class RealRideRecorder{
 constructor(){this.active=false;this.result=null;}
 start(now){this.active=true;this.started=now;this.last=null;this.frames=0;this.intervals=[];this.hud=[];this.lastHudAt=-Infinity;this.result=null;}
 frame(now,fps,metres){if(!this.active)return;this.frames++;if(this.last!==null)this.intervals.push(now-this.last);this.last=now;
  if(Number.isFinite(fps)&&now-this.lastHudAt>=850){this.hud.push({seconds:(now-this.started)/1000,fps,metres});this.lastHudAt=now;}}
 finish(now,extra={}){if(!this.active)return this.result;this.active=false;const intervals=[...this.intervals].sort((a,b)=>a-b),f=this.hud.map(s=>s.fps),durationMs=now-this.started;
  this.result={...extra,durationMs,renderedFrames:this.frames,renderLoopFps:durationMs>0?1000*this.frames/durationMs:null,frameIntervalP95Ms:intervals.length?intervals[Math.ceil(intervals.length*.95)-1]:null,frameIntervalMaxMs:intervals.at(-1)??null,hudFps:f.length?f.reduce((a,b)=>a+b,0)/f.length:null,hudSamples:this.hud};return this.result;}
}
