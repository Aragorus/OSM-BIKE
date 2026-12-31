import * as T from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {procSpecies,procPlantPages} from './proctree-catalog.js';
import {procTreeLibrary} from './proctree-vegetation.js?v=default2';
import {woodlandLibrary,treeHalf} from './woodland.js?v=regional-landscape1';
import {Cover} from './earth-cover.js?v=ground-parallax-safe1';
import {METRES_PER_WORLD_UNIT as M} from './units.js';
import {faceTree} from './tree-lod.js';
const $=id=>document.getElementById(id);
const reference=await fetch('./assets/proctree/species-reference.json').then(r=>r.json()).catch(()=>[]);
const heights=new Map(reference.map(s=>[s.name,s.height]));
const species=[...procSpecies].sort((a,b)=>a.name.localeCompare(b.name));
const shrub=s=>!s.triangles.length||s.kinds.every(k=>k===2||k===13);
const height=s=>Math.max(.2,Math.min(40,Number(s.height??heights.get(s.name))|| (shrub(s)?2:12)));
const grid={east:200,north:200,cover:new Uint8Array(256*256).fill(Cover.wood),latitude:55.7,longitude:12.5};
let current=species.findIndex(s=>s.name==='English Oak'),mode='oldnew',dirty=true,rebuildNeeded=true,lastUpdate=0;
let distance=22,angle=27,elevation=8,forestHeight=20;
const twoPanels=()=>mode==='compare'||mode==='oldnew';
const isStand=()=>mode==='forest'||mode==='oldnew'&&$('stand').checked;
const renderer=new T.WebGLRenderer({antialias:true,alpha:false});
renderer.setPixelRatio(Math.min(devicePixelRatio,1.8));renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;renderer.outputColorSpace=T.SRGBColorSpace;
renderer.toneMapping=T.NoToneMapping;renderer.domElement.setAttribute('aria-label','Interactive tree comparison scene');
$('stage').prepend(renderer.domElement);
const old=woodlandLibrary();
const library=procTreeLibrary(old,{half:treeHalf.original,onReady:()=>{rebuildNeeded=dirty=true;updateLabels();}});
let shaderError=false;
renderer.debug.onShaderError=(gl,p,v,f)=>{shaderError=true;$('status').textContent='Shader error — see browser console';console.error(gl.getProgramInfoLog(p),gl.getShaderInfoLog(v),gl.getShaderInfoLog(f));};
function turf(){
 const c=document.createElement('canvas');c.width=c.height=128;
 const ctx=c.getContext('2d');const image=ctx.createImageData(128,128);
 let seed=32;
 for(let i=0;i<image.data.length;i+=4){seed=(Math.imul(seed,1664525)+1013904223)>>>0;let v=(seed/4294967296-.5)*24;image.data.set([95+v,119+v,69+v,255],i);}
 ctx.putImageData(image,0,0);const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;map.wrapS=map.wrapT=T.RepeatWrapping;map.repeat.set(28,28);map.magFilter=T.NearestFilter;return map;
}
const turfMap=turf();
function makeScene(){
 const scene=new T.Scene();scene.background=new T.Color(0xb9cbd3);scene.fog=new T.Fog(0xb9cbd3,190/M,1100/M);
 const group=new T.Group();group.scale.setScalar(1/M);scene.add(group);
 const ground=new T.Mesh(new T.PlaneGeometry(800,800),new T.MeshLambertMaterial({map:turfMap,color:0xffffff}));
 ground.rotation.x=-Math.PI/2;ground.position.y=-.12;ground.receiveShadow=true;scene.add(ground);
 scene.add(new T.HemisphereLight(0xebf2ff,0xa0a587,1.4));
 const sun=new T.DirectionalLight(0xfff1d2,2.1);sun.position.set(-38,64,28);sun.castShadow=true;
 sun.shadow.mapSize.set(1024,1024);Object.assign(sun.shadow.camera,{left:-55,right:55,top:55,bottom:-55,near:1,far:180});sun.shadow.normalBias=.09;sun.shadow.bias=-.00015;scene.add(sun);
 const camera=new T.PerspectiveCamera(54,1,.1,2200);return {scene,group,camera,sun,update:null};
}
const left=makeScene(),right=makeScene();
const forestNames=['English Oak','European Beech','Norway Spruce','Silver Birch','Scots Pine','Golden Ash','White Willow','Common Hazel','Common Heather','Common Hawthorn'];
const forest=forestNames.map(n=>species.find(s=>s.name===n)).filter(Boolean);
function point(s,x=0,z=0,h=height(s),yaw=0){
 return [x,z,0,h,s.kinds[0],false,false,{species:s.name,mapped:true,yaw}];
}
function forestPoints(){
 const trees=[];
 for(let i=0;i<34;i++){
  const s=forest[i%forest.length],row=Math.floor(i/6),col=i%6;
  const x=(col-2.5)*12+3*Math.sin(i*12.3),z=(row-2.5)*12+3*Math.cos(i*7.1);
  if(Math.abs(x)<4)continue;trees.push(point(s,x,z,height(s)*(.75+.45*(.5+.5*Math.sin(i*5.7))),i*2.39));
 }
 for(let i=0;i<18;i++){const s=forest[7+i%3];trees.push(point(s,Math.sin(i*5.2)*23,Math.cos(i*3.1)*25,height(s)*.7,i*.8));}
 return trees;
}
function clear(view){for(const m of [...view.group.children]){view.group.remove(m);m.customDepthMaterial?.dispose();m.dispose?.();}}
function build(){
 const s=species[current],points=isStand()?forestPoints():[point(s)];
 clear(left);clear(right);
 // The former and new renderers receive the very same planting sites, species
 // metadata, heights and azimuth. No visual approximation of the old trees.
 left.update=mode==='oldnew'?old.populate(left.group,points,grid,false):library.populate(left.group,points,grid,false);
 right.update=null;
 if(mode==='oldnew')right.update=library.populate(right.group,points,grid,false);
 else if(mode==='compare')right.update=library.populate(right.group,points,grid,!shrub(s));
 for(const v of [left,right])for(const mesh of v.group.children){
  if(mesh.userData.procDepth)mesh.customDepthMaterial=mesh.userData.procDepth();
  else if(mesh.userData.treeSprite){
   const depth=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking,map:mesh.material.map,alphaTest:mesh.material.alphaTest,side:T.DoubleSide});
   depth.onBeforeCompile=shader=>{shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',faceTree);shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>','diffuseColor *= texture2D(map,vMapUv,-.4);');};
   depth.customProgramCacheKey=()=> 'preview-legacy-sprite-depth';
   mesh.customDepthMaterial=depth;
  }
  mesh.castShadow=true;
 }
 rebuildNeeded=false;dirty=true;
}
function updateLabels(){
 const s=species[current],tags=s.habitats?.join(' · ')||'—';
 $('species').value=s.key;
 $('speciesInfo').replaceChildren();
 const name=document.createElement('strong');name.textContent=s.name;const latin=document.createElement('i');latin.textContent=s.botanicalName||'';
 const info=document.createElement('div');info.textContent=(shrub(s)?'Impostor-only · ':'')+height(s)+' m specimen · '+tags;
 const baked=library.specInfo(s.key)??s;const count=document.createElement('div');count.textContent=baked.triangles.length?'LOD triangles: '+baked.triangles.map(n=>n.toLocaleString()).join(' / ')+' / 2':'2 triangles · 13 viewing angles';
 const region=document.createElement('div');region.textContent='Range: '+(s.regions??[]).join(', ');$('speciesInfo').append(name,latin,info,region,count);
 $('distanceValue').textContent=distance.toFixed(0)+' m';$('angleValue').textContent=Math.round(angle)+'°';$('elevationValue').textContent=Math.round(elevation)+'°';
 $('distance').value=Math.log(distance/2)/Math.log(400/2)*1000;
 $('angle').value=angle;$('elevation').value=elevation;
}
function setDistance(d){distance=Math.max(2,Math.min(400,d));updateLabels();dirty=true;}
function choose(index){current=(index+species.length)%species.length;const s=species[current];distance=shrub(s)?Math.max(4,height(s)*2.1):22;rebuildNeeded=dirty=true;updateLabels();}
let filtered=species;
function filterSpecies(){
 const query=$('speciesFilter').value.trim().toLowerCase().split(/\s+/).filter(Boolean);
 filtered=species.filter(s=>query.every(q=>[s.name,s.botanicalName,...(s.regions??[]),...(s.habitats??[]),...(s.tags??[])].join(' ').toLowerCase().includes(q)));
 $('species').replaceChildren();for(const s of filtered){const opt=document.createElement('option');opt.value=s.key;opt.textContent=s.name;$('species').append(opt);}
 $('speciesMatches').textContent=filtered.length+' of '+species.length+' species';
 if(filtered.includes(species[current]))$('species').value=species[current].key;else if(filtered.length)choose(species.indexOf(filtered[0]));
}
function stepSpecies(delta){if(!filtered.length)return;const i=filtered.indexOf(species[current]);choose(species.indexOf(filtered[(Math.max(0,i)+delta+filtered.length)%filtered.length]));}
$('speciesFilter').oninput=filterSpecies;filterSpecies();
$('species').addEventListener('change',()=>choose(species.findIndex(s=>s.key===$('species').value)));
$('prev').onclick=()=>stepSpecies(-1);$('next').onclick=()=>stepSpecies(1);
for(const button of document.querySelectorAll('[data-distance]'))button.onclick=()=>setDistance(Number(button.dataset.distance));
$('distance').oninput=e=>setDistance(2*Math.pow(400/2,Number(e.target.value)/1000));
$('angle').oninput=e=>{angle=Number(e.target.value);dirty=true;updateLabels();};
$('elevation').oninput=e=>{elevation=Number(e.target.value);dirty=true;updateLabels();};
for(const id of ['frame','spin','shadows'])$(id).onchange=()=>{dirty=true;};
$('stand').onchange=()=>{distance=$('stand').checked?68:22;elevation=$('stand').checked?18:8;updateLabels();rebuildNeeded=dirty=true;};
function switchMode(next){
 mode=next;for(const b of document.querySelectorAll('[data-mode]'))b.classList.toggle('active',b.dataset.mode===mode);
 $('plants').style.display=mode==='plants'?'block':'none';$('plantControls').hidden=mode!=='plants';$('viewControls').hidden=mode==='plants';$('speciesControls').hidden=!twoPanels();$('standLabel').hidden=mode!=='oldnew';
 $('rightCaption').hidden=$('split').hidden=$('rightStats').hidden=!twoPanels();$('leftCaption').hidden=$('leftStats').hidden=mode==='plants';
 $('leftCaption').innerHTML=mode==='oldnew'?'Previous procedural<small>Original simulator tree library</small>':mode==='forest'?'Woodland scene<small>Mixed trees and shrubs · automatic LOD</small>':'Automatic LOD<small>Actual simulator tree renderer</small>';
 $('rightCaption').innerHTML=mode==='oldnew'?'ProcThreeTree<small>New simulator tree library</small>':'Impostor<small>Forced two-triangle cutout</small>';
 $('viewHint').textContent=mode==='compare'?'Drag to orbit. Scroll to change distance. The right view uses the baked impostor at every distance.':mode==='oldnew'?'Drag to orbit. Scroll to change distance. Both sides use identical planting sites, lighting and camera.':'Drag to orbit. Scroll to change distance.';
 if(isStand()){distance=68;angle=26;elevation=18;}else if(twoPanels()){distance=shrub(species[current])?5:22;angle=27;elevation=8;}
 updateLabels();rebuildNeeded=dirty=true;
}
for(const button of document.querySelectorAll('[data-mode]'))button.onclick=()=>switchMode(button.dataset.mode);
function plantCards(){
 const section=(title)=>{const shell=document.createElement('section'),h=document.createElement('h2'),cards=document.createElement('div');h.textContent=title;cards.className='cards';shell.append(h,cards);$('plants').append(shell);return cards;};
 function card(parent,label,file,i,cols,rows,n){const c=document.createElement('div'),s=document.createElement('div'),text=document.createElement('div');c.className='card';s.className='swatch';s.style.backgroundImage='url("./assets/plants/'+file+'")';s.style.backgroundSize=cols*n+'px '+rows*n+'px';s.style.backgroundPosition=-(i%cols*n)+'px '+(-Math.floor(i/cols)*n)+'px';text.textContent=label;c.append(s,text);parent.append(c);}
 for(const [key,p] of Object.entries(procPlantPages)){const cards=section(key.replace('proc-','').replace(/^./,x=>x.toUpperCase()));p.entries.forEach((s,i)=>card(cards,s.name,p.file,i,p.cols,p.rows,p.size));}
 const cards=section('Agricultural vegetation');card(cards,'Corn','proc-corn.png',0,1,1,128);card(cards,'Wheat','proc-wheat.png',0,1,1,128);
}
plantCards();
let drag=null;
renderer.domElement.addEventListener('pointerdown',e=>{drag={x:e.clientX,y:e.clientY};renderer.domElement.setPointerCapture(e.pointerId);});
renderer.domElement.addEventListener('pointermove',e=>{if(!drag)return;angle=((angle+(e.clientX-drag.x)*.35+540)%360)-180;elevation=Math.max(-5,Math.min(75,elevation+(e.clientY-drag.y)*.25));drag={x:e.clientX,y:e.clientY};updateLabels();dirty=true;});
renderer.domElement.addEventListener('pointerup',()=>drag=null);renderer.domElement.addEventListener('pointercancel',()=>drag=null);
renderer.domElement.addEventListener('wheel',e=>{e.preventDefault();setDistance(distance*Math.exp(e.deltaY*.0012));},{passive:false});
window.addEventListener('keydown',e=>{if(!twoPanels()||['INPUT','SELECT','BUTTON'].includes(document.activeElement.tagName))return;if(e.key==='ArrowLeft')stepSpecies(-1);if(e.key==='ArrowRight')stepSpecies(1);});
new ResizeObserver(()=>dirty=true).observe($('stage'));
function renderView(v,x,width,canvasHeight,force=false){
 const h=isStand()?forestHeight:height(species[current]),aim=isStand()?7:h*.52;
 const az=angle*Math.PI/180,el=elevation*Math.PI/180;
 v.camera.position.set(Math.sin(az)*distance/M, (aim+Math.tan(el)*distance)/M,Math.cos(az)*distance/M);
 v.camera.lookAt(0,aim/M,0);v.camera.aspect=width/canvasHeight;
 const zoom=twoPanels()&&!isStand()&&$('frame').checked;
 const specimen=library.specInfo(species[current].key)??species[current],diameter=Math.max(1,2*specimen.radius,specimen.width)*h;
 const frameHeight=Math.max(h*1.22,diameter*1.15/v.camera.aspect);
 v.camera.fov=zoom?Math.max(1.6,Math.min(95,2*Math.atan(frameHeight/(2*Math.hypot(distance,Math.tan(el)*distance)))*180/Math.PI)):55;
 v.camera.updateProjectionMatrix();v.update?.(v.camera.position.x*M,v.camera.position.z*M);
 for(const mesh of v.group.children)mesh.castShadow=$('shadows').checked&&mesh.visible&&mesh.count>0&&(!mesh.userData.treeCasters||mesh.userData.treeCasters.some((c,i)=>i<mesh.count&&c));
 v.sun.castShadow=$('shadows').checked;
 renderer.setViewport(x,0,width,canvasHeight);renderer.setScissor(x,0,width,canvasHeight);renderer.info.reset();renderer.render(v.scene,v.camera);
 const active=v.group.children.filter(m=>m.visible&&m.count),tri=active.reduce((a,m)=>a+((m.geometry.index?.count||m.geometry.attributes.position.count)/3)*(m.count||0),0);
 return active.length?active.map(m=>m.name.replace('ProcThreeTree ','').replace(species[current].name+' ','')).slice(0,isStand()?0:4).join(' + ')+(isStand()?'': ' · ')+Math.round(tri).toLocaleString()+' vegetation triangles': 'Waiting for asset';
}
let renderedWidth=0,renderedHeight=0;
function render(){
 if(mode==='plants')return;
 if(rebuildNeeded)build();
 const w=$('stage').clientWidth,h=$('stage').clientHeight;if(!w||!h)return;
 if(w!==renderedWidth||h!==renderedHeight){renderer.setSize(w,h,false);renderedWidth=w;renderedHeight=h;}renderer.setScissorTest(true);
 const split=twoPanels()?Math.floor(w/2):w;
 $('leftStats').textContent=renderView(left,0,split,h);
 if(twoPanels())$('rightStats').textContent=renderView(right,split,w-split,h,true);
 renderer.setScissorTest(false);
 const pending=(left.update?.pending?.size||0)+(twoPanels()?(right.update?.pending?.size||0):0);
 if(!shaderError)$('status').textContent=pending?'Loading '+pending+' specimen asset(s)…':'Ready · '+library.stats().ready+' species loaded · '+library.stats().generated+' generated · '+library.stats().cacheHits+' cached';
}
let last=performance.now();
function frame(now){
 const dt=Math.min(.1,(now-last)/1000);last=now;
 if($('spin').checked&&mode!=='plants'){angle=((angle+dt*13+540)%360)-180;dirty=true;updateLabels();}
 if(dirty&&mode!=='plants'){dirty=false;render();}
 library.trim(now);requestAnimationFrame(frame);
}
switchMode('oldnew');requestAnimationFrame(frame);
