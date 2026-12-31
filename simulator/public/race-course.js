import {fetchAsset} from './assets.js?v=0.1.0-alpha.3-outland';
import {courseBalePlacement,createDirectionSign,disposeDirectionSign} from './race-props.js?v=0.1.0-alpha.3-outland';
import {CourseDocument} from './course-document.js?v=0.1.0-alpha.3-outland';
import {RaceLaps} from './race-laps.js?v=0.1.0-alpha.3-outland';
export class RaceCourse{
  constructor(scene,origin,objects){this.scene=scene;this.origin=origin;this.objects=objects;this.signs=[];this.generation=0;}
  async setLocation(location){
    const generation=++this.generation;this.clear();this.location=location;
    try{
      let original={id:location.id,title:location.label,direction:'clockwise',laps:5,distance:0,path:[],bales:[],signs:[]};
      if(location.id==='stormwind-crit'){const response=await fetchAsset(new URL('./data/stormwind-crit-course.json',import.meta.url).href);if(!response.ok)throw Error('Course HTTP '+response.status);original=await response.json();}
      await this.objects.ready;if(generation!==this.generation)return;
      this.document=new CourseDocument(original,location,{onChange:course=>this.apply(course)});this.apply(this.document.course);
    }catch(error){if(generation===this.generation)console.error('Stormwind course could not load',error);}
  }
  apply(course){
    const placements=course.bales.map(bale=>courseBalePlacement(bale,this.objects.manifest.models[bale.file]));
    for(const sign of this.signs)disposeDirectionSign(sign);this.course=course;this.objects.setCourse(placements);
    this.laps=course.path.length>1&&this.location.finishLine?new RaceLaps(course,this.location.finishLine):null;
    this.signs=course.signs.map(prop=>{const sign=createDirectionSign(prop,this.origin);sign.userData.courseSignId=prop.id;this.scene.add(sign);return sign;});this.onChange?.();
  }
  update(point,now,eligible){if(!this.laps)return;if(eligible)this.laps.update(point,now);else this.laps.reset();const node=document.getElementById('course-status');node.hidden=!eligible;const label=this.laps.label;if(node.textContent!==label)node.textContent=label;}
  reset(){this.laps?.reset();}
  draw(context,x,z,scale){
    if(!this.course)return;context.beginPath();for(const[i,p]of this.course.path.entries())context[i?'lineTo':'moveTo']((x-p[0])*scale,(z-p[2])*scale);
    context.strokeStyle='#13271d';context.lineWidth=5;context.stroke();context.strokeStyle='#ffdc72';context.lineWidth=2.5;context.stroke();
  }
  clear(){for(const sign of this.signs)disposeDirectionSign(sign);this.signs=[];this.course=null;this.document=null;this.laps=null;this.objects.setCourse([]);const node=document.getElementById('course-status');if(node)node.hidden=true;}
  dispose(){this.generation++;this.clear();}
}
