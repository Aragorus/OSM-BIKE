import {METRES_PER_WORLD_UNIT as M} from './units.js';
export const EARTH_ROOM='earth',EARTH_MAP=25833,EARTH_PEER_RADIUS=5000;
const rad=Math.PI/180;
export const isEarthState=s=>s?.map===EARTH_MAP&&s?.room===EARTH_ROOM;
export function validEarthPosition(s){return Number.isFinite(s?.lat)&&Math.abs(s.lat)<=85&&Number.isFinite(s.lon)&&Math.abs(s.lon)<=180&&Number.isFinite(s.elevation)&&s.elevation>=-12000&&s.elevation<=12000;}
export function encodeEarthRider(state,frame){
 const {x,y,z,...rest}=state,[lat,lon]=frame.inverse(x*M,z*M);
 return {...rest,map:EARTH_MAP,room:EARTH_ROOM,lat,lon,elevation:y*M};
}
export function decodeEarthRider(state,frame){
 if(!isEarthState(state)||!validEarthPosition(state))return null;
 const [x,z]=frame.project([state.lat,state.lon]);return {...state,x:x/M,y:state.elevation/M,z:z/M};
}
export function earthPeersNear(a,b){
 if(!isEarthState(a)||!isEarthState(b)||!validEarthPosition(a)||!validEarthPosition(b))return false;
 const h=Math.sin((b.lat-a.lat)*rad/2)**2+Math.cos(a.lat*rad)*Math.cos(b.lat*rad)*Math.sin((b.lon-a.lon)*rad/2)**2;
 return h<=Math.sin(EARTH_PEER_RADIUS/(2*6371008.8))**2;
}
