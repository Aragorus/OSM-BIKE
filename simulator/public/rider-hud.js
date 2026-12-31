export const RIDER_COLORS=Object.freeze(['#5ee4e5','#ffb454','#d98aff','#80df75','#ff859b','#88afff','#f4e76e','#71e8b4','#f49edc','#b6c973','#c5adff','#ff9e72','#9ed6ff','#d0e4a5','#ffccdf','#c9bc9c']);
export class RiderColors{
 constructor(){this.colors=new Map();}
 sync(ids){const active=new Set(ids);for(const id of this.colors.keys())if(!active.has(id))this.colors.delete(id);for(const id of [...active].sort())this.get(id);}
 get(id){if(this.colors.has(id))return this.colors.get(id);let hash=0;for(const c of String(id))hash=(hash*31+c.charCodeAt(0))>>>0;const used=new Set(this.colors.values());for(let i=0;i<RIDER_COLORS.length;i++){const color=RIDER_COLORS[(hash+i)%RIDER_COLORS.length];if(!used.has(color)){this.colors.set(id,color);return color;}}return'#ffffff';}
}
export function riderMapMarker(point,radius=70){const distance=Math.hypot(point.x,point.y),edge=distance>radius,scale=Math.min(1,(radius-(edge?8:5))/(distance||1));return{x:point.x*scale,y:point.y*scale,edge,angle:Math.atan2(point.y,point.x)};}
export function riderDistance(metres){return metres<1000?Math.round(metres)+' m':(metres/1000).toFixed(1)+' km';}
import {continents} from './continents.js?v=0.1.0-alpha.3-outland';
export function riderAreaName(areaId,mapId,areas,fallback=''){return areas?.[areaId]?.name||fallback||(mapId===25833?'OpenStreetMap':continents.get(mapId)?.name||'Unknown continent');}
