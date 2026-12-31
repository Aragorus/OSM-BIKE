import {METRES_PER_WORLD_UNIT as M} from './units.js?v=0.1.0-alpha.3-outland';
const segmentDistance=(p,a,b)=>{const dx=b.x-a.x,dz=b.z-a.z,t=Math.max(0,Math.min(1,((p[0]-a.x)*dx+(p[2]-a.z)*dz)/(dx*dx+dz*dz||1)));return Math.hypot(p[0]-a.x-t*dx,p[2]-a.z-t*dz)*M;};
export class RaceLaps{
  constructor(course,finishLine){this.course=course;this.line=finishLine;this.total=course.laps;const lengths=[0];for(let i=1;i<course.path.length;i++)lengths.push(lengths.at(-1)+Math.hypot(course.path[i][0]-course.path[i-1][0],course.path[i][2]-course.path[i-1][2]));this.checkpoints=[.15,.3,.45,.6,.75,.9].map(f=>{const target=f*lengths.at(-1),i=Math.max(1,lengths.findIndex(d=>d>=target)),t=(target-lengths[i-1])/(lengths[i]-lengths[i-1]||1);return course.path[i-1].map((v,k)=>v+(course.path[i][k]-v)*t);});this.reset();}
  reset(){this.previous=null;this.startedAt=null;this.finishedAt=null;this.completed=0;this.checkpoint=0;this.travel=0;}
  update(point,now){
    const a=this.previous;this.previous={...point};if(!a||this.finishedAt!==null)return;
    const moved=Math.hypot(point.x-a.x,point.z-a.z)*M;if(moved>50){this.reset();this.previous={...point};return;}
    const line=this.line,side=p=>-(p.x-line.x)*Math.sin(line.heading)-(p.z-line.z)*Math.cos(line.heading),before=side(a),after=side(point),crossed=before*after<=0&&before!==after;
    let inGate=false;if(crossed){const t=before/(before-after),x=a.x+(point.x-a.x)*t-line.x,z=a.z+(point.z-a.z)*t-line.z;inGate=Math.abs(x*Math.cos(line.heading)-z*Math.sin(line.heading))*M<4&&Math.abs(point.y-line.height)*M<2;}
    if(this.startedAt===null){if(inGate&&after>before)this.startedAt=now;return;}
    this.travel+=moved;
    const target=this.checkpoints[this.checkpoint];if(target&&segmentDistance(target,a,point)<18)this.checkpoint++;
    if(inGate&&after<before&&this.checkpoint===this.checkpoints.length&&this.travel>this.course.distance*.8){
      this.completed++;this.checkpoint=0;this.travel=0;if(this.completed===this.total)this.finishedAt=now;
    }
  }
  get label(){return this.finishedAt!==null?`Finished · ${this.total} / ${this.total} laps`:this.startedAt===null?`${this.total} laps · Cross the banner to start`:`Lap ${this.completed+1} / ${this.total}`;}
}
