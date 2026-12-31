import * as T from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {makeGPURenderer,drawGPUScreen,G} from './gpu-runtime.js';
import {ClassicSky} from './sky.js?v=ride-balance1';
import {NativeDirectionalFog} from './gpu-environment.js';
import {Bicycle} from './bicycle.js';
const el=document.querySelector('#result');try{
 const renderer=await makeGPURenderer(document.querySelector('canvas'));renderer.setSize(innerWidth,innerHeight);renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.1;
 const scene=new T.Scene();scene.fog=new T.Fog('#b7d2cc',-322,460);scene.background=new T.Color('#b7d2cc');
 const sky=new ClassicSky(scene),camera=new T.PerspectiveCamera(54,innerWidth/innerHeight,.1,1800);camera.position.set(3.2,2.1,5.5);camera.lookAt(0,1.1,0);new NativeDirectionalFog(scene,camera,sky.uniforms).heightFog.update(1,{density:10,height:10,sunHeight:1,camera:camera.position});
 scene.add(new T.HemisphereLight('#e3e4ce','#74513a',2.1));const sun=new T.DirectionalLight('#ffe1af',2.6);sun.position.set(-5,5,3);scene.add(sun);
 const floor=new T.Mesh(new T.PlaneGeometry(2000,2000),new T.MeshStandardMaterial({color:'#827a5a'}));floor.rotation.x=-Math.PI/2;scene.add(floor);
 const errors=[];renderer.backend.device.addEventListener('uncapturederror',e=>errors.push(e.error.message));
 drawGPUScreen(renderer,scene,camera,sky);await renderer.backend.device.queue.onSubmittedWorkDone();if(errors.length)throw Error(errors[0]);
 el.textContent='Sky + height fog: valid native shader. Loading original rider…';
 const bike=new Bicycle(scene,renderer);await bike.load(undefined,{instantAppearance:true});bike.root.visible=true;drawGPUScreen(renderer,scene,camera,sky);await renderer.backend.device.queue.onSubmittedWorkDone();if(errors.length)throw Error(errors[0]);
 el.textContent='PASS · original rider and native sky/height fog · '+errors.length+' validation errors';
}catch(e){el.textContent='FAIL: '+(e.message||e);console.error(String(e));}
