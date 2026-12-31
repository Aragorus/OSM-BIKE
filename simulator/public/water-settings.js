export const WATER_PARAMETERS=Object.freeze({
 waveHeight:{group:'Sea waves',label:'Swell height',min:0,max:1.5,step:.01,value:.44,unit:'m'},
 waveLength:{group:'Sea waves',label:'Swell spacing',min:20,max:150,step:1,value:55,unit:'m'},
 waveSpeed:{group:'Sea waves',label:'Swell speed',min:0,max:3,step:.05,value:1,unit:'×'},
 waveIrregularity:{group:'Sea waves',label:'Swell irregularity',min:0,max:1,step:.01,value:.8,unit:'%'},
 shorewardWaves:{group:'Sea waves',label:'Shoreward wave bias',min:0,max:1,step:.01,value:1,unit:'%'},
 chopStrength:{group:'Sea waves',label:'Chop strength',min:0,max:3,step:.05,value:1,unit:'×'},
 chopSpeed:{group:'Sea waves',label:'Chop speed',min:0,max:3,step:.05,value:1,unit:'×'},
 chopSize:{group:'Sea waves',label:'Chop size',min:.25,max:4,step:.05,value:1,unit:'×'},
 riverSpeed:{group:'Rivers and lakes',label:'River current speed',min:0,max:3,step:.05,value:1,unit:'×'},
 riverRipples:{group:'Rivers and lakes',label:'River ripple strength',min:0,max:3,step:.05,value:1,unit:'×'},
 lakeRipples:{group:'Rivers and lakes',label:'Lake ripple strength',min:0,max:3,step:.05,value:1,unit:'×'},
 lakeSpeed:{group:'Rivers and lakes',label:'Lake ripple speed',min:0,max:3,step:.05,value:1,unit:'×'},
 seaShallowOpacity:{group:'Water appearance',label:'Shallow sea opacity',min:0,max:1,step:.01,value:.94,unit:'%'},
 seaDeepOpacity:{group:'Water appearance',label:'Deep sea opacity',min:0,max:1,step:.01,value:1,unit:'%'},
 freshShallowOpacity:{group:'Water appearance',label:'Shallow freshwater opacity',min:0,max:1,step:.01,value:.8,unit:'%'},
 freshDeepOpacity:{group:'Water appearance',label:'Deep freshwater opacity',min:0,max:1,step:.01,value:.98,unit:'%'},
 depthDistance:{group:'Water appearance',label:'Depth color distance',min:.5,max:30,step:.1,value:8.3,unit:'m'},
 seaBrightness:{group:'Water appearance',label:'Sea color brightness',min:.25,max:4,step:.05,value:1,unit:'×'},
 freshBrightness:{group:'Water appearance',label:'Freshwater color brightness',min:.25,max:4,step:.05,value:1,unit:'×'},
 reflection:{group:'Reflections and sunlight',label:'Sky reflection',min:0,max:2,step:.05,value:1,unit:'×'},
 sunGlitter:{group:'Reflections and sunlight',label:'Sun glitter',min:0,max:3,step:.05,value:1,unit:'×'},
 glitterSharpness:{group:'Reflections and sunlight',label:'Glitter sharpness',min:20,max:300,step:1,value:95},
 seaFoamStrength:{group:'Sea foam',label:'Foam strength',min:0,max:1,step:.01,value:.9,unit:'%'},
 seaFoamWidth:{group:'Sea foam',label:'Foam depth reach',min:.05,max:6,step:.05,value:3,unit:'m'},
 seaFoamSize:{group:'Sea foam',label:'Foam detail size',min:.25,max:4,step:.05,value:1,unit:'×'},
 seaFoamSpeed:{group:'Sea foam',label:'Foam wash speed',min:0,max:3,step:.05,value:1,unit:'×'},
 seaFoamSoftness:{group:'Sea foam',label:'Foam softness',min:0,max:1,step:.01,value:.75,unit:'%'},
 seaShorelineBreakup:{group:'Sea foam',label:'Shoreline breakup',min:0,max:1,step:.01,value:.7,unit:'%'},
 seaShorelineSize:{group:'Sea foam',label:'Shoreline noise size',min:.25,max:4,step:.05,value:1,unit:'×'},
 freshFoamStrength:{group:'River and lake foam',label:'Foam strength',min:0,max:1,step:.01,value:.9,unit:'%'},
 freshFoamWidth:{group:'River and lake foam',label:'Foam depth reach',min:.05,max:3,step:.05,value:.3,unit:'m'},
 freshFoamSize:{group:'River and lake foam',label:'Foam detail size',min:.25,max:4,step:.05,value:1,unit:'×'},
 freshFoamSpeed:{group:'River and lake foam',label:'Foam wash speed',min:0,max:3,step:.05,value:1,unit:'×'},
 freshFoamSoftness:{group:'River and lake foam',label:'Foam softness',min:0,max:1,step:.01,value:.75,unit:'%'},
 freshShorelineBreakup:{group:'River and lake foam',label:'Shoreline breakup',min:0,max:1,step:.01,value:.7,unit:'%'},
 freshShorelineSize:{group:'River and lake foam',label:'Shoreline noise size',min:.25,max:4,step:.05,value:1,unit:'×'},
 waterfallSpeed:{group:'Waterfalls',label:'Falling water speed',min:0,max:3,step:.05,value:1,unit:'×'},
 waterfallOpacity:{group:'Waterfalls',label:'Waterfall opacity',min:0,max:1,step:.01,value:1,unit:'%'},
 sprayStrength:{group:'Waterfalls',label:'Spray strength',min:0,max:2,step:.05,value:1,unit:'×'},
});
export const WATER_DEFAULTS=Object.freeze(Object.fromEntries(Object.entries(WATER_PARAMETERS).map(([key,p])=>[key,p.value])));
const KEY='wowbike-water-settings';
const REVISION_KEY='wowbike-water-defaults-revision';
let publishedDefaults=WATER_DEFAULTS;
export const sharedWaterDefaults=()=>({...publishedDefaults});
export function waterSettings(value={},defaults=publishedDefaults){
 // Preserve shared appearance tuning from older profiles. The old shared depth
 // reach intentionally gives way to the new 3 m / 0.3 m defaults on migration.
 const migrated={...value};for(const part of ['Strength','Size','Speed','Softness'])for(const kind of ['sea','fresh']){const key=kind+'Foam'+part;if(!Number.isFinite(migrated[key])&&Number.isFinite(value?.['foam'+part]))migrated[key]=value['foam'+part];}
 for(const part of ['Breakup','Size'])for(const kind of ['sea','fresh']){const key=kind+'Shoreline'+part;if(!Number.isFinite(migrated[key])&&Number.isFinite(value?.['shoreline'+part]))migrated[key]=value['shoreline'+part];}
 return Object.fromEntries(Object.entries(WATER_PARAMETERS).map(([key,p])=>[key,Number.isFinite(migrated[key])?Math.max(p.min,Math.min(p.max,migrated[key])):defaults[key]??p.value]));
}
export function readWaterSettings(storage){try{storage??=globalThis.localStorage;return waterSettings(JSON.parse(storage?.getItem(KEY)));}catch{return sharedWaterDefaults();}}
export function saveWaterSettings(value,storage){const settings=waterSettings(value);try{storage??=globalThis.localStorage;storage?.setItem(KEY,JSON.stringify(settings));}catch{}return settings;}
export function waterDefaultsProfile(value,revision=new Date().toISOString()){return {version:1,revision,settings:waterSettings(value)};}
export async function loadWaterDefaults({fetch:request=globalThis.fetch,storage}={}){
 try{
  const response=await request(new URL('./data/water-defaults.json',import.meta.url),{cache:'no-store',signal:AbortSignal.timeout(4000)});if(!response.ok)return false;
  const profile=await response.json();if(profile?.published===false)return false;if(profile?.version!==1||typeof profile.revision!=='string'||!profile.revision.trim()||profile.revision.length>100||!profile.settings||!Object.entries(profile.settings).some(([key,value])=>WATER_PARAMETERS[key]&&Number.isFinite(value)))return false;
  publishedDefaults=Object.freeze(waterSettings(profile.settings,WATER_DEFAULTS));
  // A newly published profile reaches existing players too. Later local tuning
  // remains until another revision is published, or Reset defaults is selected.
  try{storage??=globalThis.localStorage;if(storage&&storage.getItem(REVISION_KEY)!==profile.revision){storage.setItem(KEY,JSON.stringify(publishedDefaults));storage.setItem(REVISION_KEY,profile.revision);}}catch{}
  return true;
 }catch{return false;}
}
export function waterSettingLabel(value,parameter){const number=parameter.unit==='%'?Math.round(value*100):Number(value.toFixed(2));return number+(parameter.unit?' '+parameter.unit:'');}
