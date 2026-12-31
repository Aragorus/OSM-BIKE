import * as THREE from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {configureAssetSources,assetCache} from './assets.js?v=0.1.0-alpha.3-outland';
import {loadNativeCreature,nativeCreatureScale} from './native-creature.js?v=ride-balance1';
import {AmbientNPCs} from './ambient-npcs.js?v=ride-balance1';
import {WorldObjects} from './world-objects.js?v=regional-landscape1';
import {renderableCreature} from './creature-spawns.js?v=0.1.0-alpha.3-outland';
import {FrameLimiter} from './render-settings.js?v=motionblur1';

const status=document.querySelector('#status'),species=document.querySelector('#species'),zone=document.querySelector('#zone'),coverage=document.querySelector('#coverage'),plants=document.querySelector('#plants'),groundStatus=document.querySelector('#ground-status');
const json=async path=>{const r=await fetch(new URL(path,import.meta.url),{cache:'no-store'});if(!r.ok)throw Error('Catalog HTTP '+r.status);return r.json();};
try{
 const [terrain,catalog,populations]=await Promise.all([json('./data/classic-manifest.json'),json('./data/creatures/catalog.json'),json('./data/creatures/zones.json')]);
 assetCache.configure(terrain.build);configureAssetSources(terrain);configureAssetSources(catalog);
 const scene=new THREE.Scene();scene.background=new THREE.Color('#9bb3a3');
 const renderer=new THREE.WebGLRenderer({antialias:true});renderer.setSize(innerWidth,innerHeight);renderer.setPixelRatio(Math.min(1.5,devicePixelRatio));document.body.append(renderer.domElement);
 const camera=new THREE.PerspectiveCamera(48,innerWidth/innerHeight,.02,500);camera.position.set(4,2.3,6);camera.lookAt(0,1,0);
 scene.add(new THREE.HemisphereLight(0xfff5e1,0x5e664b,2));const sun=new THREE.DirectionalLight(0xfff5df,2.3);sun.position.set(4,8,3);scene.add(sun);
 const plane=new THREE.Mesh(new THREE.PlaneGeometry(100,100),new THREE.MeshStandardMaterial({color:0x4f6d3e}));plane.rotation.x=-Math.PI/2;scene.add(plane);
 const all=new Map();for(const [entry,t]of Object.entries(catalog.templates))for(const display of t.displays){const a=catalog.appearances[display];if(renderableCreature(a)&&catalog.renderModels[a.model]&&!all.has(a.model))all.set(a.model,{entry,display,model:a.model,name:t.name});}
 const addOption=(select,value,label)=>{const option=document.createElement('option');option.value=value;option.textContent=label;select.append(option);return option;};
 const safeModels=z=>z.models.filter(m=>renderableCreature(catalog.appearances[m.display]));
 addOption(zone,'all','All '+all.size+' available models');for(const z of populations.zones)addOption(zone,z.areaId,z.name+' · '+safeModels(z).length+' available models'+(!z.supported?' · map unavailable':''));
 let current,mixer,request,generation=0;
 async function show(){
  const epoch=++generation;request?.abort();request=new AbortController();if(current){scene.remove(current.scene);AmbientNPCs.prototype.disposeTemplate(current);current=null;}mixer=null;
  if(!species.value){status.textContent='No database models to preview for this zone.';return;}
  const [entry,display]=species.value.split(':'),template=catalog.templates[entry],appearance=catalog.appearances[display];status.textContent='Loading '+template.name+'…';
  try{
   const next=await loadNativeCreature(appearance,catalog.renderModels[appearance.model],request.signal);if(epoch!==generation){AmbientNPCs.prototype.disposeTemplate(next);return;}
   current=next;current.scene.scale.setScalar(nativeCreatureScale(template,appearance));current.scene.rotation.y=Math.PI;scene.add(current.scene);
   mixer=new THREE.AnimationMixer(current.scene);if(next.clip)mixer.clipAction(next.clip).play();let vertices=0;current.scene.traverse(o=>{if(o.isMesh)vertices+=o.geometry.attributes.position.count;});
   status.textContent=template.name+' · model '+appearance.model+' · '+vertices+' vertices · '+(next.clip?'native Stand':'static')+' · standard Classic profile';
  }catch(error){if(error.name!=='AbortError'){status.textContent='Appearance unavailable: '+error.message;console.error(error);}}
 }
 function selectZone(){
  species.replaceChildren();const z=populations.zones.find(z=>String(z.areaId)===zone.value),list=z?safeModels(z):[...all.values()];
  coverage.textContent=z?list.length+' available models · '+z.spawns+' database spawn records · clothing-dependent humanoids omitted':all.size+' available meshes across both continents';
  for(const m of list.slice().sort((a,b)=>a.name.localeCompare(b.name)))addOption(species,m.entry+':'+m.display,m.name+' · '+m.model);species.disabled=!list.length;show();
 }
 species.onchange=show;zone.onchange=selectZone;zone.value='12';selectZone();
 const objects=new WorldObjects(scene,{x:0,z:0});await objects.ready;objects.detailDefinitions=terrain.groundDetail;
 for(const[id,e]of Object.entries(terrain.groundDetail.effects).filter(([,e])=>e.doodads.length))addOption(plants,id,'Native effect '+id);
 objects.detailSample=(x,z)=>({height:0,effects:[{id:Number(plants.value),weight:1}],water:-1,road:Math.abs(x)<1.5});plants.onchange=()=>{objects.invalidateDetail();objects.detailPlacements=[];};
 let last=performance.now(),lastPose=last;const poseClock=new FrameLimiter(30);function frame(now){requestAnimationFrame(frame);const dt=Math.min(.1,(now-last)/1000);last=now;if(poseClock.shouldRun(now)){mixer?.update(Math.min(.2,(now-lastPose)/1000));lastPose=now;}objects.update(new THREE.Vector3(),dt);groundStatus.textContent='Ground models: '+[...objects.models.values()].filter(r=>r.loaded).length+' · clumps: '+[...objects.models.values()].reduce((sum,r)=>sum+r.placements.length,0);renderer.render(scene,camera);}requestAnimationFrame(frame);
 addEventListener('resize',()=>{camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);});
}catch(error){status.textContent='Preview could not load: '+error.message;console.error(error);}
