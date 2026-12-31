import * as T from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {grassWindow} from './ground-grass.js?v=ground-parallax-safe1';
import {TILE_SIZE} from './adt.js?v=river3';
import {METRES_PER_WORLD_UNIT as M} from './units.js';
import {Cover as C} from './earth-cover.js?v=ground-parallax-safe1';
import {grassCatalog} from './proctree-grass-catalog.js';
const $=id=>document.getElementById(id),stage=$('stage');
const renderer=new T.WebGLRenderer({antialias:true});renderer.setPixelRatio(Math.min(1.5,devicePixelRatio));renderer.outputColorSpace=T.SRGBColorSpace;stage.prepend(renderer.domElement);
let errors=0;renderer.debug.onShaderError=(gl,p,v,f)=>{errors++;$('status').textContent='Shader error: '+gl.getProgramInfoLog(p);console.error(gl.getProgramInfoLog(p),gl.getShaderInfoLog(v),gl.getShaderInfoLog(f));};
const profiles={meadow:[55.7,12.5,C.meadow,3,false],dry:[39.6,2.7,C.meadow,3,true],alpine:[46.5,11.8,C.meadow,1740,false],woodland:[55.7,12.5,C.wood,3,false],wet:[55.7,12.5,C.wetland,3,false],tropical:[15,100,C.grass,3,false]};
let low=false,views=[];
for(const spec of [...grassCatalog].sort((a,b)=>a.name.localeCompare(b.name))){const opt=document.createElement('option');opt.value=spec.name;opt.textContent=spec.name;$('grassSpecies').append(opt);}
function make(newGrass,profile){const [latitude,longitude,cover,h,dry]=profile;
 const scene=new T.Scene();scene.background=new T.Color(0xb9cbd3);scene.fog=new T.Fog(0xb9cbd3,32/M,220/M);
 const group=new T.Group();group.scale.setScalar(1/M);scene.add(group);
 const grid={east:0,north:0,latitude,longitude,grassSpecies:$('grassSpecies').value,land:new Uint8Array(4096).fill(cover),cover:new Uint8Array(65536).fill(cover),blockGrass:(u,v)=>Math.abs(u*TILE_SIZE*M-100)<1.9};
 const floor=new T.Mesh(new T.PlaneGeometry(410/M,410/M),new T.MeshLambertMaterial({color:dry?0x8c8a47:0x627742}));floor.rotation.x=-Math.PI/2;floor.position.set(-100/M,h/M,-180/M);scene.add(floor);
 const path=new T.Mesh(new T.PlaneGeometry(3.75/M,300/M),new T.MeshLambertMaterial({color:0xb8a27a}));path.rotation.x=-Math.PI/2;path.position.set(-100/M,(h+.005)/M,-170/M);scene.add(path);
 scene.add(new T.HemisphereLight(0xebf2ff,0xa0a587,1.35));const sun=new T.DirectionalLight(0xfff1d2,2);sun.position.set(-38,h/M+64,28);scene.add(sun);
 const update=grassWindow(group,grid,()=>h,dry,null,false,0,newGrass);update(-100,-100);const camera=new T.PerspectiveCamera(60,1,.05,280/M);return {scene,group,camera,h};
}
function rebuild(){for(const v of views){v.scene.traverse(m=>{if(m.isMesh){m.geometry.dispose();m.material.dispose();m.dispose?.();}});}views=[make(false,profiles[$('habitat').value]),make(true,profiles[$('habitat').value])];}
$('habitat').onchange=rebuild;$('grassSpecies').onchange=rebuild;$('eye').onclick=()=>{low=!low;$('eye').textContent=low?'Rider camera':'Low camera';};
rebuild();let width=0,height=0;
function frame(){const w=stage.clientWidth,h=stage.clientHeight;if(w!==width||h!==height){renderer.setSize(w,h,false);width=w;height=h;}
 renderer.setScissorTest(true);const split=Math.floor(w/2);for(let i=0;i<2;i++){const v=views[i],camera=v.camera,ww=i?w-split:split;camera.aspect=ww/h;camera.position.set(-100/M,(v.h+(low?.42:1.75))/M,-100/M);camera.lookAt(-106/M,(v.h+(low?.32:.65))/M,-109/M);camera.updateProjectionMatrix();renderer.setViewport(i?split:0,0,ww,h);renderer.setScissor(i?split:0,0,ww,h);renderer.render(v.scene,camera);const meshes=v.group.children.filter(m=>m.visible&&m.count),tri=meshes.reduce((n,m)=>n+m.geometry.index.count/3*m.count,0),species=meshes.filter(m=>m.userData.treegenGrass).map(m=>m.name.replace('TreeGen grass · ',''));$(i?'new':'old').textContent=`${tri.toLocaleString()} submitted grass triangles · ${meshes.length} batches${species.length?' · '+species.join(', '):''}`;}
 renderer.setScissorTest(false);if(!errors){const spec=grassCatalog.find(s=>s.name===$('grassSpecies').value);$('status').textContent=spec?`${spec.botanicalName} · ${spec.regions.join(', ')} · ${spec.habitats.join(', ')} · natural height ${spec.height} m`:'Ready · 3D grass fades into the original cutouts between 9–17 m. Wind is animated on the GPU.';}requestAnimationFrame(frame);
}requestAnimationFrame(frame);

