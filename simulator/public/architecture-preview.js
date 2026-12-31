import * as T from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {getArchitectureLibrary} from './architecture.js?v=shore-path1';
import {detailedBuildings} from './osm-buildings.js?v=ground-parallax-safe1';
import {assetFadeClock} from './asset-fade.js?v=0.1.0-alpha.3-outland';
import {GroupLoadFade} from './asset-fade.js?v=0.1.0-alpha.3-outland';
import {attachHouseFade} from './vista-material.js?v=imageryblend1';

const $=id=>document.getElementById(id),region=$('region'),sceneSel=$('scene'),mode=$('mode'),distance=$('distance'),status=$('status');
const library=await getArchitectureLibrary(false);if(!library)throw Error('Regional manifest unavailable');
const renderer=new T.WebGLRenderer({antialias:true,powerPreference:'high-performance'});
renderer.setPixelRatio(Math.min(1.5,devicePixelRatio));renderer.outputColorSpace=T.SRGBColorSpace;
renderer.shadowMap.enabled=false;renderer.setClearColor(0xa6c0c5);$('view').append(renderer.domElement);
const scene=new T.Scene();scene.background=new T.Color('#a6c0c5');scene.fog=new T.Fog('#a6c0c5',650,2500);
scene.add(new T.HemisphereLight(0xfff4e3,0x69746d,2.1));
const sun=new T.DirectionalLight(0xffecd0,2.1);sun.position.set(-80,120,40);scene.add(sun);
const ground=new T.Mesh(new T.PlaneGeometry(6000,6000),new T.MeshLambertMaterial({color:'#91967d'}));ground.rotation.x=-Math.PI/2;ground.position.y=-.6;scene.add(ground);
const camera=new T.PerspectiveCamera(45,1,.1,4500);
const areas={denmark:[55.68,12.57],mallorca:[39.7,3.0],alpine:[46.49,11.35],plains:[47.4,11.8],britain:[51.5,-.1],desert:[25.2,55.3],tropical:[13.75,100.5],japan:[35.68,139.76],america:[40,-105.3],industrial:[55.68,12.57],commercial:[55.68,12.57]};
const paths={mallorca:{urban:'data/mallorca/0e72a0163e049666/scenery/93-42.json',rural:'data/mallorca/0e72a0163e049666/scenery/51-63.json'},alpine:{urban:'data/dolomites/0b4e3415ffc15e93/scenery/160-37.json',rural:'data/dolomites/0b4e3415ffc15e93/scenery/127-48.json'}};
let textured,original,measure={},span=50,angle=.68,elev=.37,frames=[],last=0,token=0,benchmarking=false,actualCount=0;
function fixtures(r,s){
 const n=s==='examples'?8:s==='rural'?12:100,cols=s==='examples'?4:s==='rural'?4:10;
 return {houses:Array.from({length:n},(_,i)=>{
 const urban=s==='urban',rural=s==='rural',block=!rural&&(urban?i%3===0:i%4===3);
 const kind=r==='industrial'?'warehouse':r==='commercial'?(i%2?'office':'retail'):block?'apartments':rural&&i%5===4?'barn':i%9===5?'retail':'house';
 const w=kind==='warehouse'?16+i%3*3:kind==='office'||block?15+i%3*2:8+i%4*1.6,d=kind==='warehouse'?15:block?13:8+i%3*1.3;
 const x=(i%cols-(cols-1)/2)*27,z=(Math.floor(i/cols)-(Math.ceil(n/cols)-1)/2)*29;
 const level=kind==='warehouse'||kind==='barn'?1:kind==='office'?4+i%3:block?4+i%2:rural?1+i%2:1+i%3;
 const h=kind==='warehouse'?7.5:kind==='barn'?6:level*3.1+(block?0:r==='desert'?0:2.5);
 const p=[[x-w/2,z-d/2],[x+w/2,z-d/2],[x+w/2,z+d/2],[x-w/2,z+d/2]];
 return {id:100000+i,osmId:100000+i,kind,p,h,levels:level,explicitHeight:true,
  buildingContext:{landUse:rural?'rural':r==='industrial'?'industrial':r==='commercial'?'commercial':'residential',frontEdge:2,density:urban?23:4},
  ...(i===1&&r==='denmark'?{wallMaterial:'brick',roofMaterial:'tiles'}:{})};
 }),entrances:[]};
}
function recenter(data){
 let minX=Infinity,maxX=-Infinity,minZ=Infinity,maxZ=-Infinity;
 for(const h of data.houses)for(const [x,z] of h.p){minX=Math.min(minX,x);maxX=Math.max(maxX,x);minZ=Math.min(minZ,z);maxZ=Math.max(maxZ,z);}
 const cx=(minX+maxX)/2,cz=(minZ+maxZ)/2,shift=([x,z])=>[x-cx,z-cz];
 span=Math.max(24,maxX-minX,maxZ-minZ);
 return {houses:data.houses.map(h=>({...h,p:h.p.map(shift),bounds:undefined,roofPlan:undefined,holes:h.holes?.map(r=>r.map(shift))})),entrances:(data.entrances??[]).map(e=>({...e,p:shift(e.p)}))};
}
function dispose(root){if(!root)return;root.removeFromParent();root.traverse(m=>{if(m.isMesh){m.geometry.dispose();m.material.dispose();}});}
function triangleCount(root){return root.children.reduce((tot,m)=>tot+(m.geometry.attributes.position.count/3),0);}
async function rebuild(){
 const id=++token,r=region.value,s=sceneSel.value;
 status.textContent='Building '+r+' '+s+'…';$('results').hidden=true;
 let data=fixtures(r,s),source='Representative synthetic footprints and OSM tags';
 if(paths[r]?.[s])try{const res=await fetch(paths[r][s]);if(!res.ok)throw Error(res.status);data=await res.json();source='Prepared OSM tile '+paths[r][s].split('/').at(-1);}catch(e){source+=' (prepared tile unavailable)';}
 if(id!==token)return;
 data=recenter(data);actualCount=data.houses.length;
 const [latitude,longitude]=areas[r],grid={latitude,longitude,buildingEnvironment:{latitude,longitude,elevation:r==='alpine'?1300:r==='plains'?420:45,relief:r==='alpine'?160:8}};
 const build=advanced=>{const group=new T.Group(),start=performance.now();detailedBuildings(group,data.houses,()=>0,data.entrances,r==='mallorca',{...grid,buildingReconstruction:advanced},library);
  const ms=performance.now()-start;scene.add(group);return {group,ms,tri:triangleCount(group)};};
 dispose(original);dispose(textured);
 const a=build(false),b=build(true);original=a.group;textured=b.group;
 // Exercise the real load fade and house-distance hook even in preview.
 const eye={value:new T.Vector3(0,0,5000)};for(const m of textured.children)attachHouseFade(m,eye);
 const fade=new GroupLoadFade(textured);fade.update(10);fade.dispose();
 measure={plain:a,textured:b};status.textContent=source+' · '+actualCount+' footprints · flat terrain · loading selected atlas pages';
 await library.ready();if(id!==token)return;
 status.textContent=source+' · '+actualCount+' footprints · flat terrain · ready';
 updateStats();
}
function updateStats(){
 if(!textured)return;
 const x=library.stats(),ms=frames.length?frames.reduce((a,b)=>a+b,0)/frames.length:0;
 $('stats').innerHTML=[['Footprints',actualCount],['Original triangles',measure.plain.tri.toLocaleString()],['New triangles',measure.textured.tri.toLocaleString()],['Building batches',textured.children.length],['Resident atlas pages',x.loaded.length+' / 5'],['Estimated atlas GPU memory',x.estimatedMiB.toFixed(1)+' MiB'],['Generation',measure.textured.ms.toFixed(1)+' ms'],['Preview frame interval',ms.toFixed(1)+' ms']].map(([k,v])=>'<div><span class="sub">'+k+'</span><strong>'+v+'</strong></div>').join('');
}
function draw(which,x,y,w,h){
 original.visible=which==='plain';textured.visible=which==='textured';
 camera.aspect=w/h;camera.updateProjectionMatrix();renderer.setViewport(x,y,w,h);renderer.setScissor(x,y,w,h);renderer.render(scene,camera);
}
function positionCamera(){
 const d=span*(.72+Math.pow(Number(distance.value)/100,1.8)*5),target=new T.Vector3(0,5,0);
 camera.position.set(Math.sin(angle)*d,5+Math.sin(elev)*d,Math.cos(angle)*d);camera.lookAt(target);
}
let tick=0;
function animate(now){
 requestAnimationFrame(animate);assetFadeClock.value=now/1000;
 if(last&&!benchmarking){frames.push(now-last);if(frames.length>90)frames.shift();}
 last=now;if(!original||benchmarking)return;
 positionCamera();
 const w=$('view').clientWidth,h=$('view').clientHeight;if(renderer.domElement.width!==Math.floor(w*renderer.getPixelRatio())||renderer.domElement.height!==Math.floor(h*renderer.getPixelRatio()))renderer.setSize(w,h,false);renderer.setScissorTest(true);
 if(mode.value==='compare'){draw('plain',0,0,Math.floor(w/2),h);draw('textured',Math.floor(w/2),0,Math.ceil(w/2),h);}
 else draw(mode.value,0,0,w,h);
 if(++tick%30===0)updateStats();
}
requestAnimationFrame(animate);
function labels(){const both=mode.value==='compare';$('left').textContent=both||mode.value==='plain'?'Original':'Context-aware reconstruction';$('right').style.display=both?'':'none';}
mode.onchange=labels;region.onchange=sceneSel.onchange=rebuild;
let drag;renderer.domElement.onpointerdown=e=>{drag=[e.clientX,e.clientY];renderer.domElement.setPointerCapture(e.pointerId);};
renderer.domElement.onpointermove=e=>{if(!drag)return;angle+=(drag[0]-e.clientX)*.008;elev=Math.max(.08,Math.min(1.35,elev+(e.clientY-drag[1])*.006));drag=[e.clientX,e.clientY];};
renderer.domElement.onpointerup=renderer.domElement.onpointercancel=()=>drag=null;
const gl=renderer.getContext(),timer=gl.getExtension('EXT_disjoint_timer_query_webgl2');
const nextFrame=()=>new Promise(requestAnimationFrame);
async function benchmark(which){
 const w=$('view').clientWidth,h=$('view').clientHeight;renderer.setSize(w,h,false);positionCamera();
 let sum=0,end=0,query=null,gpu=[],calls=0;
 for(let i=0;i<100;i++){
  const now=await nextFrame();if(i>=10&&end)sum+=now-end;end=now;
  if(timer&&query&&gl.getQueryParameter(query,gl.QUERY_RESULT_AVAILABLE)){
   if(!gl.getParameter(timer.GPU_DISJOINT_EXT))gpu.push(gl.getQueryParameter(query,gl.QUERY_RESULT)/1e6);
   gl.deleteQuery(query);query=null;
  }
  const timed=timer&&!query&&i>=10;
  if(timed){query=gl.createQuery();gl.beginQuery(timer.TIME_ELAPSED_EXT,query);}
  draw(which,0,0,w,h);calls=renderer.info.render.calls;
  if(timed)gl.endQuery(timer.TIME_ELAPSED_EXT);
 }
 if(query)gl.deleteQuery(query);
 return {which,frame:sum/90,calls,gpu:gpu.length?gpu.reduce((a,b)=>a+b,0)/gpu.length:null};
}
$('bench').onclick=async()=>{
 if(benchmarking||!textured)return;benchmarking=true;$('bench').disabled=region.disabled=sceneSel.disabled=true;
 try{await library.ready();status.textContent='Benchmarking identical view (100 frames each)…';
 const rows=[await benchmark('plain'),await benchmark('textured')];
 $('results').hidden=false;$('results').querySelector('tbody').innerHTML=rows.map(r=>'<tr><td>'+r.which+'</td><td>'+measure[r.which].tri.toLocaleString()+'</td><td>'+r.calls+'</td><td>'+measure[r.which].ms.toFixed(1)+' ms</td><td>'+r.frame.toFixed(2)+' ms</td><td>'+(r.gpu===null?'Unavailable':r.gpu.toFixed(2)+' ms')+'</td></tr>').join('');
 status.textContent='Benchmark complete · same camera, canvas, lighting, and footprints';
 }finally{benchmarking=false;$('bench').disabled=region.disabled=sceneSel.disabled=false;}
};
for(const p of library.manifest.pages){const opt=document.createElement('option');opt.value=p.index;opt.textContent=p.region;$('atlas').append(opt);}
function showAtlas(){
 const p=library.manifest.pages.find(p=>p.index===Number($('atlas').value));$('swatches').replaceChildren();
 for(const m of library.manifest.materials.filter(m=>m.page===p.index)){
 const [x,y,w,h]=m.rectPx,scale=Math.min(1.4,110/w,94/h);const node=document.createElement('div');node.className='swatch';
 node.innerHTML='<div class="sample"><div class="texture"></div></div><p>'+m.id+' · '+m.aliases[0]+'</p><p class="sub">'+m.category+' · '+w+'×'+h+' · '+m.periodMetres.join('×')+' m</p>';
 const tex=node.querySelector('.texture');Object.assign(tex.style,{width:w*scale+'px',height:h*scale+'px',backgroundImage:'url(./assets/retro-architecture/'+p.file+')',backgroundSize:1024*scale+'px '+1024*scale+'px',backgroundPosition:-x*scale+'px '+-y*scale+'px'});$('swatches').append(node);
 }
}
$('atlas').onchange=showAtlas;$('catalog').ontoggle=()=>{if($('catalog').open)showAtlas();};
await rebuild();

