export const RIDER_TTL=20000;
export const RIDER_UPDATE_INTERVAL=250,RIDER_INTERPOLATION_DELAY=300;
const mix=(a,b,t)=>a+(b-a)*t;
export function blendState(a,b,t){
  const result={...b};for(const key of ['x','y','z','speed','incline','steering'])result[key]=mix(a[key],b[key],t);
  result.aero=mix(a.aero??0,b.aero??0,t);
  if(Number.isFinite(a.cadence)&&Number.isFinite(b.cadence))result.cadence=mix(a.cadence,b.cadence,t);
  const turn=Math.atan2(Math.sin(b.heading-a.heading),Math.cos(b.heading-a.heading));result.heading=a.heading+turn*t;result.pedalling=t<.5?a.pedalling:b.pedalling;return result;
}
export class RiderTrack{
  constructor(){this.samples=[];}
  push(rider){const last=this.samples.at(-1);if(last&&(rider.sequence<=last.sequence||rider.updated<=last.updated))return;
    if(last&&Math.hypot(rider.state.x-last.state.x,rider.state.y-last.state.y,rider.state.z-last.state.z)>100)this.samples=[];
    this.samples.push(rider);if(this.samples.length>8)this.samples.shift();
  }
  at(serverTime,maxPrediction=.5){const samples=this.samples;if(!samples.length)return null;if(serverTime<=samples[0].updated)return{...samples[0].state};
    for(let i=1;i<samples.length;i++)if(serverTime<=samples[i].updated){const a=samples[i-1],b=samples[i];return blendState(a.state,b.state,(serverTime-a.updated)/(b.updated-a.updated));}
    const last=samples.at(-1),state={...last.state},seconds=Math.min(maxPrediction,Math.max(0,(serverTime-last.updated)/1000)),distance=state.speed*seconds/.9144,grade=state.incline*Math.PI/180;
    state.x-=Math.sin(state.heading)*distance*Math.cos(grade);state.z-=Math.cos(state.heading)*distance*Math.cos(grade);state.y+=Math.sin(grade)*distance;return state;
  }
}
