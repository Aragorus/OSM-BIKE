import {TEST_RIDE,requiredPower} from './physics.js?v=0.1.0-alpha.3-outland';

export const CHAINRINGS=Object.freeze([36,52]);
export const CASSETTE=Object.freeze([11,13,15,17,19,21,23,25,27,30,34]);
export const WHEEL_CIRCUMFERENCE=2.155; // metres
// Virtual presets; the default 11-speed 11–34 exactly matches the rider's bike.
export const CASSETTE_PRESETS=Object.freeze(Object.fromEntries(Object.entries({
  '11-32':[11,12,13,14,16,18,20,22,25,28,32],
  '11-34':CASSETTE,
  '11-46':[11,13,15,18,21,24,28,32,36,40,46],
  '11-36':[11,13,15,17,19,21,24,27,30,33,36],
  '12-32':[11,12,13,14,15,17,19,21,23,26,29,32],
  '12-34':[11,12,13,14,15,17,19,21,24,27,30,34],
  '12-36':[11,12,13,14,15,17,19,21,24,28,32,36],
  '13-32':[11,12,13,14,15,16,18,20,22,24,27,29,32],
  '13-34':[11,12,13,14,15,16,18,20,22,25,28,31,34],
  '13-36':[11,12,13,14,15,16,18,21,24,27,30,33,36],
}).map(([key,cogs])=>[key,Object.freeze([...cogs])])));
const gearsFor=cassette=>Object.freeze(CHAINRINGS.flatMap(front=>cassette.map(back=>Object.freeze({front,back,ratio:front/back,label:`${front}/${back}`}))).sort((a,b)=>a.ratio-b.ratio));
export const GEARS=gearsFor(CASSETTE);

export class VirtualDrivetrain{
  constructor(){this.enabled=true;this.configure(TEST_RIDE);this.cassette=CASSETTE;this.gears=GEARS;this.rearCount=11;this.rearMax=34;this.index=GEARS.findIndex(g=>g.label==='52/23');}
  configure(settings){this.settings={...settings};this.mass=settings.mass;}
  get gear(){return this.gears[this.index];}
  setCassette(count,max){const cassette=CASSETTE_PRESETS[`${count}-${max}`];if(!cassette)throw Error('Choose a supported cassette.');const {front,back}=this.gear;this.cassette=cassette;this.gears=gearsFor(cassette);this.rearCount=Number(count);this.rearMax=Number(max);const nearest=cassette.reduce((a,b)=>Math.abs(a-back)<=Math.abs(b-back)?a:b);this.index=this.gears.findIndex(g=>g.front===front&&g.back===nearest);}
  shift(direction){const before=this.index,{front,back}=this.gear,rear=this.cassette.indexOf(back),next=Math.max(0,Math.min(this.cassette.length-1,rear-Math.sign(direction)));this.index=this.gears.findIndex(g=>g.front===front&&g.back===this.cassette[next]);return this.index!==before;}
  shiftFront(){const {front,back}=this.gear;this.index=this.gears.findIndex(g=>g.front!==front&&g.back===back);}
  speed(cadence){return Number.isFinite(cadence)&&cadence>0?cadence*this.gear.ratio*WHEEL_CIRCUMFERENCE/60:0;}
  cadence(speed){return Math.max(0,speed)*60/(this.gear.ratio*WHEEL_CIRCUMFERENCE);}
  load(cadence,grade,{crr=TEST_RIDE.crr,limit=18}={}){
    const driven=this.speed(cadence);
    if(!driven||!Number.isFinite(grade))return 0;
    return Math.max(0,requiredPower(driven,Math.max(-limit/100,Math.min(limit/100,grade)),{...this.settings,mass:this.mass,crr}));
  }
}
