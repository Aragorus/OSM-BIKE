import {drawGradientRoad} from './route-grade-colors.js?v=0.1.0-alpha.3-outland';
import {roadDrawPoint} from './road-draw-point.js?v=0.1.0-alpha.3-outland';
import {SharedRoads} from './shared-roads.js?v=0.1.0-alpha.3-outland';
import {configureAssetSources} from './assets.js?v=0.1.0-alpha.3-outland';
import {baseRoadKey} from './road-removals.js?v=0.1.0-alpha.3-outland';
import {readRoadDocument,roadDocument} from './road-edits.js?v=0.1.0-alpha.3-outland';
import {PlannerArtwork} from './planner-artwork.js?v=ride-balance1';
import {drawZoneNames,otherMapPlaces} from './map-labels.js?v=0.1.0-alpha.3-outland';
import {drawManagedRoad,editRoadSpan,inspectRoad,mergeManagedRoads,projectRoad,resampleRoad,simplifyRoad,smoothManagedRoad,splitManagedRoad} from './road-workbench.js?v=0.1.0-alpha.3-outland';

import {populateContinents} from './continents.js?v=0.1.0-alpha.3-outland';
import {loadContinentPack} from './continent-pack.js?v=ride-balance1';
const $=id=>document.getElementById(id);
const canvas=$('map'),c=canvas.getContext('2d'),shared=new SharedRoads();
populateContinents($('continent'));
const artwork=new PlannerArtwork({onChange:draw});
let mapId=0,labels,assetPack,towns=[],signposts=[],records=[],snapshot,view,selected,draft,mode,sequenceStart,marks=[],undo=[],redo=[],busy=false,epoch=0,drag=null;
const say=message=>{$('status').textContent=message;};
const editState=()=>({draft,mode,sequenceStart,marks});
function checkpoint(){undo.push(editState());redo=[];}
const metres=n=>n>=1000?(n/1000).toFixed(2)+' km':Math.round(n)+' m';
const bounds=points=>points.reduce((b,[x,,z])=>[Math.min(b[0],x),Math.min(b[1],z),Math.max(b[2],x),Math.max(b[3],z)],[Infinity,Infinity,-Infinity,-Infinity]);
const record=(key,kind,points,id=key)=>({key,kind,points,id,bounds:bounds(points)});
const json=async name=>{
  const response=await fetch(new URL('./data/'+name,import.meta.url),{cache:'no-store'});
  if(!response.ok)throw Error('Could not load '+name);
  return response.json();
};
void Promise.all([json('classic-manifest.json'),json('minimap-manifest.json')])
  .then(manifests=>{for(const manifest of manifests)configureAssetSources(manifest);})
  .catch(error=>console.warn('Detailed map artwork',error));

async function load({keepView=false,keepSelection=false}={}){
  const generation=++epoch,id=Number($('continent').value);
  busy=true;update();say('Loading the shared road network…');
  try{
    const pack=await loadContinentPack(id);
    const [current,mapLabels,signs]=await Promise.all([
      shared.network(id),labels??json('map-labels.json').catch(()=>undefined),json('signposts-'+id+'.json').catch(()=>undefined)
    ]);
    const {graph:base,defaults}=current;
    if(generation!==epoch)return;
    const removed=new Set(current.removed.filter(r=>r.mapId===id).map(r=>r.key));
    const incorporated=base.source?.mainRoads?.incorporatedDefaultRepairs;
    records=[
      ...base.edges.map(edge=>record(baseRoadKey(edge[2]),'Base road',edge[2])),
      ...readRoadDocument(defaults).roads.filter(r=>r.mapId===id&&(!base.source?.mainRoads||incorporated&&!incorporated.includes(r.id)))
        .map(r=>record('manual:'+r.id,'Default connection',r.points,r.id)),
      ...current.roads.filter(r=>r.mapId===id).map(r=>record('manual:'+r.id,'Shared road',r.points,r.id))
    ].filter(r=>!removed.has(r.key));
    selected=keepSelection&&id===mapId?records.find(r=>r.key===selected?.key):null;
    mapId=id;assetPack=pack;snapshot=current;$('start-anywhere').checked=!records.length;labels=mapLabels;draft=null;mode=null;sequenceStart=null;marks=[];undo=[];redo=[];
    const settlements=(base.settlements??[]).filter(s=>!s.unavailable&&!s.custom&&s.point?.length===3);
    towns=[
      ...settlements.map(s=>({name:s.name,point:s.mapPoint??s.point})),
      ...otherMapPlaces(assetPack?.labels??labels?.regions.find(r=>r.mapId===id),settlements).map(p=>({name:p.name,point:[p.x,0,p.z]}))
    ];
    signposts=signs?.markers??base.signposts??[];
    void artwork.setMap(id);
    if(!keepView||!view)fit();
    say(records.length.toLocaleString()+' road sections loaded from the server.');
    return true;
  }catch(error){if(generation===epoch){$('continent').value=String(mapId);say(error.message);}}
  finally{if(generation===epoch){busy=false;update();draw();}}
}

