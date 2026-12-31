import {G,makeGPURenderer} from './gpu-runtime.js';
import {bindGpuTrees,createGpuTreeMesh,treePlacement,treeSphere,treeSphereVisible,writeGpuTreeSite,writeGpuTreeWeight,markGpuTreeSites,commitGpuTreeSites,updateGpuTrees,gpuTreeReport} from './gpu-tree-generation.js';
import {nativeGpuTreeMaterial} from './gpu-tree-material.js';
const result=document.getElementById('result'),tests=[],M=.9144;
try{
  const renderer=await makeGPURenderer(document.getElementById('view'));bindGpuTrees(renderer);renderer.setSize(innerWidth,innerHeight);
  const errors=[];renderer.backend.device.addEventListener('uncapturederror',e=>errors.push(e.error.message));
  const scene=new G.Scene();scene.background=new G.Color('#b6ccd0');
  const camera=new G.PerspectiveCamera(60,innerWidth/innerHeight,.1,220);camera.coordinateSystem=G.WebGPUCoordinateSystem;camera.updateProjectionMatrix();
  const group=new G.Group();group.scale.setScalar(1/M);scene.add(group);scene.add(new G.HemisphereLight('#fff8dc','#63764a',2));
  const sun=new G.DirectionalLight('#fff3c8',2);sun.position.set(-20,40,-20);scene.add(sun,sun.target);
  const base=new G.Mesh(new G.PlaneGeometry(200,200),new G.MeshStandardMaterial({color:'#67784c',roughness:1}));base.rotation.x=-Math.PI/2;base.position.z=-40;group.add(base);base.receiveShadow=true;
  const n=32,data=new Uint8Array(n*n*4*10);
  for(let l=0;l<10;l++)for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const u=(x+.5)/n-.5,v=(y+.5)/n,a=l<2||Math.abs(u)<.04&&v<.65||v>.15&&v<.98&&Math.abs(u)<(.98-v)*.55;
    const k=4*(x+y*n+l*n*n);data.set(a?[l===0?105:65,l===0?70:135,l===0?42:42,255]:[0,0,0,0],k);
  }
  const tex=new G.DataArrayTexture(data,n,n,10);tex.colorSpace=G.SRGBColorSpace;tex.needsUpdate=true;
  const card=new G.PlaneGeometry(1,1).translate(0,.5,0),model=new G.ConeGeometry(.38,1,7,1).translate(0,.5,0),num=model.attributes.position.count;
  model.setAttribute('procPart',new G.Float32BufferAttribute(new Float32Array(num).fill(1),1));model.setAttribute('color',new G.Float32BufferAttribute(new Float32Array(num*3).fill(1),3));
  const rows=[];for(let z=-100;z<=60;z+=3.8)for(let x=-75;x<=75;x+=3.8)if(Math.abs(x)>2)rows.push({placement:[x,0,z,Math.sin(x+z)*3,2.1,3+(Math.sin(x*2+z)+1)*1.8,2.1],tint:new G.Color(.8,.95,.8),weight:rows.length%7===0?1:rows.length%7===1?.5:0});
  const band=[0,0,70,90],far=createGpuTreeMesh(card,nativeGpuTreeMaterial(tex,true,band),rows.length,true,band),near=createGpuTreeMesh(model,nativeGpuTreeMaterial(tex,false,band),rows.length,false,band);
  for(const mesh of [far,near]){group.add(mesh);mesh.count=rows.length;mesh.receiveShadow=true;for(const [i,s] of rows.entries())writeGpuTreeSite(mesh,i,s,s.weight);markGpuTreeSites(mesh,0,rows.length);commitGpuTreeSites(mesh);}
  function planes(cam,mesh){return new G.Frustum().setFromProjectionMatrix(new G.Matrix4().multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse).multiply(mesh.matrixWorld),cam.coordinateSystem,cam.reversedDepth).planes.map(p=>[p.normal.x,p.normal.y,p.normal.z,p.constant]);}
  async function check(label,shadow=false){
    updateGpuTrees(camera,sun,performance.now(),{exact:true});renderer.render(scene,camera);
    for(const mesh of [far,near]){
      const r=mesh.userData.gpuTree,eye=mesh.worldToLocal(camera.position.clone()).toArray(),ps=planes(camera,mesh),sp=shadow?planes(sun.shadow.camera,mesh):null;
      const want=rows.map((s,i)=>({s,i})).filter(({s})=>(r.sprite?s.weight<1:s.weight>0)&&treeSphereVisible(treeSphere(treePlacement(s),r.baseSphere),eye,ps,90,sp)).map(v=>v.i);
      const [counts,tint,roots,axes]=await Promise.all([r.indirect,r.attrs.procTint,r.attrs.procRoot,r.attrs.procAxes].map(a=>renderer.getArrayBufferAsync(a)));
      const count=new Uint32Array(counts)[1],ids=new Float32Array(tint),xyz=new Float32Array(roots),basis=new Float32Array(axes);
      const got=Array.from({length:count},(_,i)=>ids[i*4+3]).sort((a,b)=>a-b);
      let transforms=true;for(let j=0;j<count;j++){const s=rows[ids[j*4+3]],p=s?.placement;if(!p){transforms=false;break;}const expected=[...p.slice(0,3),s.weight,Math.cos(p[3])*p[4],Math.sin(p[3])*p[4],p[5],p[6]/p[4]];const actual=[...xyz.slice(j*4,j*4+4),...basis.slice(j*4,j*4+4)];if(expected.some((v,i)=>Math.abs(v-actual[i])>.0001)){transforms=false;break;}}
      const pass=count===want.length&&got.every((v,i)=>v===want[i])&&transforms;
      tests.push({pass,text:`${label} ${r.sprite?'impostors':'3D trees'}: ${count} GPU / ${want.length} CPU; transforms ${transforms?'match':'FAIL'}`});
    }
  }
  camera.position.set(0,5,0);camera.lookAt(0,3,-40);camera.updateMatrixWorld();await check('Forward');
  camera.position.set(8,6,-6);camera.lookAt(60,4,0);camera.updateMatrixWorld();await check('Turned');
  for(let i=0;i<rows.length;i+=9){rows[i].weight=1-rows[i].weight;for(const mesh of [far,near]){writeGpuTreeWeight(mesh,i,rows[i].weight);markGpuTreeSites(mesh,i,1);}}
  for(const mesh of [far,near])commitGpuTreeSites(mesh);await check('Changed LOD');
  renderer.shadowMap.enabled=true;sun.castShadow=true;sun.shadow.camera.coordinateSystem=G.WebGPUCoordinateSystem;Object.assign(sun.shadow.camera,{left:-22,right:22,top:22,bottom:-22,near:1,far:150});sun.shadow.camera.updateProjectionMatrix();far.castShadow=near.castShadow=true;sun.target.position.set(0,0,-12);sun.shadow.needsUpdate=true;await check('Shadow union',true);
  // Production optimization: conservative batch culling and reuse of a padded
  // result for small camera motion. Ensure every exact visible ID is retained.
  renderer.shadowMap.enabled=false;sun.castShadow=false;
  for(const mesh of [far,near]){const r=mesh.userData.gpuTree,box=new G.Box3();for(const s of rows){const p=treeSphere(s.placement,r.baseSphere);box.union(new G.Sphere(new G.Vector3(...p.slice(0,3)),p[3]).getBoundingBox(new G.Box3()));}mesh.boundingSphere=box.getBoundingSphere(new G.Sphere());mesh.frustumCulled=true;r.dirty=true;}
  updateGpuTrees(camera,sun);renderer.render(scene,camera);const before=gpuTreeReport().dispatches;
  camera.position.x+=.1;camera.updateMatrixWorld();updateGpuTrees(camera,sun);renderer.render(scene,camera);
  let retained=true;for(const mesh of [far,near]){const r=mesh.userData.gpuTree,eye=mesh.worldToLocal(camera.position.clone()).toArray(),ps=planes(camera,mesh),count=new Uint32Array(await renderer.getArrayBufferAsync(r.indirect))[1],tint=new Float32Array(await renderer.getArrayBufferAsync(r.attrs.procTint)),ids=new Set(Array.from({length:count},(_,i)=>tint[i*4+3]));for(const [i,s] of rows.entries())if((r.sprite?s.weight<1:s.weight>0)&&treeSphereVisible(treeSphere(s.placement,r.baseSphere),eye,ps,90)&&!ids.has(i))retained=false;}
  tests.push({pass:retained&&gpuTreeReport().dispatches===before,text:'Guarded result: all exact visible trees retained, no new dispatch after 0.1 m movement'});
  const saved=camera.position.clone(),savedQ=camera.quaternion.clone();camera.position.set(500,5,0);camera.lookAt(900,5,0);camera.updateMatrixWorld();const skips=gpuTreeReport().coarseSkips;updateGpuTrees(camera,sun);renderer.render(scene,camera);tests.push({pass:gpuTreeReport().coarseSkips===skips+2,text:'Fully off-camera batches: both excluded before compute'});
  camera.position.copy(saved);camera.quaternion.copy(savedQ);camera.updateMatrixWorld();updateGpuTrees(camera,sun);renderer.render(scene,camera);
  await renderer.backend.device.queue.onSubmittedWorkDone();await new Promise(r=>setTimeout(r,200));
  const report=gpuTreeReport(),pass=tests.every(t=>t.pass)&&!errors.length&&!report.failures;
  result.textContent=`${pass?'PASS':'FAIL'} — production GPU tree compute + indirect draws\n${rows.length} source sites; ${report.dispatches} compact dispatches\n${tests.map(t=>(t.pass?'✓ ':'✗ ')+t.text).join('\n')}\n${errors.length} WebGPU validation errors; ${report.failures} dispatch errors${errors.length?'\n'+errors.slice(0,2).join('\n'):''}`;
  window.treeSmoke={pass,tests,errors,report};
}catch(error){result.textContent='FAIL — '+error;console.error(error);}
