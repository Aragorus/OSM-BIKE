// Synthetic activity coordinates, never the rider's real location.
const R=6371000,rad=Math.PI/180;
export const RIDE_GPS_START=Object.freeze({latitude:75.35234051440541,longitude:140.38494096196033});
export function projectRideGPS(points,start){
  let latitude=start.latitude,longitude=start.longitude,bearing=0,previous=null;
  return points.map(p=>{
    if(previous&&Number.isFinite(p.distance)&&Number.isFinite(previous.distance)){
      const distance=Math.max(0,p.distance-previous.distance);
      if(!p.break&&p.mapId===previous.mapId&&[p.x,p.z,previous.x,previous.z].every(Number.isFinite)){
        const dx=p.x-previous.x,dz=p.z-previous.z;if(Math.hypot(dx,dz)>.001)bearing=Math.atan2(-dx,-dz);
      }
      const rise=!p.break&&Number.isFinite(p.elevation)&&Number.isFinite(previous.elevation)?p.elevation-previous.elevation:0;
      const angular=Math.sqrt(Math.max(0,distance*distance-rise*rise))/R,lat=latitude*rad,lon=longitude*rad;
      const nextLat=Math.asin(Math.sin(lat)*Math.cos(angular)+Math.cos(lat)*Math.sin(angular)*Math.cos(bearing));
      const nextLon=lon+Math.atan2(Math.sin(bearing)*Math.sin(angular)*Math.cos(lat),Math.cos(angular)-Math.sin(lat)*Math.sin(nextLat));
      latitude=nextLat/rad;longitude=((nextLon/rad+540)%360)-180;
    }
    previous=p;return{latitude,longitude};
  });
}
