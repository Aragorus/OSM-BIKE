import {createServer} from 'node:http';
import {readFile,mkdtemp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {resolve,dirname,join,extname,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../public');
const html=`<!doctype html><meta charset=utf-8><pre id=result>RUNNING</pre><script type=module>
import * as T from '/vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {procTreeLibrary,PROC_IMPOSTOR_LINEAR_GAIN} from '/proctree-vegetation.js?v=alpine-realism1';
import {woodlandLibrary,treeHalf} from '/woodland.js?v=impostors-only1';
import {Cover} from '/earth-cover.js?v=alpine-realism1';
import {SceneryShadows} from '/scenery-shadows.js';
import {SunShadows} from '/sun-shadows.js';
const out=document.querySelector('#result');
try{
 const errors=[],renderer=new T.WebGLRenderer({antialias:false,preserveDrawingBuffer:true});renderer.setSize(200,200);
 renderer.debug.onShaderError=(gl,program,vertex,fragment)=>errors.push([gl.getProgramInfoLog(program),gl.getShaderInfoLog(vertex),gl.getShaderInfoLog(fragment)].join('\\n'));
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(52,1,.1,1000);scene.background=new T.Color(0xb7c9b0);const group=new T.Group();scene.add(group);
 scene.add(new T.HemisphereLight(0xffffff,0x697550,2));
 const sun=new T.DirectionalLight(0xffffff,2);sun.position.set(6,15,10);scene.add(sun);
 const old=woodlandLibrary(),lib=procTreeLibrary(old,{half:treeHalf.original,onReady:()=>dirty=true});
 const points=[[0,0,0,13,1,false,false,{species:'Quercus robur',mapped:true}],[7,0,0,10,0,false,false,{species:'Picea abies',mapped:true}],[-5,0,0,2,2,false,false,{species:'Corylus avellana',mapped:true}]];
 const grid={east:200,north:200,cover:new Uint8Array(256*256).fill(Cover.wood),latitude:55.7,longitude:12.5};
 let dirty=true,update;
 const rebuild=()=>{for(const m of [...group.children]){group.remove(m);m.dispose();}update=lib.populate(group,points,grid);dirty=false;};
 rebuild();
 const deadline=performance.now()+30000;
 while(update.pending?.size&&performance.now()<deadline){// A real local response lets CPU worker bakes finish even under Chrome virtual time.
   await fetch('/__proc_wait?'+performance.now(),{cache:'no-store'});if(dirty)rebuild();}
 if(update.pending?.size||!group.children.some(m=>m.name.includes('ProcThreeTree English Oak')))throw Error('ProcThreeTree assets did not arrive');
 const gl=renderer.getContext();const samples=[];
 for(const dist of [22,62,170,325,525]){
   camera.position.set(0,8,dist);camera.lookAt(0,5,0);update(0,dist);
   renderer.render(scene,camera);const pix=new Uint8Array(200*200*4);gl.readPixels(0,0,200,200,gl.RGBA,gl.UNSIGNED_BYTE,pix);
   let different=0;for(let i=0;i<pix.length;i+=4)if(Math.abs(pix[i]-pix[0])+Math.abs(pix[i+1]-pix[1])+Math.abs(pix[i+2]-pix[2])>25)different++;
   if(!different)throw Error('No visible trees at '+dist);
   samples.push(dist+'m '+renderer.info.render.triangles+' tris / '+different+' pixels');
   // Exercise actual depth sampler and camera-oriented impostor shader.
   const shadows=new SceneryShadows(scene),proxy=shadows.select(group.children,new T.Vector3(0,5,dist),500);
   if(proxy.some(p=>p.geometry.index.count!==6))throw Error('Detailed geometry submitted to a tree shadow pass');
   for(const p of proxy){p.visible=true;p.material=p.customDepthMaterial??p.material;}
   group.visible=false;renderer.render(scene,camera);group.visible=true;shadows.dispose();
 }
 // Compare both modes at the same close camera position and same placements.
 camera.position.set(0,8,22);camera.lookAt(0,5,0);update(0,22);renderer.render(scene,camera);
 const detailedTriangles=renderer.info.render.triangles;
 const only=new T.Group();scene.add(only);group.visible=false;
 const moveOnly=lib.populate(only,points,grid,false,true);moveOnly(0,22);
 renderer.render(scene,camera);
 const spriteTriangles=renderer.info.render.triangles;
 if(spriteTriangles!==points.length*2||spriteTriangles>=detailedTriangles)throw Error('Impostors-only did not replace every tree: '+spriteTriangles);
 const pix=new Uint8Array(200*200*4);gl.readPixels(0,0,200,200,gl.RGBA,gl.UNSIGNED_BYTE,pix);
 let visiblePixels=0;for(let i=0;i<pix.length;i+=4)if(Math.abs(pix[i]-pix[0])+Math.abs(pix[i+1]-pix[1])+Math.abs(pix[i+2]-pix[2])>25)visiblePixels++;
 if(!visiblePixels)throw Error('Impostors-only is invisible at close range');
 samples.push('same 22m scene: '+detailedTriangles+' -> '+spriteTriangles+' tris / '+visiblePixels+' visible pixels');
 // Orbit one tree across the old hard-switch at 22.5 degrees, the ring
 // seam, higher-elevation boundaries and the overhead capture.
 const single=only.children.find(m=>m.visible&&m.name.includes('English Oak'));
 if(!single)throw Error('Missing orbit tree');
 for(const m of only.children)m.visible=(m===single);
 only.updateMatrixWorld(true);
 const instance=new T.Matrix4();single.getMatrixAt(0,instance);instance.premultiply(single.matrixWorld);
 const center=new T.Vector3(0,.5,0).applyMatrix4(instance);
 const axisX=new T.Vector3().setFromMatrixColumn(instance,0).normalize();
 const axisY=new T.Vector3().setFromMatrixColumn(instance,1).normalize();
 const axisZ=new T.Vector3().setFromMatrixColumn(instance,2).normalize();
 function orbit(az,el){
   const a=az*Math.PI/180,e=el*Math.PI/180;
   camera.position.copy(center).addScaledVector(axisX,19*Math.sin(a)*Math.cos(e)).addScaledVector(axisY,19*Math.sin(e)).addScaledVector(axisZ,19*Math.cos(a)*Math.cos(e));
   camera.lookAt(center);renderer.render(scene,camera);
   const p=new Uint8Array(200*200*4);gl.readPixels(0,0,200,200,gl.RGBA,gl.UNSIGNED_BYTE,p);return p;
 }
 let maxDifference=0;
 for(const [a,e] of [[22.5,0],[0,0],[45,22.5],[90,45],[180,70]]){
   const left=orbit(a-.05,e),right=orbit(a+.05,e);
   let changed=0,treePixels=0;
   for(let i=0;i<left.length;i+=4){
     if(Math.abs(left[i]-left[0])+Math.abs(left[i+1]-left[1])+Math.abs(left[i+2]-left[2])>25)treePixels++;
     if(Math.abs(left[i]-right[i])+Math.abs(left[i+1]-right[i+1])+Math.abs(left[i+2]-right[i+2])>40)changed++;
   }
   if(!treePixels)throw Error('Invisible orbit tree at '+a+'/'+e);
   maxDifference=Math.max(maxDifference,changed/treePixels);
 }
 if(maxDifference>.12)throw Error('Visible hard switch in angle sweep: '+maxDifference);
 samples.push('orbit boundary change '+(100*maxDifference).toFixed(2)+'% of tree pixels');
 // At elevated and very low viewing angles the card must remain visible.
 for(const el of [-40,45,89.9]){
   const p=orbit(30,el);let changed=0;
   for(let i=0;i<p.length;i+=4)if(Math.abs(p[i]-p[0])+Math.abs(p[i+1]-p[1])+Math.abs(p[i+2]-p[2])>25)changed++;
   if(!changed)throw Error('Invisible tree elevation '+el);
 }

 // Verify real PCF shadow rendering with the streamed tree's depth atlas.
 const ground=new T.Mesh(new T.PlaneGeometry(90,90),new T.MeshLambertMaterial({color:0xb8a88a}));ground.rotation.x=-Math.PI/2;ground.position.y=-.05;scene.add(ground);
 camera.position.set(17,17,25);camera.lookAt(0,3,0);
 const owner=new SunShadows(scene,renderer,sun,()=>({casters:[single],receivers:[single,ground],dynamicRoots:[]}));
 owner.setSetting('resolution',256);owner.setSetting('radius',40);owner.setRealTime(true);owner.setMode('treegen');
 const sunDir=new T.Vector3(.55,.7,.2).normalize(),position=new T.Vector3();
 owner.update(0,position,sunDir);renderer.render(scene,camera);
 const depthProxy=[...owner.casters][0];if(!depthProxy?.customDepthMaterial?.customProgramCacheKey().endsWith('-1'))throw Error('Missing reconstructed depth shader');
 const withShadow=new Uint8Array(200*200*4);gl.readPixels(0,0,200,200,gl.RGBA,gl.UNSIGNED_BYTE,withShadow);
 const actual=new Uint8Array(256*256*4);renderer.readRenderTargetPixels(sun.shadow.map,0,0,256,256,actual);
 const reconstructed=depthProxy.customDepthMaterial;depthProxy.customDepthMaterial=single.userData.procShadowDepth();
 sun.shadow.needsUpdate=true;renderer.shadowMap.needsUpdate=true;renderer.render(scene,camera);
 const planar=new Uint8Array(actual.length);renderer.readRenderTargetPixels(sun.shadow.map,0,0,256,256,planar);
 let depthChanges=0,actualCoverage=0,planarCoverage=0,anyChanges=0;for(let i=0;i<actual.length;i+=4){const a=actual[i]+actual[i+1]+actual[i+2]+actual[i+3]!==1020,p=planar[i]+planar[i+1]+planar[i+2]+planar[i+3]!==1020,d=actual[i]!==planar[i]||actual[i+1]!==planar[i+1]||actual[i+2]!==planar[i+2]||actual[i+3]!==planar[i+3];if(a)actualCoverage++;if(p)planarCoverage++;if(d)anyChanges++;if(a&&p&&d)depthChanges++;}
 if(depthChanges<10)throw Error('TreeGen depth reconstruction did not change the shadow map: '+JSON.stringify({depthChanges,actualCoverage,planarCoverage,anyChanges,errors}));
 depthProxy.customDepthMaterial.dispose();depthProxy.customDepthMaterial=reconstructed;
 sun.shadow.needsUpdate=true;renderer.shadowMap.needsUpdate=true;renderer.render(scene,camera);
 samples.push('depth reconstruction changed '+depthChanges+' covered texels');
 owner.setEnabled(false);renderer.render(scene,camera);const without=new Uint8Array(withShadow.length);gl.readPixels(0,0,200,200,gl.RGBA,gl.UNSIGNED_BYTE,without);
 let shadowPixels=0;for(let i=0;i<withShadow.length;i+=4)if(without[i]-withShadow[i]>12)shadowPixels++;
 if(shadowPixels<10)throw Error('No visible TreeGen cast shadow: '+shadowPixels);
 owner.setMode('classic');owner.setEnabled(true);owner.update(100,position,sunDir);renderer.render(scene,camera);
 owner.setMode('treegen');owner.update(200,position,sunDir);renderer.render(scene,camera);
 samples.push('TreeGen PCF '+shadowPixels+' shadowed pixels; switched both modes');owner.dispose();ground.geometry.dispose();ground.material.dispose();scene.remove(ground);
 // Verify the exact production streamed-forest path, including the private
 // per-instance fade attribute and shared far shadow proxy.
 only.visible=false;group.visible=false;
 const managedRoot=new T.Group(),tileRoot=new T.Group();scene.add(managedRoot,tileRoot);
 let managedDirty=true,managedUpdate;
 const managedLib=procTreeLibrary(old,{forestRoot:managedRoot,nearBudget:32,onReady:()=>managedDirty=true});
 const refresh=()=>{managedUpdate?.dispose?.();for(const m of [...tileRoot.children]){tileRoot.remove(m);m.dispose();}managedUpdate=managedLib.populate(tileRoot,[points[0]],grid);managedUpdate(0,22);managedDirty=false;};
 refresh();const end=performance.now()+15000;
 while(managedUpdate.pending.size&&performance.now()<end){await fetch('/__proc_wait?'+performance.now(),{cache:'no-store'});if(managedDirty)refresh();}
 if(managedUpdate.pending.size)throw Error('Managed tree did not arrive');
 camera.position.set(0,8,22);camera.lookAt(0,5,0);
 managedLib.updateForest(camera,0,22,0);renderer.render(scene,camera);
 const managedFar=managedRoot.children.find(m=>m.userData.treeSprite),managedNear=managedRoot.children.find(m=>m.userData.woodlandNear);
 const weights=managedFar?.geometry.attributes.procMeshWeight,nearWeights=managedNear?.geometry.attributes.procMeshWeight;
 if(!weights||!nearWeights||weights.getX(0)!==1||nearWeights.getX(0)!==1)throw Error('Missing production fade weights');
 const beforeMatrices=managedFar.instanceMatrix.version;
 const shadowSource=new SceneryShadows(scene,{depthAware:true});
 const [stableCaster]=shadowSource.select(managedRoot.children,new T.Vector3(),1000);
 const getPixels=()=>{renderer.render(scene,camera);const p=new Uint8Array(200*200*4);gl.readPixels(0,0,200,200,gl.RGBA,gl.UNSIGNED_BYTE,p);return p;};
 const detailed=getPixels();managedLib.updateForest(camera,0,190,210);
 if(Math.abs(weights.getX(0)-.5)>.02||Math.abs(nearWeights.getX(0)-.5)>.02)throw Error('LOD fade should be halfway');
 const blended=getPixels();
 const [duringCaster]=shadowSource.select(managedRoot.children,new T.Vector3(),1000);
 if(duringCaster!==stableCaster||managedFar.instanceMatrix.version!==beforeMatrices)throw Error('LOD fade changed shadow placement');
 managedLib.updateForest(camera,0,190,500);if(managedNear.visible||weights.getX(0)!==0)throw Error('Outgoing geometry was not retired');
 const sprite=getPixels();
 let mixed=0,visible=0;for(let i=0;i<sprite.length;i+=4){
  const d=Math.abs(detailed[i]-blended[i])+Math.abs(detailed[i+1]-blended[i+1])+Math.abs(detailed[i+2]-blended[i+2]);
  const f=Math.abs(sprite[i]-blended[i])+Math.abs(sprite[i+1]-blended[i+1])+Math.abs(sprite[i+2]-blended[i+2]);
  if(d>20&&f<20)mixed++;if(Math.abs(blended[i]-blended[0])+Math.abs(blended[i+1]-blended[1])+Math.abs(blended[i+2]-blended[2])>30)visible++;
 }
 if(mixed<20||visible<100)throw Error('No meaningful rendered LOD blend');
 // Render the same impostor with the former 1.0 brightness for an actual
 // readback comparison (shader operates in linear colour space).
 const dim=managedFar.material,bright=dim.clone();bright.onBeforeCompile=shader=>{dim.onBeforeCompile(shader);shader.fragmentShader=shader.fragmentShader.replace('diffuseColor.rgb *= '+PROC_IMPOSTOR_LINEAR_GAIN.toFixed(5)+';','diffuseColor.rgb *= 1.00;');};
 bright.customProgramCacheKey=()=>dim.customProgramCacheKey()+'-before-brightness';managedFar.material=bright;
 const undimmed=getPixels();managedFar.material=dim;bright.dispose();
 let darkLum=0,brightLum=0,pixelCount=0;for(let i=0;i<sprite.length;i+=4){
  if(Math.abs(sprite[i]-sprite[0])+Math.abs(sprite[i+1]-sprite[1])+Math.abs(sprite[i+2]-sprite[2])<30)continue;
  darkLum+=.2126*sprite[i]+.7152*sprite[i+1]+.0722*sprite[i+2];brightLum+=.2126*undimmed[i]+.7152*undimmed[i+1]+.0722*undimmed[i+2];pixelCount++;
 }
 if(pixelCount<100||darkLum/brightLum<.48||darkLum/brightLum>.70)throw Error('Impostor display luminance not near 60%: '+darkLum/brightLum);
 samples.push('managed half-fade '+mixed+' pixels; stable shadow, display luminance '+(100*darkLum/brightLum).toFixed(1)+'% of previous');
 // Changing the selected geometry quality must actually change GPU triangles
 // without replacing the far instance buffer or the shadow source.
 managedLib.setMeshDistance(250);managedLib.updateForest(camera,0,190,600);managedLib.updateForest(camera,0,190,1200);
 managedLib.setMeshDetail('high');managedLib.updateForest(camera,0,190,1300);renderer.render(scene,camera);const highDetail=renderer.info.render.triangles;
 managedLib.setMeshDetail('low');managedLib.updateForest(camera,0,190,1400);renderer.render(scene,camera);const lowDetail=renderer.info.render.triangles;
 if(highDetail<=lowDetail||managedFar.instanceMatrix.version!==beforeMatrices)throw Error('Live detail settings did not change actual geometry: '+highDetail+'/'+lowDetail+' matrix '+managedFar.instanceMatrix.version+'/'+beforeMatrices+' '+JSON.stringify(managedLib.stats().forest));
 const bushRoot=new T.Group();scene.add(bushRoot);let bushUpdate;
 const refreshBush=()=>{bushUpdate?.dispose?.();for(const m of [...bushRoot.children]){bushRoot.remove(m);m.dispose();}bushUpdate=managedLib.populate(bushRoot,[points[2]],grid);bushUpdate(-5,22);managedDirty=false;};
 refreshBush();const bushEnd=performance.now()+15000;while(bushUpdate.pending.size&&performance.now()<bushEnd){await fetch('/__proc_wait?'+performance.now(),{cache:'no-store'});if(managedDirty)refreshBush();}
 if(bushUpdate.pending.size)throw Error('Managed shrub did not arrive');
 managedLib.setNearBudget(32);managedLib.updateForest(camera,-5,22,1500);managedLib.updateForest(camera,-5,22,2100);renderer.render(scene,camera);
 const bushNear=managedRoot.children.find(m=>m.userData.woodlandNear&&m.name.includes('Common Hazel'));
 if(!bushNear?.visible||bushNear.geometry.index.count<=6)throw Error('No actual 3D shrub geometry');
 managedLib.setMeshDistance(50);managedLib.updateForest(camera,-5,100,2200);managedLib.updateForest(camera,-5,100,2800);renderer.render(scene,camera);
 if(bushNear.visible)throw Error('Shrub did not respond to shared transition distance');
 samples.push('live high/low '+highDetail+'/'+lowDetail+' triangles; 3D shrub and adjustable cutoff');
 bushUpdate.dispose();scene.remove(bushRoot);
 shadowSource.dispose();managedUpdate.dispose();managedLib.dispose();scene.remove(managedRoot,tileRoot);only.visible=true;
 for(const m of only.children)m.dispose();scene.remove(only);group.visible=true;
 if(errors.length)throw Error(errors.join('\\n'));
 out.textContent='PASS '+samples.join(' | ')+' | '+JSON.stringify(lib.stats());
 lib.dispose();old.dispose();renderer.dispose();
}catch(e){out.textContent='FAIL '+e.stack;}
</script>`;
const server=createServer(async(req,res)=>{try{
 const path=new URL(req.url,'http://localhost').pathname;
 if(path==='/__proc_wait'){await new Promise(r=>setTimeout(r,75));res.end('wait');return;}
 if(path==='/__proc_test'){res.setHeader('content-type','text/html');res.end(html);return;}
 const f=resolve(root,'.'+decodeURIComponent(path));if(!f.startsWith(root+sep)){res.writeHead(403);res.end();return;}
 const mime={'.js':'text/javascript','.png':'image/png','.json':'application/json'};res.setHeader('content-type',mime[extname(f)]??'application/octet-stream');res.end(await readFile(f));
}catch{res.writeHead(404);res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
if(process.argv.includes('--serve')){console.log('Open http://127.0.0.1:'+server.address().port+'/__proc_test');await new Promise(()=>{});}
const profile=await mkdtemp(join(tmpdir(),'wowbike-proc-smoke-'));
const executable=process.env.CHROME_PATH||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const args=['--headless=new','--no-first-run','--disable-extensions','--disable-background-networking','--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-gpu-sandbox','--no-sandbox','--user-data-dir='+profile,'--virtual-time-budget=40000','--dump-dom','http://127.0.0.1:'+server.address().port+'/__proc_test'];
const child=spawn(executable,args,{windowsHide:true});let stdout='',stderr='';child.stdout.on('data',d=>stdout+=d);child.stderr.on('data',d=>stderr+=d);
const timeout=setTimeout(()=>child.kill(),60000);let code;try{code=await new Promise((ok,fail)=>{child.on('close',ok);child.on('error',fail);});}finally{clearTimeout(timeout);server.close();}
const result=stdout.match(/<pre id="result">([^]*?)<\/pre>/)?.[1];console.log(result??('Chrome exit '+code+' without fixture result. '+stderr.slice(-1300)));if(!result?.startsWith('PASS'))process.exitCode=1;
