const BASE=1600/3*32;
const rounded=value=>Math.round(value*100)/100;
export function geometryPosition(rider,origin,eyeHeight=0){return{x:rounded(rider.x+origin.x),y:rounded(rider.y-eyeHeight),z:rounded(rider.z+origin.z)};}
export function gpsCoordinateLabel(position,geolocate){
 const ll=geolocate?.(position.x,position.z);
 return ll?.length>=2&&ll.slice(0,2).every(Number.isFinite)?ll.slice(0,2).map(v=>v.toFixed(6)).join(', '):coordinateLabel(position);
}
export function coordinateLabel(position){return 'X '+position.x.toFixed(1)+'  Y '+position.y.toFixed(1)+'  Z '+position.z.toFixed(1);}
export function geometryIssueReport({position,mapId,area,worldObjects,graphics,camera,now=Date.now()}){
 const nearby=[];
 for(const record of worldObjects?.models?.values()||[]){for(const p of record.placements||[]){if(!p.p)continue;const dx=BASE-p.p[0]-position.x,dz=BASE-p.p[2]-position.z;nearby.push({file:p.file,placementId:p.id,name:record.info?.name,type:record.info?.type,distance:rounded(Math.hypot(dx,dz)),loaded:!!record.loaded,groups:record.info?.groups?.map(g=>g.file),placement:p});}}
 nearby.sort((a,b)=>a.distance-b.distance);
 const block=worldObjects?.lastBlock;
 return{schema:1,recordedAt:new Date(now).toISOString(),clientVersion:new URL(import.meta.url).searchParams.get('v')||'development',mapId,area,position,coordinateSystem:'Simulator world units; X/Z include streaming origin, Y is rider ground height',tile:{x:Math.floor(32-position.x/(1600/3)),y:Math.floor(32-position.z/(1600/3))},sceneOrigin:worldObjects?.origin?{...worldObjects.origin}:null,camera:camera?{position:camera.position.toArray(),quaternion:camera.quaternion.toArray(),near:camera.near,far:camera.far}:null,graphics:{...graphics},lastCollision:block&&block.mapId===mapId&&now-block.time<60000?block:null,nearbyModels:nearby.slice(0,32)};
}
export function saveGeometryIssue(report){const blob=new Blob([JSON.stringify(report,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='wowbike-geometry-'+report.mapId+'-'+report.recordedAt.replace(/[:.]/g,'-')+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