function fit(){
  if(!records.length&&!assetPack)return;
  const extent=selected?.bounds??(assetPack?[assetPack.bounds.minX,assetPack.bounds.minZ,assetPack.bounds.maxX,assetPack.bounds.maxZ]:bounds(records.flatMap(r=>[[r.bounds[0],0,r.bounds[1]],[r.bounds[2],0,r.bounds[3]]])));
  const [a,b,x,z]=extent,box=canvas.getBoundingClientRect();
  view={cx:(a+x)/2,cz:(b+z)/2,scale:Math.min((box.width-60)/Math.max(x-a,40),(box.height-60)/Math.max(z-b,40))};
  draw();
}

function draw(){
  if(!view||!c)return;
  const {width:w,height:h}=canvas.getBoundingClientRect(),dpr=Math.min(devicePixelRatio||1,2);
  if(!w||!h)return;
  canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);c.setTransform(dpr,0,0,dpr,0,0);
  const {cx,cz,scale}=view,xy=([x,,z])=>[w/2+(cx-x)*scale,h/2+(cz-z)*scale];
  c.fillStyle='#192e35';c.fillRect(0,0,w,h);artwork.draw(c,view,w,h);
  c.fillStyle='#10231d55';c.fillRect(0,0,w,h);
  drawZoneNames(c,assetPack?.labels??labels?.regions.find(r=>r.mapId===mapId),xy,w,h,scale);
  const line=(points,color,width,dash=[])=>{
    c.beginPath();c.setLineDash(dash);c.lineJoin='round';c.lineCap='round';
    points.forEach((p,i)=>{const [x,y]=xy(p);c[i?'lineTo':'moveTo'](x,y);});
    c.strokeStyle=color;c.lineWidth=width;c.stroke();c.setLineDash([]);
  };
  for(const r of records){
    const [x0,z0,x1,z1]=r.bounds;
    if(x1<cx-w/2/scale||x0>cx+w/2/scale||z1<cz-h/2/scale||z0>cz+h/2/scale)continue;
    line(r.points,'#9cdba9',1.65);
  }
  if(selected)line(selected.points,draft?'#a7d6e5':'#e2f5fb',3,draft?[5,4]:[]);
  if(draft?.kind==='merge')line(draft.sources[1].points,'#a7d6e5',3,[5,4]);
  if(draft?.parts){
    drawGradientRoad(c,draft.parts[0],xy,4);drawGradientRoad(c,draft.parts[1],xy,4,[6,3]);
  }else if(draft)drawGradientRoad(c,draft.points,xy,3.5);
  const points=draft?.points??selected?.points;
  if(points)for(const issue of inspectRoad(points,{maxSpacing:!draft&&selected?.kind==='Base road'?20:3}).issues)line(points.slice(issue.index-1,issue.index+1),'#fc8b73',2.5);
  drawLandmarks(xy,w,h,scale);
  const handles=draft?.controls?.map(point=>({point}))??(mode==='sequential'&&sequenceStart?[{point:sequenceStart}]:marks);
  for(const [i,mark] of handles.entries()){
    const [x,y]=xy(mark.point);c.fillStyle='#1f2a22';c.strokeStyle='#ffd082';c.lineWidth=2;
    c.beginPath();c.arc(x,y,9,0,Math.PI*2);c.fill();c.stroke();
    c.font='bold 11px system-ui';c.textAlign='center';c.textBaseline='middle';c.fillStyle='#ffe2a9';c.fillText(String(i+1),x,y);
  }
}

