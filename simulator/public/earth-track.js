import {METRES_PER_WORLD_UNIT as M} from './units.js';
import {DOLOMITES_ID} from './dolomites-grid.js';

const rad=Math.PI/180,R=6371008.8;
const wrap=deg=>((deg+180)%360+360)%360-180;
export function validatePoint(lat,lon){
  if(!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>85||Math.abs(lon)>180)
    throw Error('Use latitude from -85 to 85 and longitude from -180 to 180.');
  return [lat,lon];
}

// Keep track contents in this tab. Ignore waypoints, extensions and personal metadata.
export function readGPX(xml,filename){
  if(/<!DOCTYPE|<!ENTITY/i.test(xml))throw Error('GPX files with custom XML entities are unsupported.');
  const doc=new DOMParser().parseFromString(xml,'application/xml');
  if(doc.documentElement.localName!=='gpx'||doc.getElementsByTagName('parsererror').length)throw Error('Choose a valid GPX file.');
  const children=(el,tag)=>Array.from(el.children).filter(e=>e.localName===tag);
  const title=filename.replace(/\.gpx$/i,'').slice(0,70);
  const tracks=[];
  for(const entry of doc.documentElement.children){
    const route=entry.localName==='rte';
    if(!route&&entry.localName!=='trk')continue;
    const label=children(entry,'name')[0]?.textContent.trim().slice(0,70)||title;
    const segments=route?[entry]:children(entry,'trkseg');
    for(const [i,segment] of segments.entries()){
      const coords=children(segment,route?'rtept':'trkpt').map(point=>{
        const attr=k=>point.getAttribute(k)?.trim()||'NaN';
        const ll=validatePoint(Number(attr('lat')),Number(attr('lon')));
        const h=Number(children(point,'ele')[0]?.textContent??NaN);
        return [...ll,Number.isFinite(h)?h:null];
      });
      if(coords.length<2)continue;
      const metres=lengthOf(coords);
      if(metres>1)tracks.push({coords,title:segments.length>1?label+' / '+(i+1):label,metres});
    }
  }
  if(!tracks.length)throw Error('No rideable track or route found. Include at least two distinct track or route points.');
  return tracks;
}
export function distance([a,b],[c,d]){
  // Local WGS84 radii avoid the projection bias of long mountain rides.
  const phi=(a+c)*rad*.5,dt=(c-a)*rad,dl=wrap(d-b)*rad;
  if(Math.abs(dt)+Math.abs(dl)>.02){
    const h=Math.sin(dt/2)**2+Math.cos(a*rad)*Math.cos(c*rad)*Math.sin(dl/2)**2;
    return 2*R*Math.asin(Math.min(1,Math.sqrt(h)));
  }
  const w=Math.sqrt(1-.00669437999*Math.sin(phi)**2);
  return Math.hypot(6378137*Math.cos(phi)*dl/w,6335439.327*dt/(w*w*w));
}
export const lengthOf=points=>points.reduce((s,p,i)=>i?s+distance(points[i-1],p):0,0);

// Local metric coordinates, with west and north positive as in the simulator.
// World tile addresses remain continuous across the antimeridian.
export function earthFrame([lat,lon]){
  validatePoint(lat,lon);
  const scale=R*Math.cos(lat*rad),merc=y=>Math.asinh(Math.tan(y*rad)),y0=merc(lat);
  const project=([a,b])=>[-wrap(b-lon)*rad*scale,(merc(a)-y0)*scale];
  const inverse=(x,z)=>[Math.atan(Math.sinh(y0+z/scale))/rad,wrap(lon-x/scale/rad)];
  const tiles=zoom=>{
    const n=2**zoom,span=2*Math.PI*scale/n,u=(lon+180)/360*n,v=(1-y0/Math.PI)*n/2;
    return {n,span,at:(x,z)=>[u-x/span,v-z/span],world:(i,j)=>[(u-i)*span,(v-j)*span]};
  };
  return {project,inverse,tiles};
}
export function rideGPX(points,geo,title){
  const name=title.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
  const xml=points.map(([,x,y,z])=>{
    const [lat,lon]=geo(x,z);
    return '<trkpt lat="'+lat.toFixed(7)+'" lon="'+lon.toFixed(7)+'"><ele>'+(y*M).toFixed(2)+'</ele></trkpt>';
  });
  return '<gpx version="1.1" creator="WOW Bike" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>'+name+'</name><trkseg>'+xml.join('')+'</trkseg></trk></gpx>';
}

export function trackRoute({coords,title,routingProvider},frame,index=0){
  const points=[];
  let s=0,last;
  for(const point of coords.slice(index)){
    const [x,z]=frame.project(point),prev=points.at(-1);
    if(prev){
      const step=Math.hypot(x-prev[1]*M,z-prev[3]*M);
      if(step<.05)continue;
      s+=distance(last,point);
    }
    last=point;
    points.push([s,x/M,(point[2]??0)/M,z/M,0]);
  }
  if(points.length<2)throw Error('No remaining track to ride.');
  for(let i=0;i<points.length;i++){
    const a=points[Math.max(0,i-1)],b=points[Math.min(points.length-1,i+1)];
    points[i][4]=Math.atan2(a[1]-b[1],a[3]-b[3]);
  }
  return {title,mapId:DOLOMITES_ID,location:'earth',planned:true,points,metres:s,startIndex:0,...(routingProvider?{routingProvider}:{})};
}
