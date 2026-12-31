import {projectRideGPS,RIDE_GPS_START} from './ride-gps.js?v=0.1.0-alpha.3-outland';
// Synthetic GPS projects Azeroth movement from the configured virtual starting coordinates.
// Keep real wall-clock timestamps; separate tracks at pauses and resets.
const escapeXML=value=>String(value).replace(/[<>&"']/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&apos;'}[c]));
export function rideTCX(summary,location){
  if(!Number.isFinite(summary.startedAt)||!Number.isFinite(summary.seconds)||summary.seconds<=0||summary.points.length<2)throw Error('Ride a little longer before exporting.');
  const gpsStart=summary.gpsStart||RIDE_GPS_START,coordinates=projectRideGPS(summary.points,gpsStart);
  const start=new Date(summary.startedAt).toISOString(),tracks=[],practice=summary.powerSources?.some(source=>source!=='sensor');let track=[],last=-Infinity;
  for(const [index,p] of summary.points.entries()){
    if(!Number.isFinite(p.elapsed)||p.elapsed<0||p.elapsed<=last||!Number.isFinite(p.distance))continue;
    if(p.break&&track.length){tracks.push(track.join(''));track=[];}
    last=p.elapsed;
    const time=new Date(summary.startedAt+Math.round(p.elapsed*1000)).toISOString(),position=coordinates[index],optional=[`<Position><LatitudeDegrees>${position.latitude.toFixed(8)}</LatitudeDegrees><LongitudeDegrees>${position.longitude.toFixed(8)}</LongitudeDegrees></Position>`];
    if(Number.isFinite(p.elevation))optional.push(`<AltitudeMeters>${p.elevation.toFixed(2)}</AltitudeMeters>`);
    optional.push(`<DistanceMeters>${Math.max(0,p.distance).toFixed(2)}</DistanceMeters>`);
    if(Number.isFinite(p.heartRate)&&p.heartRate>0)optional.push(`<HeartRateBpm><Value>${Math.min(255,Math.round(p.heartRate))}</Value></HeartRateBpm>`);
    if(Number.isFinite(p.cadence)&&p.cadence>=0&&p.cadence<255)optional.push(`<Cadence>${Math.round(p.cadence)}</Cadence>`);
    const extensions=[];
    if(Number.isFinite(p.speed)&&p.speed>=0)extensions.push(`<ae:Speed>${p.speed.toFixed(3)}</ae:Speed>`);
    if(Number.isFinite(p.power)&&p.power>=0)extensions.push(`<ae:Watts>${Math.min(65535,Math.round(p.power))}</ae:Watts>`);
    if(extensions.length)optional.push(`<Extensions><ae:TPX>${extensions.join('')}</ae:TPX></Extensions>`);
    track.push(`<Trackpoint><Time>${time}</Time>${optional.join('')}</Trackpoint>`);
  }
  if(track.length)tracks.push(track.join(''));
  if(last<=0)throw Error('No timed ride samples to export.');
  return `<?xml version="1.0" encoding="UTF-8"?>
<TrainingCenterDatabase xmlns="http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2" xmlns:ae="http://www.garmin.com/xmlschemas/ActivityExtension/v2" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2 https://www8.garmin.com/xmlschemas/TrainingCenterDatabasev2.xsd http://www.garmin.com/xmlschemas/ActivityExtension/v2 https://www8.garmin.com/xmlschemas/ActivityExtensionv2.xsd">
<Activities><Activity Sport="Biking"><Id>${start}</Id><Lap StartTime="${start}"><TotalTimeSeconds>${summary.seconds.toFixed(3)}</TotalTimeSeconds><DistanceMeters>${Math.max(0,summary.distance).toFixed(2)}</DistanceMeters><Calories>0</Calories><Intensity>Active</Intensity><TriggerMethod>Manual</TriggerMethod>${tracks.map(t=>`<Track>${t}</Track>`).join('')}</Lap><Notes>${escapeXML('WOW Bike indoor ride · '+(location?.label||'Azeroth')+'. Simulated distance and elevation (0.3 terrain scale). Synthetic virtual GPS starts at '+gpsStart.latitude+', '+gpsStart.longitude+' and follows Azeroth movement; this is not a real-world route. Calories not measured.'+(practice?' Includes simulated keyboard or auto-pilot practice.':''))}</Notes></Activity></Activities>
</TrainingCenterDatabase>`;
}
export function saveRideTCX(summary,location){
  const blob=new Blob([rideTCX(summary,location)],{type:'application/vnd.garmin.tcx+xml'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='wow-bike-'+new Date(summary.startedAt).toISOString().replace(/[:.]/g,'-')+'.tcx';a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);
}