function drawLandmarks(xy,w,h,scale){
  c.save();
  if($('show-signs').checked){
    for(const sign of signposts){
      const [x,y]=xy([sign.x,0,sign.z]);
      if(x<0||x>w||y<0||y>h)continue;
      c.fillStyle='#ffcb7d';
      if(scale<.09){c.fillRect(x-1,y-1,2,2);continue;}
      c.strokeStyle='#263229';c.lineWidth=2;
      c.beginPath();c.moveTo(x,y+5);c.lineTo(x,y-5);c.stroke();
      c.beginPath();c.moveTo(x-5,y-5);c.lineTo(x+2,y-5);c.lineTo(x+6,y-2);c.lineTo(x+2,y+1);c.lineTo(x-5,y+1);c.closePath();c.stroke();c.fill();
    }
  }
  if($('show-towns').checked){
    const labels=[];
    c.font='600 12px system-ui';c.textAlign='left';c.textBaseline='middle';
    for(const town of towns){
      const [x,y]=xy(town.point);
      if(x<0||x>w||y<0||y>h)continue;
      c.beginPath();c.arc(x,y,3,0,Math.PI*2);c.fillStyle='#edf6d2';c.fill();
      const width=c.measureText(town.name).width,left=x+7;
      if(left+width>w||labels.some(box=>Math.abs(box.y-y)<14&&left<box.right+5&&left+width+5>box.left))continue;
      labels.push({left,right:left+width,y});
      c.lineWidth=3;c.strokeStyle='#13201c';c.strokeText(town.name,left,y);c.fillText(town.name,left,y);
    }
  }
  c.restore();
}

function update(){
  const editable=!!selected,preview=draft?.points,points=preview??selected?.points;
  $('selection').textContent=selected?'Selected road':'Inspect a road';
  if(points){
    const {distance,gain,maxGrade,issues}=inspectRoad(points,{maxSpacing:!draft&&selected?.kind==='Base road'?20:3});
    const summary=metres(distance)+' · '+points.length.toLocaleString()+' samples · '+Math.round(gain)+' m ascent';
    $('details').textContent=(preview?'Preview · ':'')+summary;
    const warnings=issues.length?issues.length+' highlighted intervals · '+Math.round(maxGrade*100)+'% maximum terrain grade.':'No sample gaps or grades above 25% detected.';
    const endpointsMoved=draft?.kind==='edit'&&[0,-1].some(i=>preview.at(i).some((value,k)=>Math.abs(value-selected.points.at(i)[k])>.01));
    const before=draft?.kind==='edit'?' Original: '+metres(inspectRoad(selected.points).distance)+', '+selected.points.length.toLocaleString()+' samples.':'';
    $('diagnostics').textContent=warnings+before+(endpointsMoved?' Trimmed endpoints may disconnect adjoining roads.':'');
  }else{
    $('details').textContent=!records.length?'No roads yet. Enable Start anywhere, choose a drawing tool, then click the map.':'Select a road on the map to inspect its geometry.';
    $('diagnostics').textContent='';
  }
  for(const id of ['trim','repair','smooth','simplify'])$(id).disabled=busy||!editable||!!draft&&draft.kind!=='edit'||mode==='draw';
  $('draw-road').disabled=$('draw-sequential').disabled=busy||!snapshot||!!draft||mode==='draw'||mode==='sequential';
  $('start-anywhere').disabled=busy||!!mode||!!draft;
  $('build-road').hidden=mode!=='sequential';
  $('build-road').disabled=busy||!draft;
  $('split').disabled=busy||!editable||!!draft||mode==='draw';
  $('merge').disabled=busy||!selected||!!draft;
  $('connect').disabled=busy||!selected||!!draft;
  $('undo').disabled=busy||!undo.length;$('redo').disabled=busy||!redo.length;
  $('discard').disabled=busy||!draft&&!mode;
  $('publish').disabled=busy||!draft||!shared.token||mode==='sequential';
  $('remove').disabled=busy||!shared.token||!selected||!!draft;
  $('backup').disabled=busy||!snapshot;
  $('refresh').disabled=busy;
  $('continent').disabled=$('admin').disabled=busy;
  $('admin').textContent=shared.token?'Disable admin':'Enable admin';
  $('publish').textContent=draft?.kind==='merge'?'Publish merge':draft?.kind==='split'?'Publish split':draft?.kind==='connector'||draft?.kind==='draw'?'Publish road':'Publish changes';
}

