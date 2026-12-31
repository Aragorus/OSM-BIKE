import {PBR_DEFAULTS,pbrSettings} from './ground-pbr-controls.js?v=normal-only1';
import {distances,MAX_DISTANT_IMAGERY_RANGE} from './osm-distance.js?v=range30k1';
export const BLOOM_PARAMETERS=Object.freeze({
 threshold:{key:'bloomThreshold',min:0,max:1,defaultValue:.1},
 strength:{key:'bloomStrength',min:0,max:3,defaultValue:.1},
 radius:{key:'bloomRadius',min:0,max:1,defaultValue:.5},
 exposure:{key:'bloomExposure',min:.1,max:2,defaultValue:1}
});
const bloomParameters=Object.values(BLOOM_PARAMETERS);
export const BLOOM_DEFAULTS=Object.freeze(Object.fromEntries(bloomParameters.map(({key,defaultValue})=>[key,defaultValue])));
export function validBloomValue(value,{min,max}){return Number.isFinite(value)&&value>=min&&value<=max;}
export const DEFAULT_SHADOW_RADIUS=100;
const DEFAULT_FOG_DENSITY=10,DEFAULT_FOG_HEIGHT=10;
export const RENDER_DEFAULTS=Object.freeze({fps:60,resolution:1,antiAliasing:2,npcs:8,vegetation:500,vegetationAmount:100,drawDistance:4,renderDistance:1950,loadDistance:2400,distantImageryRange:16000,lowSatelliteBlend:100,highSatelliteBlend:0,...PBR_DEFAULTS,wildlife:true,shadows:true,shadowMode:'treegen',shadowHz:30,circularFog:true,zoneFog:true,fogDensity:DEFAULT_FOG_DENSITY,fogHeight:DEFAULT_FOG_HEIGHT,filmGrain:20,motionBlur:false,motionBlurIntensity:50,bloom:true,...BLOOM_DEFAULTS,canopyShafts:true,streetlamps:true,cameraIncline:true,bikeLean:true,cyclingComputer:true,dayNightCycle:true,localTime:true,bikeLights:true,weather:true,shadowIntensity:100,shadowResolution:2048,shadowDistance:600,shadowRadius:DEFAULT_SHADOW_RADIUS,shadowBlur:2,streetlampDistance:100,worldTime:720});
// Presets are complete bundles; expert edits are retained as custom settings.
export const GRAPHICS_PRESETS=Object.freeze({
 low:Object.freeze({...RENDER_DEFAULTS,fps:25,filmGrain:0,antiAliasing:0,npcs:4,vegetationAmount:50,drawDistance:1,renderDistance:485,loadDistance:935,distantImageryRange:0,shadows:false,bloom:false,canopyShafts:false,streetlamps:false,bikeLights:false,zoneFog:false,dayNightCycle:false}),
 medium:Object.freeze({...RENDER_DEFAULTS,shadowDistance:800}),
 high:Object.freeze({...RENDER_DEFAULTS,fps:60,antiAliasing:4,npcs:16,drawDistance:4,shadowHz:60,shadowDistance:1000,streetlampDistance:150,distantImageryRange:26000})
});
export function graphicsPresetName(settings){
 return Object.keys(GRAPHICS_PRESETS).find(name=>Object.keys(RENDER_DEFAULTS).filter(key=>key!=='worldTime'&&key!=='bikeLean'&&key!=='localTime').every(key=>settings[key]===GRAPHICS_PRESETS[name][key]))??'custom';
}
export function graphicsPreset(name,settings={}){
 if(!Object.hasOwn(GRAPHICS_PRESETS,name))throw Error('Choose Low, Medium or High graphics.');
 return renderSettings({...GRAPHICS_PRESETS[name],worldTime:settings.worldTime??RENDER_DEFAULTS.worldTime,cyclingComputer:settings.cyclingComputer,bikeLean:settings.bikeLean,localTime:settings.localTime});
}
export const SHADOW_FREQUENCIES=Object.freeze([1,10,15,30,60]);
const KEY='wowbike-render-settings';
const blendPercent=value=>Number.isFinite(value)?Math.round(Math.max(0,Math.min(100,value))):100;
export function renderSettings(value={}){return{fps:[25,30,60].includes(value?.fps)?value.fps:RENDER_DEFAULTS.fps,resolution:[1,.75,.5].includes(value?.resolution)?value.resolution:1,antiAliasing:[0,2,4].includes(value?.antiAliasing)?value.antiAliasing:2,npcs:[4,8,16].includes(value?.npcs)?value.npcs:8,vegetation:[100,200,250,500].includes(value?.vegetation)?value.vegetation:RENDER_DEFAULTS.vegetation,vegetationAmount:[25,50,75,100].includes(value?.vegetationAmount)?value.vegetationAmount:100,...distances(value),distantImageryRange:Number.isFinite(value?.distantImageryRange)?(value.distantImageryRange<=0?0:Math.round(Math.max(3000,Math.min(MAX_DISTANT_IMAGERY_RANGE,value.distantImageryRange)))):RENDER_DEFAULTS.distantImageryRange,lowSatelliteBlend:blendPercent(value?.lowSatelliteBlend),highSatelliteBlend:0,...pbrSettings(value),wildlife:value?.wildlife!==false,shadows:typeof value?.shadows==='boolean'?value.shadows:true,shadowMode:['treegen','classic'].includes(value?.shadowMode)?value.shadowMode:RENDER_DEFAULTS.shadowMode,shadowHz:SHADOW_FREQUENCIES.includes(value?.shadowHz)?value.shadowHz:30,circularFog:value?.circularFog!==false,zoneFog:value?.zoneFog!==false,fogDensity:Number.isFinite(value?.fogDensity)&&value.fogDensity>=0&&value.fogDensity<=200?value.fogDensity:DEFAULT_FOG_DENSITY,fogHeight:Number.isFinite(value?.fogHeight)&&value.fogHeight>=10&&value.fogHeight<=150?value.fogHeight:DEFAULT_FOG_HEIGHT,filmGrain:Number.isInteger(value?.filmGrain)&&value.filmGrain>=0&&value.filmGrain<=100?value.filmGrain:
  (value?.antiAliasing===0&&value?.bloom===false&&value?.canopyShafts===false?0:RENDER_DEFAULTS.filmGrain),
 motionBlur:value?.motionBlur===true,motionBlurIntensity:Number.isFinite(value?.motionBlurIntensity)?Math.round(Math.max(0,Math.min(100,value.motionBlurIntensity))):RENDER_DEFAULTS.motionBlurIntensity,
 bloom:value?.bloom!==false,...Object.fromEntries(bloomParameters.map(parameter=>[parameter.key,validBloomValue(value?.[parameter.key],parameter)?value[parameter.key]:parameter.defaultValue])),canopyShafts:value?.canopyShafts!==false,streetlamps:value?.streetlamps!==false,cameraIncline:value?.cameraIncline!==false,bikeLean:value?.bikeLean!==false,cyclingComputer:value?.cyclingComputer!==false,dayNightCycle:value?.dayNightCycle!==false,localTime:value?.localTime!==false,bikeLights:value?.bikeLights!==false,weather:value?.weather!==false,shadowIntensity:Number.isFinite(value?.shadowIntensity)&&value.shadowIntensity>=0&&value.shadowIntensity<=100?value.shadowIntensity:100,shadowResolution:Number.isInteger(value?.shadowResolution)&&value.shadowResolution>=64&&value.shadowResolution<=2048?value.shadowResolution:2048,shadowDistance:Number.isFinite(value?.shadowDistance)&&value.shadowDistance>=40&&value.shadowDistance<=1000?value.shadowDistance:600,shadowRadius:Number.isFinite(value?.shadowRadius)&&value.shadowRadius>=40&&value.shadowRadius<=1000?value.shadowRadius:DEFAULT_SHADOW_RADIUS,shadowBlur:Number.isFinite(value?.shadowBlur)&&value.shadowBlur>=0&&value.shadowBlur<=4?value.shadowBlur:2,streetlampDistance:Number.isFinite(value?.streetlampDistance)&&value.streetlampDistance>=50&&value.streetlampDistance<=200?value.streetlampDistance:100,worldTime:Number.isInteger(value?.worldTime)&&value.worldTime>=0&&value.worldTime<1440?value.worldTime:720};}
