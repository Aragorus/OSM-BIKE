import {summaryLocationName,defaultRideName} from './ride-summary-labels.js?v=0.1.0-alpha.3-outland';
import {continents,populateContinents} from './continents.js?v=0.1.0-alpha.3-outland';
import {durationText} from './ride-session.js?v=0.1.0-alpha.3-outland';
import {saveRideImage} from './ride-image.js?v=0.1.0-alpha.3-outland';
import {saveRideTCX} from './ride-export.js?v=0.1.0-alpha.3-outland';
import {renderSegmentResults} from './segments-client.js?v=0.1.0-alpha.3-outland';
import {elevationBands} from './gradient-colors.js?v=0.1.0-alpha.3-outland';
import {estimateRideZones} from './ride-zones.js?v=0.1.0-alpha.3-outland';
import {RideRouteMap} from './ride-route-map.js?v=ride-balance1';
let summaryGeneration=0,summaryMap;
export function closeRideSummary(){summaryMap?.dispose();summaryMap=null;}
export function renderZonePanel(target,report,kind){
  target.replaceChildren();const text=(tag,value,cls)=>{const e=target.ownerDocument.createElement(tag);e.textContent=value;if(cls)e.className=cls;return e;};
  target.hidden=false;target.append(text('h3',kind==='power'?'Power zones':'Heart-rate zones'));
  if(!report){target.hidden=true;return;}
  const row=(label,range,seconds,percent,color)=>{const e=text('div','','zone-row'),name=text('div','','zone-label'),track=text('div','','zone-track'),fill=text('span','');name.append(text('strong',label),text('small',range));fill.style.width=Math.min(100,Math.max(0,percent))+'%';fill.style.background=color;track.append(fill);e.append(name,text('span',durationText(seconds),'zone-time'),text('span',percent.toFixed(1)+'%','zone-percent'),track);target.append(e);};
  for(const z of report.zones)row('Z'+z.id+' · '+z.name,z.range,z.seconds,z.percent,z.color);
  if(report.belowSeconds>0)row('Below Z1','<50% max HR',report.belowSeconds,report.belowPercent,'#788e90');
}
const NS='http://www.w3.org/2000/svg',node=(name,attrs={},text)=>{const n=document.createElementNS(NS,name);for(const[k,v]of Object.entries(attrs))n.setAttribute(k,v);if(text!==undefined)n.textContent=text;return n;};
export function rideChart(svg,points,{value,axis,label,unit,elevation=false,yStep=0}){
  svg.replaceChildren();svg.setAttribute('viewBox','0 0 640 210');svg.setAttribute('role','img');svg.setAttribute('aria-label',label);svg.append(node('title',{},label));
  const valid=points.filter(p=>Number.isFinite(value(p))&&Number.isFinite(axis(p)));if(!valid.length){svg.append(node('text',{x:320,y:105,'text-anchor':'middle',class:'chart-empty'},'No '+label.toLowerCase()+' readings'));return;}
  const xmax=Math.max(0,...points.map(axis).filter(Number.isFinite))||1,low=Math.min(...valid.map(value)),high=Math.max(...valid.map(value)),pad=Math.max(2,(high-low)*.1),lower=low>=0?Math.max(0,low-pad):low-pad,upper=high+pad;
  const ymin=yStep?Math.floor(lower/yStep)*yStep:lower,ymax=yStep?Math.ceil(upper/yStep)*yStep:upper;
  const x=p=>48+axis(p)/xmax*574,yAt=v=>174-(v-ymin)/(ymax-ymin)*144,y=p=>yAt(value(p));
  if(elevation)for(const band of elevationBands(points)){const first=band.points[0],last=band.points.at(-1),d='M'+x(first).toFixed(2)+' 174 L'+band.points.map(p=>x(p).toFixed(2)+' '+y(p).toFixed(2)).join(' L')+' L'+x(last).toFixed(2)+' 174 Z';svg.append(node('path',{d,fill:band.color,'fill-opacity':.82,class:'chart-elevation-fill'}));}
  const intervals=yStep?Math.round((ymax-ymin)/yStep):3;
  const labelEvery=Math.max(1,Math.ceil(intervals/12));
  for(let i=0;i<=intervals;i++){
    const v=yStep?ymax-i*yStep:ymax-(ymax-ymin)*i/intervals,yy=yAt(v);
    svg.append(node('line',{x1:48,x2:622,y1:yy,y2:yy,class:'chart-grid'}));
    if(i%labelEvery===0)svg.append(node('text',{x:40,y:yy+4,'text-anchor':'end',class:'chart-label'},Math.round(v)));
  }
  for(let i=0;i<5;i++)svg.append(node('text',{x:48+574*i/4,y:196,'text-anchor':'middle',class:'chart-label'},(xmax*i/4).toFixed(xmax<.4?2:1)));
  svg.append(node('text',{x:622,y:209,'text-anchor':'end',class:'chart-label'},unit));let path='',connected=false;
  for(const p of points){if(!Number.isFinite(value(p))){connected=false;continue;}path+=(connected&&!p.break?' L':' M')+x(p).toFixed(2)+' '+y(p).toFixed(2);connected=true;}
  svg.append(node('path',{d:path,fill:'none',class:'chart-series'}));if(valid.length===1)svg.append(node('circle',{cx:x(valid[0]),cy:y(valid[0]),r:3,class:'chart-point'}));
}
import {rideGPX} from './earth-track.js?v=router1';
export function showRideSummary(summary,location,{route,segmentResults=[],saveRoute,training={},geo}={}){
  document.getElementById('summary-save-tcx').onclick=()=>{document.getElementById('summary-tcx-status').hidden=false;try{saveRideTCX(summary,location);document.getElementById('summary-tcx-status').textContent='Ride .TCX downloaded.';}catch(error){document.getElementById('summary-tcx-status').textContent=error.message;}};
  document.getElementById('summary-save-tcx').disabled=summary.seconds<=0;
  document.getElementById('summary-tcx-status').textContent='';document.getElementById('summary-tcx-status').hidden=true;
  const generation=++summaryGeneration;summary.segments=segmentResults;renderSegmentResults(segmentResults);document.getElementById('summary-segments').open=segmentResults.length>0;
  const $=id=>document.getElementById(id);$('summary-location').textContent=summaryLocationName(location);$('summary-location').hidden=!summaryLocationName(location);$('summary-time').textContent=durationText(summary.seconds);$('summary-speed').textContent=summary.averageSpeed.toFixed(1)+' km/h';$('summary-power').textContent=summary.averagePower===null?'—':Math.round(summary.averagePower)+' W';$('summary-heart').textContent=summary.averageHeartRate===null?'—':Math.round(summary.averageHeartRate)+' bpm';$('summary-distance').textContent=(summary.distance/1000).toFixed(2)+' km';$('summary-elevation').textContent=Math.round(summary.gain)+' m';$('summary-elapsed').textContent='Elapsed '+durationText(summary.elapsed)+' · Ride time excludes pauses and designing';
  closeRideSummary();const trace=summary.points.some(p=>Number.isFinite(p.x)&&Number.isFinite(p.z))?summary.points:(route?.points||[]).map(p=>({x:p[1],z:p[3],mapId:location?.mapId}));const maps=[...new Set(trace.filter(p=>Number.isFinite(p.x)&&Number.isFinite(p.z)).map(p=>p.mapId).filter(id=>continents.has(id)))],mapId=maps.includes(location?.mapId)?location.mapId:maps[0]??location?.mapId;summaryMap=new RideRouteMap($('summary-route-map'),trace,mapId,{width:800,height:640});const mapSelect=$('summary-map-continent');if(mapSelect){populateContinents(mapSelect,maps);mapSelect.hidden=maps.length<2;mapSelect.value=String(mapId);mapSelect.onchange=()=>summaryMap?.setMap(Number(mapSelect.value));}summary.zones=estimateRideZones(summary,training);renderZonePanel($('summary-power-zones'),summary.zones.power,'power');renderZonePanel($('summary-heart-zones'),summary.zones.heartRate,'heartRate');
  rideChart($('summary-elevation-chart'),summary.points,{value:p=>p.elevation,axis:p=>p.distance/1000,label:'Elevation profile',unit:'Distance · km',elevation:true});rideChart($('summary-heart-chart'),summary.points,{value:p=>p.heartRate,axis:p=>p.time/60,label:'Heart rate',yStep:10,unit:'Ride time · min'});$('summary-panel').hidden=false;$('summary-panel').scrollTop=0;$('summary-save-image').focus({preventScroll:true});
  $('summary-image-status').textContent='';$('summary-image-status').hidden=true;$('summary-save-image').disabled=false;$('summary-save-image').onclick=async()=>{const button=$('summary-save-image');button.disabled=true;$('summary-image-status').hidden=false;$('summary-image-status').textContent='Saving screenshot…';try{await saveRideImage(summary,location,{routeImage:$('summary-route-map').toDataURL('image/jpeg',.92)});if(generation===summaryGeneration)$('summary-image-status').textContent='Ride JPG downloaded. Check your browser’s downloads.';}catch(error){if(generation===summaryGeneration){$('summary-image-status').textContent=error.message;button.disabled=false;}}finally{if(generation===summaryGeneration)button.disabled=false;}};
  const cannotSave=!route||route.points.length<2||!!route.usedTransport;
  $('summary-route-name').value=defaultRideName(location);$('summary-route-name').disabled=false;
  $('summary-save-route').disabled=cannotSave;$('summary-save-route').textContent='Save route';
  $('summary-route-status').textContent=route?.usedTransport?'This ride includes a dock transfer. Save individual cycling sections using route recording on land.':route?.interrupted?'This route stops before your reset. Save it to ride again from Routes.':'Save this ride to your Routes menu on this device.';
  const exp=$('summary-export-gpx');exp.hidden=!geo;exp.disabled=cannotSave;
  exp.onclick=()=>{
    try{
      const title=$('summary-route-name').value.trim()||defaultRideName(location);
      const xml=rideGPX(route.points,geo,title),link=document.createElement('a');
      link.href=URL.createObjectURL(new Blob([xml],{type:'application/gpx+xml'}));
      link.download=title.replace(/[<>:"/\\|?*]/g,'-')+'.gpx';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000);
      $('summary-route-status').textContent='GPX downloaded.';
    }catch(error){$('summary-route-status').textContent=error.message;}
  };
  $('summary-route-form').onsubmit=async event=>{
    event.preventDefault();const title=$('summary-route-name').value.trim();
    if(!title||cannotSave||$('summary-save-route').disabled)return;
    $('summary-save-route').disabled=true;$('summary-route-status').textContent='Saving route.';
    try{const saved=await saveRoute(route,title);if(generation!==summaryGeneration)return;$('summary-route-status').textContent='Saved "'+saved.title+'". Open Routes to ride it again.';$('summary-route-name').disabled=true;}
    catch(error){if(generation===summaryGeneration){$('summary-route-status').textContent=error.message+' Your route is still available here; try again or export GPX.';$('summary-save-route').disabled=false;}}
  };
}
