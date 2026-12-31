import {WATER_PARAMETERS,sharedWaterDefaults,waterDefaultsProfile,waterSettings,waterSettingLabel} from './water-settings.js?v=0.1.0-alpha.3-outland';

export class WaterSettingsPanel{
 constructor(document,{read,onChange,onOpen=()=>{},onClose=()=>{}}){
  Object.assign(this,{document,read,onChange,onOpen,onClose});this.controls=new Map();
  const panel=this.panel=document.createElement('dialog');panel.id='water-settings-panel';panel.className='water-settings-panel';panel.setAttribute('aria-labelledby','water-settings-title');
  const header=document.createElement('header'),title=document.createElement('h2');title.id='water-settings-title';title.textContent='Water settings';
  const close=this.closeButton=document.createElement('button');close.type='button';close.className='water-settings-close';close.textContent='×';close.setAttribute('aria-label','Close water settings');close.onclick=()=>this.close();header.append(title,close);panel.append(header);
  const help=document.createElement('p');help.className='water-settings-help';help.textContent='Adjust live while you watch the water. Saved on this device.';panel.append(help);
  const groups=new Map();
  for(const [key,parameter]of Object.entries(WATER_PARAMETERS)){
   let group=groups.get(parameter.group);if(!group){group=document.createElement('details');group.open=['Sea foam','River and lake foam'].includes(parameter.group);const summary=document.createElement('summary');summary.textContent=parameter.group;group.append(summary);groups.set(parameter.group,group);panel.append(group);}
   const row=document.createElement('label');row.htmlFor='water-'+key;row.className='water-setting';const name=document.createElement('span');name.textContent=parameter.label;
   const output=document.createElement('output');output.htmlFor='water-'+key;output.id='water-'+key+'-value';
   const input=document.createElement('input');input.id='water-'+key;input.type='range';input.min=parameter.min;input.max=parameter.max;input.step=parameter.step;input.setAttribute('aria-describedby',output.id);
   input.addEventListener('input',()=>{this.settings=waterSettings({...this.settings,[key]:Number(input.value)});this.updateControl(key);this.onChange({...this.settings});});
   row.append(name,output,input);group.append(row);this.controls.set(key,{input,output,parameter});
  }
  const publish=document.createElement('button');publish.type='button';publish.id='water-settings-export';publish.textContent='Export server defaults';publish.onclick=()=>this.exportDefaults();panel.append(publish);
  const publishHelp=document.createElement('p');publishHelp.className='water-settings-help';publishHelp.textContent='Upload the exported water-defaults.json to the server’s data folder. Everyone receives the profile when they reload.';panel.append(publishHelp);
  const footer=document.createElement('footer'),reset=document.createElement('button');reset.type='button';reset.id='water-settings-reset';reset.textContent='Reset defaults';reset.onclick=()=>{this.render(sharedWaterDefaults());this.onChange({...this.settings});};
  const done=document.createElement('button');done.type='button';done.textContent='Done';done.onclick=()=>this.close();footer.append(reset,done);panel.append(footer);
  panel.addEventListener('keydown',event=>{if(event.code==='Escape'){event.preventDefault();event.stopPropagation();this.close();}});panel.addEventListener('cancel',event=>{event.preventDefault();this.close();});
  panel.addEventListener('close',()=>{if(this.wasOpen){this.wasOpen=false;this.onClose();}});document.body.append(panel);this.render(read());
 }
 get visible(){return this.panel.open;}
 exportDefaults(){const blob=new Blob([JSON.stringify(waterDefaultsProfile(this.settings),null,2)+'\n'],{type:'application/json'}),url=URL.createObjectURL(blob),link=this.document.createElement('a');link.href=url;link.download='water-defaults.json';this.panel.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
 updateControl(key){const {input,output,parameter}=this.controls.get(key);input.value=this.settings[key];output.textContent=waterSettingLabel(this.settings[key],parameter);input.setAttribute('aria-valuetext',output.textContent);}
 render(value){this.settings=waterSettings(value);for(const key of this.controls.keys())this.updateControl(key);}
 open(){if(this.visible)return;this.render(this.read());this.onOpen();this.wasOpen=true;this.panel.showModal();this.closeButton.focus({preventScroll:true});}
 close(){if(this.visible)this.panel.close();}
 dispose(){this.close();this.panel.remove();}
}
