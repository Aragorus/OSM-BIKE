import {METRES_PER_WORLD_UNIT as M} from './units.js?v=0.1.0-alpha.3-outland';
import {GRADIENT_MULTIPLIER} from './gradient.js?v=real-grade1';
import {TEST_RIDE,equilibriumSpeed} from './physics.js?v=0.1.0-alpha.3-outland';

// Quest deadlines follow the same mass, drag and reduced grade as ride physics.
// A 65% FTP effort, 30% travel allowance and 45 s for stops leave room to navigate.
export function questBudget(route,{ftp=null,settings=TEST_RIDE}={}){
  const hasFtp=typeof ftp==='number'&&Number.isFinite(ftp)&&ftp>0&&ftp<=3000;
  const watts=hasFtp?ftp*.65:150;
  const physics={...TEST_RIDE,...settings};
  let distance=0,ascent=0,seconds=0;
  for(let i=1;i<route.points.length;i++){
    const a=route.points[i-1],b=route.points[i];
    if(!Array.isArray(a)||!Array.isArray(b)||!a.slice(1,4).every(Number.isFinite)||!b.slice(1,4).every(Number.isFinite))continue;
    const flat=Math.hypot(b[1]-a[1],b[3]-a[3])*M;
    const rise=(b[2]-a[2])*M;
    if(flat<.01)continue;
    const length=Math.hypot(flat,rise);
    distance+=length;ascent+=Math.max(0,rise)*GRADIENT_MULTIPLIER;
    const speed=Math.min(60/3.6,equilibriumSpeed(rise/flat*GRADIENT_MULTIPLIER,physics,watts));
    seconds+=length/Math.max(.1,speed);
  }
  return {distance,ascent,watts,hasFtp,seconds:Math.max(60,Math.ceil((seconds*1.3+45)/15)*15)};
}

export function questExperience(quest,budget){
  return Math.round((150+budget.distance*.25+budget.ascent*2)*(quest.timed?1.25:1)/5)*5;
}

export function ridingExperience(metres,grade=0){
  if(!Number.isFinite(metres)||metres<=0||!Number.isFinite(grade))return 0;
  const xp=metres*.1*Math.max(0,1+grade);return Number.isFinite(xp)?xp:0;
}

// Classic's level 1–60 experience requirements. XP persists locally across rides.
export const LEVEL_XP=Object.freeze([400,900,1400,2100,2800,3600,4500,5400,6500,7600,8800,10100,11400,12900,14400,16000,17700,19400,21300,23200,25200,27300,29400,31700,34000,36400,38900,41400,44300,47400,50800,54500,58600,62800,67100,71600,76100,80800,85700,90700,95800,101000,106300,111800,117500,123200,129100,135100,141200,147500,153900,160400,167100,173900,180800,187900,195000,202300,209800]);
export const MAX_XP=LEVEL_XP.reduce((sum,xp)=>sum+xp,0);
export function experienceProgress(total){
  total=Number.isSafeInteger(total)&&total>=0?Math.min(total,MAX_XP):0;
  let xp=total,level=1;
  while(level<60&&xp>=LEVEL_XP[level-1]){xp-=LEVEL_XP[level-1];level++;}
  return {total,level,xp:level===60?0:xp,needed:level===60?0:LEVEL_XP[level-1],fraction:level===60?1:xp/LEVEL_XP[level-1]};
}
export class QuestProgress{
  constructor(storage){
    this.storage=storage;this.total=0;this.ridingRemainder=0;
    try{const saved=JSON.parse(storage?.getItem('wowbike-quest-progress'));this.total=experienceProgress(saved?.total).total;const remainder=saved?.ridingRemainder;if(Number.isFinite(remainder)&&remainder>=0&&remainder<1)this.ridingRemainder=remainder;}catch{}
  }
  get state(){return experienceProgress(this.total);}
  save(){
    this.saved=false;try{if(this.storage){this.storage.setItem('wowbike-quest-progress',JSON.stringify({version:2,total:this.total,ridingRemainder:this.ridingRemainder}));this.saved=true;}}catch{}return this.saved;
  }
  awardRiding(metres,grade){
    if(this.total>=MAX_XP){this.ridingRemainder=0;return null;}
    const xp=ridingExperience(metres,grade);if(!xp)return null;
    const pending=this.ridingRemainder+xp,whole=Math.min(MAX_XP-this.total,Math.floor(pending+1e-9));
    this.ridingRemainder=whole===MAX_XP-this.total?0:Math.max(0,pending-whole);
    return whole>0?this.award(whole):null;
  }
  award(xp){
    const before=this.state;
    if(Number.isSafeInteger(xp)&&xp>0)this.total=Math.min(MAX_XP,this.total+xp);
    this.save();
    return {...this.state,previousLevel:before.level,gained:this.total-before.total,saved:this.saved};
  }
}