function setDraft(points,kind='edit',extra={}){
  if(points.length<2)throw Error('Keep at least two road points.');
  checkpoint();draft={points,kind,id:draft?.id??'road-'+crypto.randomUUID(),...extra};
  mode=drawingMode(draft);marks=[];
  say(draft.sequential
    ?mode==='sequential'?'Add the next point, snap to a road, or choose Build road.':'Road built. Adjust the handles or publish the preview.'
    :kind==='merge'?'Review the combined road. Publishing replaces both selected roads.':
    kind==='draw'?'Click to add control points, or drag a numbered handle to reshape the curve.':
    kind==='split'?'The yellow and pink lines are separate pieces. Publish the split, then select and remove the extra piece.':
    shared.token?'Preview ready. Review the highlighted changes, then publish.':'Preview ready. Enable admin to publish.');
  update();draw();
}

function drawingMode(preview){
  if(preview?.sequential)return preview.awaitingMore?'sequential':null;
  return preview?.kind==='draw'?'draw':null;
}

function nearest(x,z,maxDistance=15/view.scale){
  let best=null,limit=maxDistance;
  for(const road of records){
    const [x0,z0,x1,z1]=road.bounds;
    if(x<x0-limit||x>x1+limit||z<z0-limit||z>z1+limit)continue;
    const hit=projectRoad(road.points,x,z);
    if(hit&&hit.gap<limit){best={...hit,road};limit=hit.gap;}
  }
  return best;
}

function worldPoint(clientX,clientY){
  const r=canvas.getBoundingClientRect();
  return [view.cx-(clientX-r.left-r.width/2)/view.scale,view.cz-(clientY-r.top-r.height/2)/view.scale];
}

async function drawingPoint(x,z,hit,first=false,fallbackHeight=0){
  busy=true;update();
  try{
    if(!hit&&assetPack)say('Reading terrain height...');
    return await roadDrawPoint(x,z,{hit,requireAnchor:first&&!$('start-anywhere').checked,pack:assetPack,fallbackHeight});
  }finally{busy=false;update();}
}

async function pick(clientX,clientY){
  if(!view||busy)return;
  const [x,z]=worldPoint(clientX,clientY);
  if(assetPack&&!assetPack.tileAt(x,z)){say('Choose a point on supplied mainland terrain.');return;}
  if(mode==='merge'){
    const second=nearest(x,z)?.road;
    if(!second||second.key===selected.key){say('Click a different road near the join.');return;}
    try{setDraft(mergeManagedRoads(selected.points,second.points),'merge',{sources:[selected,second]});}
    catch(error){say(error.message);}
    return;
  }
  if(mode==='sequential'){
    try{
      const hit=nearest(x,z,Math.min(15/view.scale,13));
      const controls=draft?.controls??(sequenceStart?[sequenceStart]:[]),previous=controls.at(-1);
      const point=await drawingPoint(x,z,hit,!sequenceStart,previous?.[1]??0);
      if(!sequenceStart){checkpoint();sequenceStart=point;say('Click to add the next point. Choose Build road when finished.');update();draw();return;}
      if(Math.hypot(point[0]-previous[0],point[2]-previous[2])<.25)throw Error('Place the next point farther from the previous one.');
      const next=[...controls,point];setDraft(drawManagedRoad(next),'draw',{controls:next,sequential:true,awaitingMore:!hit});
    }catch(error){say(error.message);}
    return;
  }
  if(mode==='draw'){
    try{
      if(!draft){
        const hit=nearest(x,z);
        if(!marks.length){
          const point=await drawingPoint(x,z,hit,true);
          checkpoint();marks=[{point}];say('Click to place the stop point. It snaps if you click near a road.');update();draw();return;
        }
        const stop=await drawingPoint(x,z,hit,false,marks[0].point[1]);
        if(Math.hypot(stop[0]-marks[0].point[0],stop[2]-marks[0].point[2])<.25)throw Error('Choose a different stop point.');
        const controls=[marks[0].point,stop];
        setDraft(drawManagedRoad(controls),'draw',{controls});
      }else{
        const controls=[...draft.controls],span=projectRoad(controls,x,z);
        controls.splice(span.index,0,await drawingPoint(x,z,null,false,span.point[1]));
        setDraft(drawManagedRoad(controls),'draw',{controls});
      }
    }catch(error){say(error.message);}
    return;
  }
  if(mode){
    const points=draft?.points??selected.points;
    const hit=mode==='connect'?nearest(x,z):projectRoad(points,x,z);
    if(!hit||hit.gap*view.scale>15){say('Click closer to the road.');return;}
    try{
      if(mode==='split'){
        const parts=splitManagedRoad(points,hit);
        setDraft(points,'split',{parts});
        return;
      }
      if(!marks.length){checkpoint();marks=[hit];say('Select the second point.');update();draw();return;}
      const pair=[marks[0],hit];
      setDraft(mode==='connect'?resampleRoad(pair.map(mark=>mark.point)):editRoadSpan(points,pair,mode),mode==='connect'?'connector':'edit');
    }catch(error){say(error.message);}
    return;
  }
  if(draft){say('Publish or discard the current preview to select another road.');return;}
  selected=nearest(x,z)?.road;undo=[];redo=[];
  if(selected)say('Choose a tool to preview an edit.');
  update();draw();
}

