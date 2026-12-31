import {COURSE_BALES} from './race-props.js?v=0.1.0-alpha.3-outland';
import {insideLocation} from './start-locations.js?v=0.1.0-alpha.3-outland';
export const COURSE_DRAFT_KEY='wowbike-course-editor-v1:';
const clone=value=>JSON.parse(JSON.stringify(value));
const routeStamp=course=>{let hash=2166136261;for(const c of JSON.stringify([course.path,course.laps,course.distance]))hash=Math.imul(hash^c.charCodeAt(0),16777619);return(hash>>>0).toString(16);};
const finite=value=>typeof value==='number'&&Number.isFinite(value);
export function validateCourse(value,location){
  if(!value||value.id!==location.id||!Array.isArray(value.bales)||!Array.isArray(value.signs)||value.bales.length+value.signs.length>1000)throw Error('Choose a course file for '+location.label+' (up to 1,000 props).');
  const course=clone({id:value.id,title:value.title,direction:value.direction,source:value.source,distance:value.distance,laps:value.laps,path:value.path,bales:value.bales,signs:value.signs}),ids=new Set();
  const position=p=>[p.x,p.y,p.z,p.heading].every(finite)&&Math.abs(p.x)<20000&&Math.abs(p.z)<20000&&p.y>-2000&&p.y<5000&&insideLocation(location,p.x,p.z);
  for(const b of course.bales){if(!position(b)||!COURSE_BALES.includes(b.file)||!Number.isInteger(b.id)||b.id<1||b.id>=2147483392||ids.has(b.id)||!finite(b.scale)||b.scale<.25||b.scale>4)throw Error('Invalid hay-bale position, size or ID.');ids.add(b.id);}
  course.signs=course.signs.map((s,i)=>({...s,id:s.id??'arrow-'+i,scale:s.scale??1}));ids.clear();
  for(const s of course.signs){if(!position(s)||!['left','right','straight'].includes(s.direction)||typeof s.id!=='string'||s.id.length>80||ids.has(s.id)||!finite(s.scale)||s.scale<.25||s.scale>4)throw Error('Invalid direction sign.');ids.add(s.id);}
  if(!Array.isArray(course.path)||course.path.length>21601||course.path.some(p=>!Array.isArray(p)||p.length!==3||!p.every(finite)||!insideLocation(location,p[0],p[2])))throw Error('Invalid course path.');
  if(!Number.isInteger(course.laps)||course.laps<1||course.laps>100||!finite(course.distance)||course.distance<0)throw Error('Invalid lap count or course distance.');
  return course;
}
export class CourseDocument{
  constructor(original,location,{storage,onChange=()=>{}}={}){
    this.location=location;try{this.storage=storage===undefined?globalThis.localStorage:storage;}catch{this.storage=null;}this.onChange=onChange;this.original=validateCourse(original,location);this.course=clone(this.original);this.undoStack=[];this.redoStack=[];this.saved=true;this.importedRoute=false;
    try{const draft=this.storage?.getItem(COURSE_DRAFT_KEY+location.id);if(draft){const stored=JSON.parse(draft),value=stored.schema===1?stored.course:stored;this.course=validateCourse(value,location);this.importedRoute=stored.schema===1&&stored.importedRoute===true;
      if(!this.importedRoute&&(stored.baseRoute||routeStamp(this.course))!==routeStamp(this.original))for(const key of['path','distance','laps','direction','source'])this.course[key]=clone(this.original[key]??null);
    }}catch{this.saved=false;}
  }
  get count(){return this.course.bales.length+this.course.signs.length;}
  find(selection){return selection?this.course[selection.kind==='bale'?'bales':'signs'].find(p=>p.id===selection.id):null;}
  commit(change,{importedRoute=this.importedRoute}={}){const next=clone(this.course);change(next);const valid=validateCourse(next,this.location);this.undoStack.push({course:this.course,importedRoute:this.importedRoute});if(this.undoStack.length>40)this.undoStack.shift();this.redoStack=[];this.course=valid;this.importedRoute=importedRoute;this.changed();}
  add(kind,prop){if(this.count>=1000)throw Error('This course already has 1,000 props.');const id=kind==='bale'?Math.max(2147400000,...this.course.bales.map(p=>p.id))+1:'arrow-'+(globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+Math.random().toString(36).slice(2));this.commit(c=>c[kind==='bale'?'bales':'signs'].push({...prop,id}));return{kind,id};}
  edit(selection,patch){if(this.find(selection))this.commit(c=>Object.assign(c[selection.kind==='bale'?'bales':'signs'].find(p=>p.id===selection.id),patch));}
  remove(selection){if(this.find(selection))this.commit(c=>{const key=selection.kind==='bale'?'bales':'signs';c[key]=c[key].filter(p=>p.id!==selection.id);});}
  undo(){if(!this.undoStack.length)return;this.redoStack.push({course:this.course,importedRoute:this.importedRoute});Object.assign(this,this.undoStack.pop());this.changed();}
  redo(){if(!this.redoStack.length)return;this.undoStack.push({course:this.course,importedRoute:this.importedRoute});Object.assign(this,this.redoStack.pop());this.changed();}
  restore(){this.commit(c=>Object.assign(c,clone(this.original)),{importedRoute:false});}
  import(value){const valid=validateCourse(value,this.location);this.commit(c=>{for(const k of Object.keys(c))delete c[k];Object.assign(c,valid);},{importedRoute:true});}
  changed(){try{this.storage?.setItem(COURSE_DRAFT_KEY+this.location.id,JSON.stringify({schema:1,baseRoute:routeStamp(this.original),importedRoute:this.importedRoute,course:this.course}));this.saved=!!this.storage;}catch{this.saved=false;}this.onChange(this.course);}
  export(){return JSON.stringify(this.course,null,2)+'\n';}
}
