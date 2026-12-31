// Heading uses Three.js yaw: 0 faces -Z, positive values turn left.
import {worldUnits,METRES_PER_WORLD_UNIT} from './units.js?v=0.1.0-alpha.3-outland';
export const MAX_STEP_HEIGHT_METRES=.8;
// Positions and substep distances use native world units. Keep normal ramps
// rideable while allowing short vertical ledges independently of frame speed.
export function canRideRise(rise,distance){return rise<=Math.max(worldUnits(MAX_STEP_HEIGHT_METRES)+1e-6,distance*1.2+.02);}
// Wheel centres of the authored model are at +/- .511675 native units.
export const BIKE_WHEELBASE=1.02335*METRES_PER_WORLD_UNIT;
export const BIKE_REAR_OFFSET=BIKE_WHEELBASE/2;
export const BIKE_LEAN_SCALE=.7;
export const MAX_BIKE_LEAN=42*Math.PI/180*BIKE_LEAN_SCALE;
const G=9.80665;
export function horizontalRideSpeed(speed,incline=0){
  if(!Number.isFinite(speed))return 0;
  return speed*Math.cos(Math.max(-90,Math.min(90,Number.isFinite(incline)?incline:0))*Math.PI/180);
}
export function steeringAngle(steering,speed,wheelbase=BIKE_WHEELBASE){
  return Math.max(-1,Math.min(1,steering))*Math.atan(1.15*wheelbase/Math.max(Math.abs(speed),1.6));
}
// Kinematic bicycle: yaw rate = horizontal velocity * tan(steer) / wheelbase.
// Match the same curvature as rideStep instead of estimating it from input.
export function bikeTurnRate(steering,horizontalSpeed,wheelbase=BIKE_WHEELBASE){
  if(!Number.isFinite(steering)||!Number.isFinite(horizontalSpeed)||!(wheelbase>0))return 0;
  return horizontalSpeed/wheelbase*Math.tan(steeringAngle(steering,horizontalSpeed,wheelbase));
}
// Steady-state lean balances gravity and centripetal acceleration.
// Positive yaw faces left (-X) and positive roll leans the top toward -X.
// Signed velocity also gives the correct roll when reversing.
export function bikeLeanAngle(horizontalSpeed,yawRate){
  if(!Number.isFinite(horizontalSpeed)||!Number.isFinite(yawRate))return 0;
  const angle=BIKE_LEAN_SCALE*Math.atan(horizontalSpeed*yawRate/G);
  return Math.max(-MAX_BIKE_LEAN,Math.min(MAX_BIKE_LEAN,angle))||0;
}
// Balance dynamics: one damped angular spring (no separate delayed target).
// The local controller below uses roll to develop curvature at riding speed.
export const MAX_LEAN_RATE=68*Math.PI/180,MAX_LEAN_ACCEL=300*Math.PI/180;
export function advanceBikeLean(state,target,dt){
  const clamp=(v,m)=>Math.max(-m,Math.min(m,v));
  if(!(dt>0)||!Number.isFinite(dt))return state.lean??0;
  target=clamp(Number.isFinite(target)?target:0,MAX_BIKE_LEAN);
  const steps=Math.max(1,Math.ceil(Math.min(dt,1)*120-1e-8)),h=Math.min(dt,1)/steps;
  let angle=state.lean??0,rate=state.leanVelocity??0;
  for(let i=0;i<steps;i++){
    const accel=clamp(100*(target-angle)-20*rate,MAX_LEAN_ACCEL);
    const next=clamp(rate+accel*h,MAX_LEAN_RATE);
    angle+=(rate+next)*.5*h;rate=next;
    if(Math.abs(angle)>MAX_BIKE_LEAN){angle=clamp(angle,MAX_BIKE_LEAN);if(rate*angle>0)rate=0;}
  }
  state.lean=angle;state.leanVelocity=rate;
  return angle;
}
// A rider commands curvature; at normal riding speed the balance controller
// develops lean and curvature together. At walking speed transition to direct
// steering, since lean is then a poor predictor of the front wheel angle.
// This is an assisted single-track model, not an unconstrained rigid-body bike.
export function advanceBalancedSteering(state,command,speed,dt,grip=.66){
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const v=Number.isFinite(speed)?speed:0,abs=Math.abs(v),v2=v*v;
  const maxAngle=steeringAngle(1,v);
  const h=Number.isFinite(dt)?clamp(dt,0,.2):0;
  const targetGrip=clamp(Number.isFinite(grip)?grip:.66,.12,1);
  state.grip=(state.grip??targetGrip)+(targetGrip-(state.grip??targetGrip))*(1-Math.exp(-h/.14));
  const lateralLimit=G*state.grip;
  const allowed=Math.min(1,Math.atan(BIKE_WHEELBASE*lateralLimit/Math.max(.01,v2))/maxAngle);
  const requested=clamp(Number.isFinite(command)?command:0,-allowed,allowed);
  state.inputSteer=(state.inputSteer??0)+(requested-(state.inputSteer??0))*(1-Math.exp(-11*h));
  const lean=advanceBikeLean(state,bikeLeanAngle(v,bikeTurnRate(requested,v)),h);
  const angle=Math.atan(BIKE_WHEELBASE*G*Math.tan(lean/BIKE_LEAN_SCALE)/Math.max(.01,v2));
  const balance=clamp((abs-2.5)/2.5,0,1),blend=balance*balance*(3-2*balance);
  const steering=clamp(state.inputSteer*(1-blend)+angle/maxAngle*blend,-allowed,allowed);
  return {steering,lean:bikeLeanAngle(v,bikeTurnRate(steering,v))};
}
// Cranks rotate around +X in the negative direction when riding forward.
// Front half of each pedal orbit is its downstroke. Ease to 12° toe-down
// there, returning to level on the upstroke, with opposite left/right phases.
export function pedalPitch(side,crankAngle){return-12*Math.PI/180*Math.max(0,side*Math.cos(crankAngle))**2||0;}
export function rideStep(heading,forward,steering,dt,speed=6,wheelbase=BIKE_WHEELBASE,rearOffset=wheelbase/2){
  const direction=Math.max(-1,Math.min(1,forward));
  const distance=direction*speed*dt;
  const turnRate=direction*bikeTurnRate(steering,speed,wheelbase);
  const turn=turnRate*dt;
  const middle=heading+turn/2;
  // Exact rear-axle arc (no lateral tyre slip). The published rider/camera
  // position is still the bicycle centre, so translate it from the two axles.
  const end=heading+turn,half=turn*.5,arc=distance*(Math.abs(half)<1e-7?1:Math.sin(half)/half);
  return {heading:end,dx:-Math.sin(middle)*arc+rearOffset*(Math.sin(heading)-Math.sin(end))||0,
    dz:-Math.cos(middle)*arc+rearOffset*(Math.cos(heading)-Math.cos(end))||0,turnRate};
}
// Signed longitudinal incline, independent of camera pitch and yaw.
export function inclineAt(sampleHeight,x,z,heading,baseline=2){
  const dx=-Math.sin(heading)*baseline/2,dz=-Math.cos(heading)*baseline/2;
  const front=sampleHeight(x+dx,z+dz),rear=sampleHeight(x-dx,z-dz);
  if(front===null||rear===null||!Number.isFinite(front)||!Number.isFinite(rear))return null;
  return Math.atan2(front-rear,baseline)*180/Math.PI;
}
export function formatIncline(degrees){
  if(degrees===null||!Number.isFinite(degrees))return '—';
  const rounded=Math.round(Math.tan(degrees*Math.PI/180)*1000)/10;
  return `${rounded>0?'+':''}${(rounded===0?0:rounded).toFixed(1)}%`;
}

// A wheel sample beyond a sharp ledge must not turn a flat approach into an
// invented steep downhill ramp. Real continuous ramps retain their full grade.
export function supportedInclineAt(sampleHeight,x,z,heading,baseline=2){
 const dx=-Math.sin(heading)*baseline/2,dz=-Math.cos(heading)*baseline/2;
 const front=sampleHeight(x+dx,z+dz),rear=sampleHeight(x-dx,z-dz),center=sampleHeight(x,z);
 if(![front,rear,center].every(Number.isFinite)||Math.abs(front-2*center+rear)>worldUnits(.3))return null;
 return Math.atan2(front-rear,baseline)*180/Math.PI;
}
