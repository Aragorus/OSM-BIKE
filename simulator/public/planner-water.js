const BASE=1600/3*32;
export function drawPlannerWater(c,data,{cx,cz,scale},width,height){
 if(!data)return;const step=data.stepWorld,x=n=>width/2+(cx-BASE+n*step)*scale,z=n=>height/2+(cz-BASE+n*step)*scale;
 const minRow=Math.floor((BASE-cz-height/2/scale)/step),maxRow=Math.ceil((BASE-cz+height/2/scale)/step);
 c.save();c.fillStyle='#153f55';
 for(const row of data.rows){if(row[0]<minRow||row[0]>maxRow)continue;const y=z(row[0]),h=step*scale+.25;for(let i=1;i+1<row.length;i+=2){const a=x(row[i]),b=x(row[i+1]);if(b<0||a>width)continue;c.fillRect(a,y,b-a+.25,h);}}
 c.strokeStyle='#4ba9df';c.lineWidth=1.5;c.lineJoin='round';c.lineCap='round';c.beginPath();
 for(const line of data.lines)line.forEach((p,i)=>i?c.lineTo(x(p[0]),z(p[1])):c.moveTo(x(p[0]),z(p[1])));c.stroke();c.restore();
}