export function readRenderSettings(storage){try{storage??=globalThis.localStorage;const value=JSON.parse(storage?.getItem(KEY));if(value&&value.performanceVersion!==1){if(value.fps===60)value.fps=30;}if(value&&!(value.graphicsVersion>=2)&&value.shadowHz===15)value.shadowHz=30;if(value&&!(value.graphicsVersion>=3)&&value.shadowRadius===200)value.shadowRadius=DEFAULT_SHADOW_RADIUS;if(value&&!(value.graphicsVersion>=4))value.vegetation=RENDER_DEFAULTS.vegetation;if(value&&!(value.graphicsVersion>=5))value.drawDistance=4;if(value&&!(value.graphicsVersion>=6)){if(value.fogDensity===100)value.fogDensity=DEFAULT_FOG_DENSITY;if(value.fogHeight===45)value.fogHeight=DEFAULT_FOG_HEIGHT;}if(value&&!(value.graphicsVersion>=7)){Object.assign(value,{fps:60,resolution:1,shadows:true,shadowMode:'treegen'});}return renderSettings(value);}catch{return{...RENDER_DEFAULTS};}}
export function saveRenderSettings(value,storage){const settings=renderSettings(value);try{storage??=globalThis.localStorage;storage?.setItem(KEY,JSON.stringify({...settings,performanceVersion:1,graphicsVersion:7}));}catch{}return settings;}
// Keep phase across refresh rates that are not multiples of the target rate.
export class FrameLimiter{
 constructor(rate){this.setRate(rate);}
 setRate(rate){if(!Number.isFinite(rate)||rate<=0)throw Error('Invalid update frequency');this.interval=1000/rate;this.reset();}
 reset(){this.last=null;}
 shouldRun(now){if(this.last===null||now<this.last){this.last=now;return true;}const elapsed=now-this.last;if(elapsed+1e-5<this.interval)return false;this.last+=Math.floor((elapsed+1e-5)/this.interval)*this.interval;return true;}
}
