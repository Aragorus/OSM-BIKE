export const POWER_ZONES=Object.freeze([
  {name:'Active recovery',upper:.55,range:'≤55% FTP',color:'#a8b7c0'},
  {name:'Endurance',upper:.75,range:'>55–75% FTP',color:'#66baf4'},
  {name:'Tempo',upper:.90,range:'>75–90% FTP',color:'#6bd197'},
  {name:'Threshold',upper:1.05,range:'>90–105% FTP',color:'#e7d56c'},
  {name:'VO₂ max',upper:1.20,range:'>105–120% FTP',color:'#eea45d'},
  {name:'Anaerobic',upper:1.50,range:'>120–150% FTP',color:'#ed7977'},
  {name:'Neuromuscular',upper:Infinity,range:'>150% FTP',color:'#c397ec'},
]);
export const HEART_ZONES=Object.freeze([
  {name:'Very light',lower:.50,range:'50–60% max HR',color:'#a8b7c0'},
  {name:'Light',lower:.60,range:'60–70% max HR',color:'#66baf4'},
  {name:'Moderate',lower:.70,range:'70–80% max HR',color:'#6bd197'},
  {name:'Hard',lower:.80,range:'80–90% max HR',color:'#eea45d'},
  {name:'Maximum',lower:.90,range:'≥90% max HR',color:'#ed7977'},
]);
export function trainingValue(value,kind){
  if(!['string','number'].includes(typeof value)||String(value).trim()==='')return null;
  const n=Number(value),max=kind==='ftp'?3000:300;return Number.isFinite(n)&&Number.isInteger(n)&&n>=1&&n<=max?n:null;
}
export function trainingProfile(value={}){return{ftp:trainingValue(value?.ftp,'ftp'),maxHeartRate:trainingValue(value?.maxHeartRate,'maxHeartRate')};}
export function timeInZones(distribution,reference,kind,totalSeconds){
  if(trainingValue(reference,kind==='power'?'ftp':'maxHeartRate')===null)return null;
  const definitions=kind==='power'?POWER_ZONES:HEART_ZONES,zones=definitions.map((z,i)=>({...z,id:i+1,seconds:0}));let recorded=0,below=0;
  for(const {value,seconds}of distribution||[]){
    if(!Number.isFinite(value)||!Number.isFinite(seconds)||seconds<=0||value<0||kind!=='power'&&value===0)continue;
    recorded+=seconds;const fraction=value/reference;
    if(kind==='power'){const index=zones.findIndex(z=>fraction<=z.upper);zones[index].seconds+=seconds;}
    else{const index=zones.findLastIndex(z=>fraction>=z.lower);if(index<0)below+=seconds;else zones[index].seconds+=seconds;}
  }
  const total=Math.max(0,Number.isFinite(totalSeconds)?totalSeconds:recorded),percent=seconds=>total?seconds/total*100:0;
  return{kind,reference,totalSeconds:total,recordedSeconds:recorded,missingSeconds:Math.max(0,total-recorded),belowSeconds:below,zones:zones.map(z=>({...z,percent:percent(z.seconds)})),belowPercent:percent(below)};
}
export function estimateRideZones(summary,profile){const p=trainingProfile(profile);return{...p,power:timeInZones(summary.powerDistribution,p.ftp,'power',summary.seconds),heartRate:timeInZones(summary.heartRateDistribution,p.maxHeartRate,'heartRate',summary.seconds)};}
