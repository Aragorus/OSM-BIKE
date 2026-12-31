// Shared overlay: draw after terrain, roads, labels and the ridden trace.
export function drawQuestRoute(c,route,project,{width=4,markers=true}={}){
  if(!route?.points?.length)return;
  c.save();c.lineJoin='round';c.lineCap='round';c.setLineDash(route.preview?[6,4]:[]);c.beginPath();
  route.points.forEach((p,i)=>{const [x,y]=project(p.slice(1,4));c[i?'lineTo':'moveTo'](x,y);});
  c.strokeStyle='#18120af2';c.lineWidth=width+4;c.stroke();c.strokeStyle='#ffe14c';c.lineWidth=width;c.stroke();
  if(markers){
    const point=route.objective?.point??route.points.at(-1).slice(1,4),[x,y]=project(point);
    c.beginPath();c.arc(x,y,7,0,Math.PI*2);c.fillStyle='#ffda41';c.fill();c.strokeStyle='#211506';c.lineWidth=2;c.stroke();
    c.font='bold 11px Georgia';c.textAlign='center';c.textBaseline='middle';c.fillStyle='#2a1704';c.fillText(route.objective?.symbol??'?',x,y+.5);
  }
  c.restore();
}
export function questMapRoute(route,mapId){return route?.mapId===mapId?route:null;}

export function drawQuestGivers(c,givers,project,w,h){
  if(!givers)return;
  c.save();
  c.font='bold 11px system-ui';
  c.textAlign='center';
  c.textBaseline='middle';
  for(const giver of givers){
    if(!giver.offersQuest)continue;
    const [x,y]=project(giver.point);
    if(x<-7||x>w+7||y<-7||y>h+7)continue;
    c.beginPath();
    c.arc(x,y,6,0,Math.PI*2);
    c.fillStyle='#ffda41';
    c.fill();
    c.strokeStyle='#211506';
    c.lineWidth=1.5;
    c.stroke();
    c.fillStyle='#2a1704';
    c.fillText('!',x,y+.5);
  }
  c.restore();
}
