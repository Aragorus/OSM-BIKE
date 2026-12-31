// Dismissing a dock menu or arriving there arms it again only after leaving.
import {worldUnits} from './units.js?v=0.1.0-alpha.3-outland';
export function inDockVicinity(dock,position,margin=worldUnits(30)){
 if(!position)return true; // Missing support samples must never rearm the menu.
 const {x,z}=position;
 if(dock.id==='booty-bay'||!dock.regions?.length)return Math.hypot(x-dock.quay[0],z-dock.quay[2])<=(dock.id==='booty-bay'?worldUnits(dock.radius):worldUnits(50))+margin;
 return dock.regions.some(({box:[minX,minZ,maxX,maxZ]})=>x>=minX-margin&&x<=maxX+margin&&z>=minZ-margin&&z<=maxZ+margin);
}
export class DockVisit{
 constructor(){this.current=null;this.blocked=null;}
 observe(dock,position){
  if(this.blocked&&!inDockVicinity(this.blocked,position))this.blocked=null;
  if(!dock||this.current||this.blocked)return false;
  this.current=dock;return true;
 }
 dismiss(){if(this.current)this.blocked=this.current;this.current=null;}
 arrive(dock){this.current=null;this.blocked=dock;}
 reset(){this.current=null;this.blocked=null;}
}
export class DockTravelMenu{
 constructor({panel,list,close,docks,onTravel,onClose=()=>{}}){Object.assign(this,{panel,list,close,docks,onTravel,onClose});this.origin=null;close.onclick=()=>this.hide();panel.addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();this.hide();}if(event.key==='Tab'){const buttons=[...panel.querySelectorAll('button:not(:disabled)')],index=buttons.indexOf(document.activeElement);if(event.shiftKey&&index<=0){event.preventDefault();buttons.at(-1)?.focus();}else if(!event.shiftKey&&index===buttons.length-1){event.preventDefault();buttons[0]?.focus();}}});}
 get visible(){return !this.panel.hidden;}
 show(origin){this.origin=origin;this.list.replaceChildren();for(const dock of [...this.docks].sort((a,b)=>a.name.localeCompare(b.name))){const button=document.createElement('button');button.type='button';button.textContent=dock.name+(dock.id===origin.id?' · You are here':'');button.disabled=dock.id===origin.id;button.dataset.dock=dock.id;button.onclick=()=>{if(!this.visible||button.disabled)return;this.hide();this.onTravel(dock,origin);};this.list.append(button);}this.panel.hidden=false;this.close.focus();}
 hide(){if(!this.visible)return;this.panel.hidden=true;this.origin=null;this.onClose();}
}
