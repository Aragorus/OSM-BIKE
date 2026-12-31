import {DOCKS} from './dock-data.js?v=0.1.0-alpha.3-outland';
export function drawShipStops(c,mapId,project,{labels=true,ships=null}={}){
 c.save();c.font='12px Georgia';c.textAlign='center';c.textBaseline='middle';
 for(const port of DOCKS){if(port.mapId!==mapId)continue;const [x,y]=project(port.quay);if(!Number.isFinite(x)||!Number.isFinite(y))continue;c.beginPath();c.arc(x,y,7,0,Math.PI*2);c.fillStyle='#163f50';c.fill();c.strokeStyle='#79e5f0';c.lineWidth=1.5;c.stroke();c.fillStyle='#e3fbff';c.fillText('S',x,y+.5);if(labels){c.font='11px Georgia';c.fillText(port.name,x,y-14);c.font='12px Georgia';}}
 if(ships)for(const state of ships.states.values()){if(state.frame.mapId!==mapId)continue;const [x,y]=project(state.frame.position);c.fillStyle='#6fe0f2';c.beginPath();c.arc(x,y,3,0,Math.PI*2);c.fill();}
 c.restore();
}
