// The guided balance model is an assist, not a limit on route tracking.
import {advanceBalancedSteering,bikeLeanAngle,bikeTurnRate} from './riding.js?v=ride-balance1';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
function smooth(a,b,v){const t=clamp((v-a)/(b-a),0,1);return t*t*(3-2*t);}
const damp=(current,target,rate,dt)=>current+(target-current)*(1-Math.exp(-rate*dt));

export function advanceRideSteering(state,previous,command,speed,dt,{guided=false,mount=false,grip=.66}={}){
  // Exactly the previous manual response; no grip cap, balance latency, or
  // retained guided steering state when the rider takes over.
  if(!guided||mount){
    if(state.guided)for(const key of Object.keys(state))delete state[key];
    return {steering:damp(previous,command,guided?10:12,dt),lean:null,balanceWeight:0};
  }
  if(!state.guided){state.guided=true;state.guidanceSteer=previous;}
  const balance=advanceBalancedSteering(state,command,speed,dt,grip);
  state.guidanceSteer=damp(state.guidanceSteer,command,10,dt);
  const v=Math.abs(speed);
  // Direct wheel steering is appropriate at walking speeds. At high speed,
  // the previous grip/roll limit made the rider miss bends. Retain the full
  // geometric guidance authority there and blend it in whenever tracking
  // requires a sharper correction, even at ordinary riding speeds.
  const speedWeight=smooth(2.2,4.5,v)*(1-smooth(8,12.5,v));
  const correction=smooth(.035,.175,Math.abs(balance.steering-state.guidanceSteer));
  const balanceWeight=speedWeight*(1-correction);
  const steering=state.guidanceSteer+(balance.steering-state.guidanceSteer)*balanceWeight;
  return {steering,lean:bikeLeanAngle(speed,bikeTurnRate(steering,speed)),balanceWeight};
}
