import * as THREE from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {worldUnits} from './units.js?v=0.1.0-alpha.3-outland';
import {insideLocation} from './start-locations.js?v=0.1.0-alpha.3-outland';
import {courseBalePlacement,createDirectionSign,disposeDirectionSign} from './race-props.js?v=0.1.0-alpha.3-outland';
import {placementMatrix} from './world-objects.js?v=regional-landscape1';
const $=id=>document.getElementById(id),degrees=value=>((value*180/Math.PI)%360+360)%360;
export class CourseEditor{
  constructor({scene,camera,canvas,origin,course,objects,getTerrain,onUiFocus,notify}){
    Object.assign(this,{scene,camera,canvas,origin,course,objects,getTerrain,onUiFocus,notify});this.enabled=false;this.mode='select';this.selection=null;this.heading=0;this.scale=1.5;this.pointer=new THREE.Vector2();this.ray=new THREE.Raycaster();this.ray.far=worldUnits(250);this.normal=new THREE.Vector3();this.normalMatrix=new THREE.Matrix3();this.box=new THREE.Box3();this.highlight=new THREE.Box3Helper(this.box,0xffdc72);this.highlight.material.depthTest=false;this.highlight.renderOrder=8;this.highlight.visible=false;scene.add(this.highlight);this.listeners=[];
    const listen=(target,event,fn)=>{target.addEventListener(event,fn);this.listeners.push(()=>target.removeEventListener(event,fn));};
    listen(canvas,'pointermove',e=>{if(this.enabled)this.point(e);});
    listen(canvas,'pointerdown',e=>{if(!this.enabled||e.button!==0)return;e.preventDefault();this.point(e);this.press={x:e.clientX,y:e.clientY,id:e.pointerId};canvas.setPointerCapture(e.pointerId);});
    listen(canvas,'pointerup',e=>{if(!this.enabled||e.button!==0||this.press?.id!==e.pointerId)return;const clicked=Math.hypot(e.clientX-this.press.x,e.clientY-this.press.y)<6;this.press=null;this.point(e);if(clicked)this.click();});
    listen(canvas,'pointercancel',()=>{this.press=null;});
    listen(canvas,'pointerleave',()=>{this.pointerInside=false;});
    listen($('course-editor'),'focusin',()=>this.onUiFocus());
    const button=(id,fn)=>{$(id).onclick=()=>{this.onUiFocus();try{fn();}catch(e){this.message(e.message);}};};
    button('editor-select',()=>this.setMode('select'));button('editor-place',()=>{this.selection=null;this.setMode('place');});button('editor-move',()=>{if(this.selected)this.setMode('move');});
    button('editor-delete',()=>{this.doc.remove(this.selection);this.selection=null;this.setMode('select');});
    button('editor-undo',()=>{this.doc.undo();this.selection=null;this.setMode('select');});button('editor-redo',()=>{this.doc.redo();this.selection=null;this.setMode('select');});
    button('editor-rotate-left',()=>this.rotate(-15));button('editor-rotate-right',()=>this.rotate(15));button('editor-align',()=>this.setTransform({heading:this.camera.rotation.y}));
    button('editor-original',()=>{this.doc.restore();this.selection=null;this.setMode('select');this.message('Original props restored. Undo is available.');});
    button('editor-export',()=>this.export());button('editor-import',()=>$('editor-file').click());
    $('editor-file').onchange=async()=>{const file=$('editor-file').files[0];if(!file)return;try{if(file.size>2*1024*1024)throw Error('Choose a course JSON smaller than 2 MiB.');this.doc.import(JSON.parse(await file.text()));this.selection=null;this.setMode('select');this.message('Course imported and saved on this device.');}catch(e){this.message(e.message);}finally{$('editor-file').value='';}};
    $('editor-prop').onchange=()=>{this.selection=null;this.heading=this.camera.rotation.y;this.scale=$('editor-prop').value.startsWith('bale')?1.5:1;this.setMode('place');};
    $('editor-angle').onchange=()=>{const angle=Number($('editor-angle').value);if(Number.isFinite(angle))this.setTransform({heading:angle*Math.PI/180});};
    $('editor-scale').onchange=()=>{const scale=Number($('editor-scale').value);if(Number.isFinite(scale)&&scale>=.25&&scale<=4)this.setTransform({scale});else this.render();};
    course.onChange=()=>{if(this.selection&&!this.doc?.find(this.selection))this.selection=null;this.render();this.updateHighlight();};this.render();
  }
  get doc(){return this.course.document;}
  get selected(){return this.doc?.find(this.selection);}
  message(text){$('editor-status').textContent=text;}
  setEnabled(enabled){this.enabled=enabled;$('course-editor').hidden=!enabled;this.press=null;this.pointerInside=false;this.heading=this.camera.rotation.y;this.setMode('select');if(!enabled){this.highlight.visible=false;this.ghost&&(this.ghost.visible=false);}}
  setMode(mode){this.mode=mode;if(mode==='select'&&this.selected){this.heading=this.selected.heading;this.scale=this.selected.scale??1;}this.buildGhost();this.render();}
  point(e){const rect=this.canvas.getBoundingClientRect();this.pointer.set((e.clientX-rect.left)/rect.width*2-1,-(e.clientY-rect.top)/rect.height*2+1);this.pointerInside=true;}
  cast(){this.scene.updateMatrixWorld();this.camera.updateMatrixWorld();this.ray.setFromCamera(this.pointer,this.camera);this.ray.far=worldUnits(250);}
  ground(){
    this.cast();const surfaces=[...(this.objects.surfaceMeshes||[]),...this.getTerrain()].filter(mesh=>mesh.visible&&(!mesh.userData.bounds||this.ray.ray.intersectsBox(mesh.userData.bounds)));
    for(const hit of this.ray.intersectObjects(surfaces,false)){this.normal.copy(hit.face.normal).applyNormalMatrix(this.normalMatrix.getNormalMatrix(hit.object.matrixWorld));const p=hit.point;if(this.normal.y>=.35&&insideLocation(this.course.location,p.x+this.origin.x,p.z+this.origin.z))return{x:p.x+this.origin.x,y:p.y,z:p.z+this.origin.z};}return null;
  }
  landing(point){
    this.ray.set(new THREE.Vector3(point.x,point.y+worldUnits(.8),point.z),new THREE.Vector3(0,-1,0));this.ray.far=worldUnits(1000);
    const surfaces=[...(this.objects.surfaceMeshes||[]),...this.getTerrain()].filter(mesh=>mesh.visible&&(!mesh.userData.bounds||this.ray.ray.intersectsBox(mesh.userData.bounds)));
    for(const hit of this.ray.intersectObjects(surfaces,false)){this.normal.copy(hit.face.normal).applyNormalMatrix(this.normalMatrix.getNormalMatrix(hit.object.matrixWorld));if(this.normal.y>=.35)return hit.point;}return null;
  }
  pick(){
    this.cast();const targets=[],lookup=new Map();for(const r of this.objects.models.values())if(r.info.course&&r.loaded)for(const mesh of r.meshes){targets.push(mesh);lookup.set(mesh,r);}
    targets.push(...this.course.signs);
    const surfaces=[...(this.objects.surfaceMeshes||[]),...this.getTerrain()].filter(mesh=>mesh.visible&&(!mesh.userData.bounds||this.ray.ray.intersectsBox(mesh.userData.bounds))),obstruction=this.ray.intersectObjects(surfaces,false)[0]?.distance??Infinity;
    for(const hit of this.ray.intersectObjects(targets,true)){
      if(hit.distance>obstruction+.05)return null;
      const record=lookup.get(hit.object);if(record){const p=record.placements[hit.instanceId];if(p&&this.doc.course.bales.some(b=>b.id===p.id))return{kind:'bale',id:p.id};}
      for(let node=hit.object;node;node=node.parent)if(node.userData.courseSignId)return{kind:'sign',id:node.userData.courseSignId};
    }return null;
  }
  template(){const value=$('editor-prop').value,selection=this.selected;if(this.mode==='move'&&selection)return{...selection};return value.startsWith('bale')?{file:Number(value.slice(5)),heading:this.heading,scale:this.scale}:{direction:value,heading:this.heading,scale:this.scale};}
  click(){
    if(!this.doc)return;try{
      if(this.mode==='select'){this.selection=this.pick();if(this.selected){this.heading=this.selected.heading;this.scale=this.selected.scale??1;$('editor-prop').value=this.selection.kind==='bale'?'bale-'+this.selected.file:this.selected.direction;}this.render();this.updateHighlight();return;}
      const position=this.ground();if(!position){this.message('Aim at loaded ground within 250 m.');return;}
      if(this.mode==='move'){this.doc.edit(this.selection,position);this.setMode('select');}
      else{const prop=this.template(),kind=prop.file?'bale':'sign';this.selection=this.doc.add(kind,{...prop,...position});this.render();this.updateHighlight();}
    }catch(error){this.message(error.message);}
  }
  setTransform(patch){if(this.mode!=='place'&&this.selected)this.doc.edit(this.selection,patch);if(patch.heading!==undefined)this.heading=patch.heading;if(patch.scale!==undefined)this.scale=patch.scale;this.buildGhost();this.render();this.updateHighlight();}
  rotate(degrees){this.setTransform({heading:this.heading+degrees*Math.PI/180});}
  buildGhost(){
    if(this.ghost)disposeDirectionSign(this.ghost);this.ghost=null;if(!this.doc||this.mode==='select')return;const p=this.template();
    if(p.file){const b=this.objects.manifest.models[p.file].bounds,w=(b[3]-b[0])*p.scale,h=(b[5]-b[2])*p.scale,d=(b[4]-b[1])*p.scale;this.ghost=new THREE.Group();const geometry=new THREE.BoxGeometry(w,h,d);geometry.translate(0,h/2,0);this.ghost.add(new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({color:0x9ee38d,wireframe:true,transparent:true,opacity:.8,depthTest:false})));}
    else{this.ghost=createDirectionSign({...p,x:0,y:0,z:0});this.ghost.traverse(n=>{if(n.isMesh){n.material.transparent=true;n.material.opacity=.5;n.material.depthWrite=false;}});}
    this.ghost.rotation.y=p.heading;this.ghost.visible=false;this.scene.add(this.ghost);
  }
  update(now){
    if(!this.enabled)return;if(now-(this.lastUpdate||0)<80)return;this.lastUpdate=now;
    if(this.ghost){const p=this.pointerInside?this.ground():null;this.ghost.visible=!!p;if(p)this.ghost.position.set(p.x-this.origin.x,p.y,p.z-this.origin.z);}
    this.updateHighlight();
  }
  updateHighlight(){
    this.highlight.visible=!!(this.enabled&&this.selected);if(!this.highlight.visible)return;const prop=this.selected;
    if(this.selection.kind==='bale'){const d=this.objects.manifest.models[prop.file],b=d.bounds;this.box.set(new THREE.Vector3(b[0],b[2],-b[4]),new THREE.Vector3(b[3],b[5],-b[1])).applyMatrix4(placementMatrix(courseBalePlacement(prop,d),this.origin));}
    else{const root=this.course.signs.find(s=>s.userData.courseSignId===prop.id);if(!root){this.highlight.visible=false;return;}root.updateMatrixWorld(true);this.box.setFromObject(root);}
  }
  handleKey(e){
    if(!this.enabled||e.repeat)return false;const command=e.ctrlKey||e.metaKey;
    if(command&&e.code==='KeyZ'){e.shiftKey?this.doc?.redo():this.doc?.undo();this.selection=null;this.setMode('select');}
    else if(command&&e.code==='KeyY'){this.doc?.redo();this.selection=null;this.setMode('select');}
    else if(e.code==='Delete'||e.code==='Backspace'){if(this.selected){this.doc.remove(this.selection);this.selection=null;this.setMode('select');}}
    else if(e.code==='Comma')this.rotate(-15);else if(e.code==='Period')this.rotate(15);
    else if(e.code==='Digit1')this.setMode('select');else if(e.code==='Digit2'){this.selection=null;this.setMode('place');}
    else if(e.code==='Escape'){this.selection=null;this.setMode('select');}else return false;
    e.preventDefault();return true;
  }
  render(){
    const doc=this.doc,selected=this.selected;$('editor-loading').hidden=!!doc;$('editor-controls').disabled=!doc;if(!doc)return;
    $('editor-select').setAttribute('aria-pressed',String(this.mode==='select'));$('editor-place').setAttribute('aria-pressed',String(this.mode==='place'));$('editor-move').setAttribute('aria-pressed',String(this.mode==='move'));
    $('editor-move').disabled=!selected;$('editor-delete').disabled=!selected;$('editor-undo').disabled=!doc.undoStack.length;$('editor-redo').disabled=!doc.redoStack.length;
    $('editor-angle').value=degrees(this.heading).toFixed(0);$('editor-scale').value=this.scale;
    $('editor-selection').textContent=selected?(this.selection.kind==='bale'?'Hay bale':'Arrow')+' selected':this.mode==='place'?'Click the ground to place a prop':'Click a bale or arrow to select it';
    this.message(`${doc.course.bales.length} bales · ${doc.course.signs.length} arrows · ${doc.saved?'Autosaved on this device':'Browser save unavailable — export to keep edits'}`);
  }
  export(){if(!this.doc)return;const url=URL.createObjectURL(new Blob([this.doc.export()],{type:'application/json'})),link=document.createElement('a');link.href=url;link.download=this.course.location.id+'-course.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);this.message('Course exported. Upload to data/stormwind-crit-course.json to share the Stormwind layout.');}
  dispose(){for(const remove of this.listeners)remove();if(this.ghost)disposeDirectionSign(this.ghost);this.highlight.removeFromParent();this.highlight.geometry.dispose();this.highlight.material.dispose();this.course.onChange=null;}
}