function zoom(factor,x,y){
  if(!view)return;
  const r=canvas.getBoundingClientRect(),old=view.scale;
  view.scale=Math.max(.005,Math.min(18,old*factor));
  if(Number.isFinite(x)){view.cx+=(x-r.left-r.width/2)*(1/view.scale-1/old);view.cz+=(y-r.top-r.height/2)*(1/view.scale-1/old);}
  draw();
}

async function publish(){
  if(!draft||!shared.token||busy||mode==='sequential')return;
  busy=true;update();
  try{
    const {kind,points,id,parts,sources}=draft;
    const base=selected&&selected.kind!=='Shared road';
    if(kind==='split'){
      const roads=readRoadDocument(roadDocument(parts.map((part,i)=>({id:i?id:base?id+'-first':selected.id,mapId,points:part})))).roads;
      if(base)await shared.replaceBase(selected.key,roads);
      else await shared.split(roads,selected.points);
    }else{
      const road=readRoadDocument(roadDocument([{id:kind==='edit'&&!base?selected.id:id,mapId,points}])).roads[0];
      if(kind==='merge')await shared.merge(road,sources.map(({key,points})=>({key,points})));
      else if(kind==='edit'&&base)await shared.replaceBase(selected.key,[road]);
      else if(kind==='edit')await shared.replace(road,selected.points);
      else await shared.publish(road,{allowUnanchored:$('start-anywhere').checked});
    }
    if(await load({keepView:true,keepSelection:true}))say('Published to the shared road network.');
  }catch(error){say(error.message);}
  finally{busy=false;update();draw();}
}

async function remove(){
  if(!selected||!shared.token||busy||draft||!confirm('Remove this road from the shared map for everyone?'))return;
  busy=true;update();
  try{await shared.remove(mapId,selected.key);await load({keepView:true});}
  catch(error){say(error.message);}
  finally{busy=false;update();draw();}
}

function navigate(){
  if(draft&&!confirm('Discard this unpublished preview?')){
    $('continent').value=String(mapId);return;
  }
  void load({keepView:Number($('continent').value)===mapId,keepSelection:true});
}

