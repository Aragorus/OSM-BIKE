import {G,makeGPURenderer} from './gpu-runtime.js';
import {bindGpuGeneration,buildGpuGrass,attachGpuGrass,updateGpuGrass,gpuGenerationReport} from './gpu-generation.js';
import {nativeGrassMaterial} from './gpu-grass-material.js';
import {treegenGrassAtlas} from './proctree-ground-atlases.js';
const result=document.getElementById('result'),M=.9144;
try{
  const renderer=await makeGPURenderer(document.getElementById('view'));bindGpuGeneration(renderer);renderer.setPixelRatio(.5);renderer.setSize(innerWidth,innerHeight);
  const scene=new G.Scene();scene.background=new G.Color('#bed2db');
  const camera=new G.PerspectiveCamera(65,innerWidth/innerHeight,.1,250);camera.position.set(0,2/M,0);camera.lookAt(0,1.3/M,-30/M);camera.updateMatrixWorld();
  scene.add(new G.HemisphereLight('#fff8e9','#657152',2));const sun=new G.DirectionalLight('#fff3c8',2);sun.position.set(-20,30,-12);scene.add(sun);
  const group=new G.Group();group.scale.setScalar(1/M);scene.add(group);
  const base=new G.Mesh(new G.PlaneGeometry(200,200),new G.MeshStandardMaterial({color:'#67784c',roughness:1}));base.rotation.x=-Math.PI/2;base.position.z=-40;group.add(base);
  const geo=new G.InstancedBufferGeometry();geo.setAttribute('position',new G.Float32BufferAttribute([-1,0,0,1,0,0,-1,1,0,1,1,0],3));geo.setAttribute('normal',new G.Float32BufferAttribute([0,1,0,0,1,0,0,1,0,0,1,0],3));geo.setAttribute('uv',new G.Float32BufferAttribute([0,0,1,0,0,1,1,1],2));geo.setIndex([0,1,3,0,3,2]);
  const rows=[];for(let z=-90;z<=-4;z+=.55)for(let x=-42;x<=42;x+=.55)if(Math.abs(x)>1.1)rows.push({px:x,pz:z,y:0,h:.22+(Math.sin(x*13+z*2)+1)*.07,w:.15,sx:0,sz:0,tint:[.21,.32,.11],seed:Math.imul(rows.length+1,1597334677)>>>0});
  geo.instanceCount=rows.length*3;geo.boundingBox=new G.Box3(new G.Vector3(-43,-1,-92),new G.Vector3(43,2,-3));geo.boundingSphere=geo.boundingBox.getBoundingSphere(new G.Sphere());
  const job=buildGpuGrass(rows,geo,55,3);if(!job)throw Error('GPU grass job unavailable');const mesh=new G.Mesh(geo,nativeGrassMaterial(treegenGrassAtlas('meadow'),{grassTime:{value:0}},true));group.add(mesh);attachGpuGrass(job,mesh);
  updateGpuGrass(camera,{x:0,z:0},performance.now());renderer.render(scene,camera);
  const count=new Uint32Array(await renderer.getArrayBufferAsync(geo.getIndirect()))[1],positions=new Float32Array(await renderer.getArrayBufferAsync(geo.attributes.place));
  const v=camera.matrixWorld.elements,forward=new G.Vector3(-v[8],-v[9],-v[10]),right=new G.Vector3(v[0],v[1],v[2]),up=new G.Vector3(v[4],v[5],v[6]),eye=camera.position.clone().multiplyScalar(M),tanY=Math.tan(camera.fov*Math.PI/360)*1.12,tanX=tanY*camera.aspect;
  let expected=0;for(const r of rows){const d=new G.Vector3(r.px,r.y,r.pz).sub(eye),depth=d.dot(forward),limit=Math.max(depth,0);if(depth>-4&&Math.abs(d.dot(right))<limit*tanX+4&&Math.abs(d.dot(up))<limit*tanY+4&&d.lengthSq()<130**2)expected+=3;}
  await renderer.backend.device.queue.onSubmittedWorkDone();
  const valid=!renderer.wowbikeGpuFault&&count===expected&&count>0&&count<geo.instanceCount&&positions.slice(0,count*4).every(Number.isFinite);
  result.textContent=`${valid?'PASS':'FAIL'} — production GPU grass generation + indirect culling\n${rows.length.toLocaleString()} sites | ${geo.instanceCount.toLocaleString()} candidate cards\n${count.toLocaleString()} GPU-visible cards | ${expected.toLocaleString()} CPU-reference cards\n${gpuGenerationReport().computeFailures} dispatch exceptions | ${renderer.wowbikeGpuFault||'no reported GPU error'}`;
}catch(error){result.textContent='FAIL — '+error;console.error(error);}
