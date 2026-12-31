import {durationText} from './ride-session.js?v=0.1.0-alpha.3-outland';

const JPEG_QUALITY=.86;
async function downloadJpeg(canvas,filename){
  const blob=await new Promise((resolve,reject)=>canvas.toBlob(
    value=>value?resolve(value):reject(Error('Could not create the screenshot.')),'image/jpeg',JPEG_QUALITY));
  const url=URL.createObjectURL(blob),link=document.createElement('a');
  link.href=url;link.download=filename;link.click();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
}

export function saveCameraScreenshot(canvas,draw,location){
  draw();
  const stamp=new Date().toISOString().slice(0,19).replace(/[:T]/g,'-');
  return downloadJpeg(canvas,'wowbike-screenshot-'+(location?.id||'ride')+'-'+stamp+'.jpg');
}

export async function saveRideImage(summary,location,{routeImage}={}){
  const canvas=document.createElement('canvas');canvas.width=1920;canvas.height=1080;
  const c=canvas.getContext('2d');
  c.fillStyle='#101610';c.fillRect(0,0,canvas.width,canvas.height);
  c.fillStyle='#d9bd79';c.font='20px system-ui';c.fillText('AZEROTH CYCLING',64,76);
  c.fillStyle='#fff1d3';c.font='bold 42px Georgia';c.fillText('Ride complete',64,138);
  c.fillStyle='#b8b8a1';c.font='20px system-ui';c.fillText(location?.label||'Azeroth',64,182,460);
  const reading=(value,unit)=>Number.isFinite(value)?Math.round(value)+' '+unit:'—';
  const stats=[
    ['Ride Time',durationText(summary.seconds)],
    ['Average Speed',Number.isFinite(summary.averageSpeed)?summary.averageSpeed.toFixed(1)+' km/h':'—'],
    ['Average Power',reading(summary.averagePower,'W')],
    ['Average Heart Rate',reading(summary.averageHeartRate,'bpm')],
    ['Distance',(summary.distance/1000).toFixed(2)+' km'],
    ['Elevation Gain',reading(summary.gain,'m')]
  ];
  stats.forEach(([label,value],i)=>{
    const y=254+i*124;
    c.fillStyle='#b8b8a1';c.font='22px system-ui';c.fillText(label,64,y);
    c.fillStyle='#f4d993';c.font='48px ui-monospace,monospace';c.fillText(value,64,y+58,460);
    if(i<stats.length-1){c.fillStyle='#383b2b';c.fillRect(64,y+84,460,1);}
  });
  const map={x:584,y:40,width:1296,height:1000};
  c.fillStyle='#172f31';c.fillRect(map.x,map.y,map.width,map.height);
  if(routeImage){
    const image=new Image();image.src=routeImage;await image.decode();
    // Fit the complete map without stretching its geography or cropping the trace.
    const scale=Math.min(map.width/image.width,map.height/image.height);
    c.drawImage(image,map.x+(map.width-image.width*scale)/2,map.y+(map.height-image.height*scale)/2,image.width*scale,image.height*scale);
  }else{
    c.fillStyle='#fff1d3';c.font='26px system-ui';c.textAlign='center';
    c.fillText('No route positions recorded',map.x+map.width/2,map.y+map.height/2);c.textAlign='left';
  }
  c.fillStyle='#101610df';c.fillRect(map.x+24,map.y+map.height-62,306,42);
  c.font='18px system-ui';c.fillStyle='#62e79b';c.fillText('● Start',map.x+40,map.y+map.height-34);
  c.fillStyle='#ef8585';c.fillText('◆ Finish',map.x+172,map.y+map.height-34);
  await downloadJpeg(canvas,'wowbike-'+(location?.id||'ride')+'-'+new Date().toISOString().slice(0,10)+'.jpg');
}
