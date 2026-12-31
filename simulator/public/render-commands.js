import {BLOOM_PARAMETERS,validBloomValue} from './render-settings.js?v=motionblur1';

export function renderCommand(text){
 const command=text.trim().toLowerCase().replace(/^\//,'').replace(/\s+/g,' ');
 if(command==='water settings')return {kind:'water-settings'};
 if(/^time(?: |$)/.test(command)){
  const match=/^time ([01]?\d|2[0-3])[:.]([0-5]\d)$/.exec(command);
  return match?{kind:'time',minute:Number(match[1])*60+Number(match[2])}:{kind:'time',error:'Use time HH:MM, for example time 14:54.'};
 }
 if(/^bloom intensity(?: |$)/.test(command)){
  const match=/^bloom intensity (100|[0-9]{1,2})%?$/.exec(command);
  return match?{kind:'bloom-intensity',value:Number(match[1])}:{kind:'bloom-intensity',error:'Use bloom intensity 0–100.'};
 }
 const bloom=/^bloom (threshold|treshold|strength|radius|exposure)(?: (.*))?$/.exec(command);
 if(bloom){
  const parameter=bloom[1]==='treshold'?'threshold':bloom[1];
  if(bloom[2]===undefined)return {kind:'bloom-parameter',parameter};
  const range=BLOOM_PARAMETERS[parameter],value=Number(bloom[2]);
  const valid=/^(?:[0-9]+(?:[.][0-9]*)?|[.][0-9]+)$/.test(bloom[2])&&validBloomValue(value,range);
  return valid?{kind:'bloom-parameter',parameter,value}:{kind:'bloom-parameter',error:'Use bloom '+parameter+' '+range.min+'–'+range.max+'.'};
 }
 const atmosphere=/^(bloom|circular fog|zone fog|volumetric lighting|canopy shafts|streetlamps|camera incline) (on|off)$/.exec(command);
 if(atmosphere){
  const setting={bloom:'bloom','circular fog':'circularFog','zone fog':'zoneFog',streetlamps:'streetlamps','camera incline':'cameraIncline','volumetric lighting':'canopyShafts','canopy shafts':'canopyShafts'}[atmosphere[1]];
  return {kind:'atmosphere',setting,enabled:atmosphere[2]==='on'};
 }
 if(/^shadows? settings$/.test(command))return{kind:'shadow-settings'};
 const shadowMap=/^shadows? map (near|far|both)$/.exec(command);
 if(shadowMap)return{kind:'shadow-map',mode:shadowMap[1]};
 const shadowFaces=/^shadows? near faces (front|back|both|default)$/.exec(command);
 if(shadowFaces)return{kind:'shadow-near-faces',mode:shadowFaces[1]};
 const setting=/^shadows? (intensity|resolution|radius|distance|blur)(?: (.*))?$/.exec(command);
 if(setting){const value=setting[2]?.trim()?Number(setting[2]):NaN,key=setting[1],valid=Number.isFinite(value)&&(key==='intensity'?value>=0&&value<=100:key==='resolution'?Number.isInteger(value)&&value>=64&&value<=2048:key==='blur'?value>=0&&value<=4:value>=40&&value<=1000);return valid?{kind:'shadow-setting',setting:key,value}:{kind:'shadow-setting',error:key==='intensity'?'Use shadow intensity 0–100.':key==='resolution'?'Use shadow resolution 64–2048 (whole pixels).':key==='blur'?'Use shadow blur 0–4.':key==='distance'?'Use shadow distance 40–1000 (metres).':'Use shadow radius 40–1000 (metres).'};}
 switch(command){
  case 'shadow on':case 'enable shadows':return{kind:'shadows',enabled:true};
  case 'shadow off':case 'disable shadows':return{kind:'shadows',enabled:false};
  case 'drawdistance far':return{kind:'drawdistance',radius:2};
  case 'drawdistance ultra':
  case 'drawdistance 9x9':return{kind:'drawdistance',radius:4};
  case 'drawdistance near':return{kind:'drawdistance',radius:1};
  default:return /^shadows? (on|off|settings)/.test(command)?{kind:'shadow-setting',error:'Use shadow on, shadow off, or shadow settings.'}:null;
 }
}
