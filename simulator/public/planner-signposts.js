export const SIGNPOST_COLOR='#c59aff';
export function drawPlannerSignposts(c,data,{cx,cz,scale},width,height){
 if(!data?.markers)return;c.save();c.fillStyle='#39264f';c.strokeStyle=SIGNPOST_COLOR;c.lineWidth=2;
 for(const p of data.markers){const x=width/2+(cx-p.x)*scale,y=height/2+(cz-p.z)*scale;if(x<-6||x>width+6||y<-6||y>height+6)continue;c.beginPath();c.arc(x,y,5,0,Math.PI*2);c.fill();c.stroke();}c.restore();
}
