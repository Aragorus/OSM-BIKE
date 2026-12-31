export function drawTimeTrials(c,trials,mapId,project,{width=3,rotation=0,radius=Infinity}={}){
  if(!trials?.length)return;
  c.save();
  c.lineJoin='round';
  c.lineCap='round';
  c.setLineDash([]);
  for(const trial of trials){
    if(trial.mapId!==mapId)continue;
    c.beginPath();
    let previous=null,connected=false,visible=false;
    for(const point of trial.points){
      const current=project(point);
      if(previous){
        const [ax,ay]=previous,[bx,by]=current;
        const outside=(ax<-radius&&bx<-radius)||(ax>radius&&bx>radius)||
          (ay<-radius&&by<-radius)||(ay>radius&&by>radius);
        if(!outside){
          if(!connected)c.moveTo(ax,ay);
          c.lineTo(bx,by);
          visible=true;
        }
        connected=!outside;
      }
      previous=current;
    }
    if(visible){
      c.strokeStyle='#10241a';
      c.lineWidth=width+2;
      c.stroke();
      c.strokeStyle='#63e88a';
      c.lineWidth=width;
      c.stroke();
    }
  }
  for(const trial of trials){
    if(trial.mapId!==mapId||!trial.points.length)continue;
    const [x,y]=project(trial.points[0]);
    if(Math.hypot(x,y)>radius)continue;
    c.save();
    c.translate(x,y);
    c.rotate(-rotation);
    c.fillStyle='#153721';
    c.strokeStyle='#63e88a';
    c.lineWidth=1.5;
    c.fillRect(-10,-7,20,14);
    c.strokeRect(-10,-7,20,14);
    c.font='bold 9px system-ui';
    c.textAlign='center';
    c.textBaseline='middle';
    c.fillStyle='#e6ffeb';
    c.fillText('TT',0,.5);
    c.restore();
  }
  c.restore();
}