for(const id of ['trim','repair','connect'])$(id).onclick=()=>{mode=id;marks=[];say(id==='connect'?'Select two road anchors to connect.':'Select the two ends of the road span.');draw();update();};
$('draw-road').onclick=()=>{selected=null;mode='draw';marks=[];undo=[];redo=[];say($('start-anywhere').checked?'Click anywhere on the terrain for the start point.':'Click an existing road for the start point.');update();draw();};
$('draw-sequential').onclick=()=>{selected=null;mode='sequential';sequenceStart=null;marks=[];undo=[];redo=[];say($('start-anywhere').checked?'Click anywhere on the terrain for the start point.':'Click an existing road for the start point.');update();draw();};
$('build-road').onclick=()=>{
  if(mode==='sequential'&&draft)setDraft(draft.points,'draw',{controls:draft.controls,sequential:true,awaitingMore:false});
};
$('split').onclick=()=>{mode='split';marks=[];say('Click the road where you want to cut it.');update();draw();};
$('merge').onclick=()=>{mode='merge';marks=[];say('Select the second road near the join.');update();draw();};
for(const [id,operation] of [['smooth',smoothManagedRoad],['simplify',simplifyRoad]])$(id).onclick=()=>{
  try{setDraft(operation(draft?.points??selected.points,Number($('tolerance').value)));}
  catch(error){say(error.message);}
};
for(const [id,from,to] of [['undo',()=>undo,()=>redo],['redo',()=>redo,()=>undo]])$(id).onclick=()=>{
  if(busy||!from().length)return;
  to().push(editState());({draft,mode,sequenceStart,marks}=from().pop());
  say(id==='undo'?'Undid the last edit.':'Restored the edit.');update();draw();
};
$('discard').onclick=()=>{draft=null;mode=null;sequenceStart=null;marks=[];undo=[];redo=[];say('Preview discarded.');update();draw();};
$('admin').onclick=()=>shared.command(shared.token?'admin off':'admin on',message=>{say(message);update();});
$('backup').onclick=()=>{
  const url=URL.createObjectURL(new Blob([JSON.stringify(roadDocument(snapshot.roads))+'\n'],{type:'application/json'}));
  const link=document.createElement('a');link.href=url;link.download='road-patches.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
};
$('publish').onclick=()=>void publish();$('remove').onclick=()=>void remove();
$('continent').onchange=navigate;$('refresh').onclick=navigate;$('fit').onclick=fit;
$('zoom-in').onclick=()=>zoom(1.5);$('zoom-out').onclick=()=>zoom(1/1.5);
canvas.addEventListener('wheel',e=>{e.preventDefault();zoom(e.deltaY<0?1.25:.8,e.clientX,e.clientY);},{passive:false});
canvas.addEventListener('pointerdown',e=>{
  if(e.button!==0||!view||busy)return;
  canvas.setPointerCapture(e.pointerId);
  const [x,z]=worldPoint(e.clientX,e.clientY);
  const handle=draft?.controls?.findIndex(p=>Math.hypot(p[0]-x,p[2]-z)*view.scale<13)??-1;
  drag={x:e.clientX,y:e.clientY,moved:false,handle,original:editState()};
});
canvas.addEventListener('pointermove',e=>{
  if(!drag||!view||busy)return;
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
  if(!drag.moved&&Math.hypot(dx,dy)<4)return;
  if(drag.handle>=0){
    const [x,z]=worldPoint(e.clientX,e.clientY),controls=[...draft.controls],i=drag.handle;
    const point=i===0?(nearest(x,z)?.point??($('start-anywhere').checked?[x,controls[i][1],z]:null)):i===controls.length-1?(nearest(x,z)?.point??[x,controls[i][1],z]):[x,controls[i][1],z];
    if(point){controls[i]=point;draft={...draft,controls,points:drawManagedRoad(controls)};}
  }else{view.cx+=dx/view.scale;view.cz+=dy/view.scale;}
  Object.assign(drag,{x:e.clientX,y:e.clientY,moved:true});draw();if(drag.handle>=0)update();
});
canvas.addEventListener('pointerup',e=>{
  if(drag&&!drag.moved&&drag.handle<0)pick(e.clientX,e.clientY);
  else if(drag?.handle>=0&&draft!==drag.original.draft){undo.push(drag.original);redo=[];update();}
  drag=null;
});
canvas.addEventListener('pointercancel',()=>{if(drag?.handle>=0)draft=drag.original.draft;drag=null;update();draw();});
$('show-towns').onchange=$('show-signs').onchange=draw;
window.addEventListener('keydown',e=>{
  if(!(e.ctrlKey||e.metaKey)||e.altKey||e.target.closest?.('input, textarea, select, dialog, [contenteditable=true]'))return;
  const action=e.code==='KeyZ'?(e.shiftKey?'redo':'undo'):e.code==='KeyY'?'redo':null;
  if(!action||$(action).disabled)return;
  e.preventDefault();$(action).click();
});
canvas.addEventListener('keydown',e=>{
  const r=canvas.getBoundingClientRect();
  if(e.code==='Home')fit();
  else if(e.code==='Enter')pick(r.left+r.width/2,r.top+r.height/2);
  else if(e.code==='Equal'||e.code==='NumpadAdd')zoom(1.5);
  else if(e.code==='Minus'||e.code==='NumpadSubtract')zoom(1/1.5);
  else if(view&&['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code)){
    const dx={ArrowLeft:1,ArrowRight:-1}[e.code]??0,dy={ArrowUp:1,ArrowDown:-1}[e.code]??0;
    view.cx+=dx*60/view.scale;view.cz+=dy*60/view.scale;draw();
  }else return;
  e.preventDefault();
});
window.addEventListener('resize',draw);
window.addEventListener('pagehide',event=>{if(!event.persisted)artwork.dispose();});
void load();
