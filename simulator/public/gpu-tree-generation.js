// Native TreeGen instance placement and visibility. Source sites are the same
// geospatially accepted trees used by the CPU forest; no random replacement of
// mapped trees, canopy heights, species or roadway exclusions.
import {G,N,gpuEnabled} from './gpu-runtime.js';
import {gpuComputeEnabled} from './gpu-generation.js';
import {stageConfig,gpuWorkStopped} from './gpu-stage-config.js';
export const gpuTreesEnabled=gpuEnabled&&gpuComputeEnabled&&stageConfig.trees;
let renderer=null;
const records=new Set();
const totals={dispatches:0,uploads:0,uploadedSites:0,failures:0,coarseSkips:0,reusedBatches:0};
let debugSample=null,debugDue=0,debugPending=false;
export function bindGpuTrees(r){renderer=r;}
export function gpuTreeRendererReady(){return gpuTreesEnabled&&!!renderer&&!gpuWorkStopped(renderer);}
export function gpuTreeReport(){let far=0,near=0,farBatches=0,nearBatches=0;for(const r of records){if(!r.mesh.visible)continue;if(r.sprite){far+=r.mesh.count;farBatches++;}else{near+=r.mesh.count;nearBatches++;}}return {enabled:gpuTreeRendererReady(),farBatches,nearBatches,farCandidates:far,nearCandidates:near,...totals,sample:debugSample};}
// x,y,z, yaw, x/y/z scale. Old callers/tests can supply their existing matrix.
export function treePlacement(site){
  if(site.placement)return site.placement;
  const e=site.matrix.elements;
  return [e[12],e[13],e[14],Math.atan2(e[8],e[10]),Math.hypot(e[0],e[1],e[2]),Math.hypot(e[4],e[5],e[6]),Math.hypot(e[8],e[9],e[10])];
}
export function treeSphere(placement,base){
  const [x,y,z,yaw,sx,sy,sz]=placement,c=Math.cos(yaw),s=Math.sin(yaw),bx=base.center.x*sx,bz=base.center.z*sz;
  return [x+c*bx+s*bz,y+base.center.y*sy,z-s*bx+c*bz,base.radius*Math.max(sx,sy,sz)];
}
// Packed per-site source: position+heading, non-uniform shape+LOD weight,
// tint+source ID. The compute pass expands the visible sites into render data.
export function packTreeSource(array,index,site,weight){
  const [x,y,z,yaw,sx,sy,sz]=treePlacement(site),t=site.tint;
  array.set([x,y,z,yaw,sx,sy,sz,weight,t.r,t.g,t.b,index],index*12);
}
// Reference predicate used by tests and the independent browser smoke test.
export function treeSphereVisible(sphere,eye,planes,range=Infinity,shadowPlanes=null){
  if(Math.hypot(sphere[0]-eye[0],sphere[2]-eye[2])>range+sphere[3])return false;
  const inside=ps=>ps.every(p=>p[0]*sphere[0]+p[1]*sphere[1]+p[2]*sphere[2]+p[3]>=-sphere[3]);
  return inside(planes)||!!shadowPlanes&&inside(shadowPlanes);
}
function cloneIndexedGeometry(base,capacity){
  const geo=new G.InstancedBufferGeometry();
  for(const [name,attr] of Object.entries(base.attributes))geo.setAttribute(name,attr.clone());
  geo.setIndex(base.index.clone());for(const group of base.groups)geo.addGroup(group.start,group.count,group.materialIndex);
  geo.instanceCount=capacity;geo.boundingBox=base.boundingBox?.clone()??null;geo.boundingSphere=base.boundingSphere?.clone()??null;
  return geo;
}
export function createGpuTreeMesh(base,material,capacity,sprite,band){
  if(!gpuTreeRendererReady())throw Error('GPU tree renderer is not bound');
  if(!base.boundingSphere)base.computeBoundingSphere();
  const geometry=cloneIndexedGeometry(base,capacity),baseSphere=base.boundingSphere.clone();
  const source=new G.StorageBufferAttribute(new Float32Array(capacity*12),4).setUsage(G.DynamicDrawUsage),input=N.storage(source,'vec4',capacity*3);
  const attrs={procRoot:new G.StorageInstancedBufferAttribute(capacity,4),procAxes:new G.StorageInstancedBufferAttribute(capacity,4),procTint:new G.StorageInstancedBufferAttribute(capacity,4)};
  for(const [name,attr] of Object.entries(attrs))geometry.setAttribute(name,attr);
  const out=Object.fromEntries(Object.entries(attrs).map(([name,attr])=>[name,N.storage(attr,'vec4',capacity)]));
  const indirect=new G.IndirectStorageBufferAttribute(new Uint32Array([base.index.count,0,0,0,0]),1),counter=N.storage(indirect,'uint',5).toAtomic();
  geometry.setIndirect(indirect);
  const count=N.uniform(0,'uint'),eye=N.uniform(new G.Vector3()),range=N.uniform(1650),shadowOn=N.uniform(false,'bool');
  const planes=Array.from({length:6},()=>N.uniform(new G.Vector4())),shadowPlanes=Array.from({length:6},()=>N.uniform(new G.Vector4()));
  const reset=N.Fn(()=>{N.atomicStore(counter.element(N.uint(1)),N.uint(0));})().compute(1);
  const job=N.Fn(()=>{
    const i=N.instanceIndex;
    N.If(i.lessThan(count),()=>{
      const p=input.element(i.mul(3)),shape=input.element(i.mul(3).add(1)),tint=input.element(i.mul(3).add(2));
      const c=p.w.cos().toVar(),s=p.w.sin().toVar(),x=shape.x.mul(baseSphere.center.x),z=shape.z.mul(baseSphere.center.z);
      const center=N.vec3(p.x.add(c.mul(x)).add(s.mul(z)),p.y.add(shape.y.mul(baseSphere.center.y)),p.z.sub(s.mul(x)).add(c.mul(z))).toVar();
      const radius=N.max(shape.x,N.max(shape.y,shape.z)).mul(baseSphere.radius).toVar();
      // All planes are in the batch's metre-space. Spheres are conservative
      // for yaw, crown spread and non-uniform scaling, including billboards.
      const sphere=N.vec4(center,1),inside=ps=>ps.reduce((pass,plane)=>pass.and(N.dot(sphere,plane).greaterThanEqual(radius.negate())),N.bool(true));
      const active=sprite?shape.w.lessThan(1):shape.w.greaterThan(0);
      const close=N.length(center.xz.sub(eye.xz)).lessThanEqual(range.add(radius));
      const visible=inside(planes).or(shadowOn.and(inside(shadowPlanes)));
      N.If(active.and(close).and(visible),()=>{
        const k=N.atomicAdd(counter.element(N.uint(1)),N.uint(1)).toVar();
        out.procRoot.element(k).assign(N.vec4(p.xyz,shape.w));
        // Precompute the yaw/scale basis once per retained tree. The vertex
        // shader applies this to the actual high-detail or billboard mesh.
        out.procAxes.element(k).assign(N.vec4(c.mul(shape.x),s.mul(shape.x),shape.y,shape.z.div(shape.x.max(.00001))));
        out.procTint.element(k).assign(tint);
      });
    });
  })().compute(capacity);
  const mesh=new G.Mesh(geometry,material);mesh.count=0;mesh.frustumCulled=false;mesh.raycast=()=>{};
  const record={mesh,capacity,sprite,band,source,attrs,indirect,baseSphere,count,eye,range,shadowOn,planes,shadowPlanes,reset,job,dirty:true,lastCount:-1,lastRange:-1,lastClip:new G.Matrix4(),lastShadow:new G.Matrix4(),lastView:new G.Matrix4(),lastShadowView:new G.Matrix4(),lastProjection:new G.Matrix4(),lastShadowProjection:new G.Matrix4(),lastWorld:new G.Matrix4(),lastShadowOn:false,coarseVisible:true,initialized:false};
  Object.defineProperty(mesh.userData,'gpuTree',{value:record,enumerable:false});records.add(record);
  let disposed=false;
  mesh.dispose=()=>{if(disposed)return;disposed=true;mesh.dispatchEvent({type:'dispose'});geometry.dispose();};
  geometry.addEventListener('dispose',()=>{records.delete(record);reset.dispose();job.dispose();for(const a of [source,indirect])renderer?._attributes?.delete(a);});
  return mesh;
}
export function writeGpuTreeSite(mesh,index,site,weight){packTreeSource(mesh.userData.gpuTree.source.array,index,site,weight);}
export function writeGpuTreeWeight(mesh,index,weight){mesh.userData.gpuTree.source.array[index*12+7]=weight;}
export function markGpuTreeSites(mesh,start,count){if(count<=0)return;const r=mesh.userData.gpuTree;r.source.addUpdateRange(start*12,count*12);r.dirty=true;totals.uploadedSites+=count;}
export function commitGpuTreeSites(mesh){const r=mesh.userData.gpuTree;if(!r.source.updateRanges.length)return;
  // Coalesce adjacent records, then use a single whole-buffer write if sparse
  // changes become too fragmented. No CPU render transforms are uploaded.
  const ranges=r.source.updateRanges.sort((a,b)=>a.start-b.start);let length=0;
  for(const a of ranges){const p=ranges[length-1];if(p&&a.start<=p.start+p.count)p.count=Math.max(p.start+p.count,a.start+a.count)-p.start;else ranges[length++]=a;}
  ranges.length=length;if(length>16){const last=ranges[length-1],first=ranges[0];first.count=last.start+last.count-first.start;ranges.length=1;}
  r.source.needsUpdate=true;r.dirty=true;totals.uploads++;
}
function setPlanes(uniforms,frustum,margin=0){for(let i=0;i<6;i++){const p=frustum.planes[i];uniforms[i].value.set(p.normal.x,p.normal.y,p.normal.z,p.constant+margin);}}
// Test the rigid camera's translation and all three axes. Small changes reuse a
// guarded result without doing hundreds of tiny dispatches for camera bob.
function closeView(a,b,move,cosAngle){const x=a.elements,y=b.elements;
  if((x[12]-y[12])**2+(x[13]-y[13])**2+(x[14]-y[14])**2>move*move)return false;
  for(const i of [0,4,8])if(x[i]*y[i]+x[i+1]*y[i+1]+x[i+2]*y[i+2]<cosAngle)return false;
  return true;
}
let scratch=null;
export function updateGpuTrees(camera,shadowLight=null,now=performance.now(),{exact=false}={}){
  if(!renderer||gpuWorkStopped(renderer)||!records.size)return;
  scratch??={clip:new G.Matrix4(),shadowClip:new G.Matrix4(),mainVP:new G.Matrix4(),shadowVP:new G.Matrix4(),projection:new G.Matrix4(),inverse:new G.Matrix4(),eye:new G.Vector3(),worldEye:new G.Vector3(),frustum:new G.Frustum(),lightFrustum:new G.Frustum()};
  const q=scratch,jobs=[];camera.updateMatrixWorld();camera.getWorldPosition(q.worldEye);q.mainVP.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
  const shadows=!!(renderer.shadowMap.enabled&&shadowLight?.castShadow&&shadowLight.shadow?.camera);
  if(shadows){shadowLight.updateMatrixWorld();shadowLight.target.updateMatrixWorld();shadowLight.shadow.updateMatrices(shadowLight);const c=shadowLight.shadow.camera;c.updateMatrixWorld();q.shadowVP.multiplyMatrices(c.projectionMatrix,c.matrixWorldInverse);}
  for(const r of records){
    const {mesh}=r;if(!mesh.visible||!mesh.parent||!mesh.count)continue;
    mesh.updateWorldMatrix(true,false);q.clip.multiplyMatrices(q.mainVP,mesh.matrixWorld);
    const useShadow=shadows&&mesh.castShadow;if(useShadow)q.shadowClip.multiplyMatrices(q.shadowVP,mesh.matrixWorld);
    const reach=Number(r.band?.value?.w??r.band?.[3]??1650),sc=useShadow?shadowLight.shadow.camera:null;
    // The CPU only rejects a complete bounded batch, not individual trees.
    // Three's frustum culling also skips that batch's render submission.
    if(!exact&&mesh.boundingSphere&&mesh.frustumCulled){
      q.frustum.setFromProjectionMatrix(q.clip,camera.coordinateSystem,camera.reversedDepth);
      if(useShadow)q.lightFrustum.setFromProjectionMatrix(q.shadowClip,sc.coordinateSystem,sc.reversedDepth);
      if(!q.frustum.intersectsSphere(mesh.boundingSphere)&&(!useShadow||!q.lightFrustum.intersectsSphere(mesh.boundingSphere))){r.coarseVisible=false;totals.coarseSkips++;continue;}
    }
    const unchangedView=exact?r.lastClip.equals(q.clip):r.lastProjection.equals(camera.projectionMatrix)&&r.lastWorld.equals(mesh.matrixWorld)&&closeView(r.lastView,camera.matrixWorld,.75,.99985);
    const unchangedShadow=!useShadow||(exact?r.lastShadow.equals(q.shadowClip):r.lastShadowProjection.equals(sc.projectionMatrix)&&closeView(r.lastShadowView,sc.matrixWorld,.75,.9999995));
    if(r.coarseVisible&&r.initialized&&!r.dirty&&r.lastCount===mesh.count&&r.lastRange===reach&&r.lastShadowOn===useShadow&&unchangedView&&unchangedShadow){totals.reusedBatches++;continue;}
    r.coarseVisible=true;r.count.value=mesh.count;r.range.value=reach+(exact?0:2);r.shadowOn.value=useShadow;
    q.inverse.copy(mesh.matrixWorld).invert();r.eye.value.copy(q.worldEye).applyMatrix4(q.inverse);
    // Widen the perspective frustum by 8% and pad its planes by 2 metres;
    // this accounts for the translation/rotation thresholds above.
    if(!exact&&camera.isPerspectiveCamera){q.projection.copy(camera.projectionMatrix);q.projection.elements[0]/=1.08;q.projection.elements[5]/=1.08;q.clip.multiplyMatrices(q.projection,camera.matrixWorldInverse).multiply(mesh.matrixWorld);}
    q.frustum.setFromProjectionMatrix(q.clip,camera.coordinateSystem,camera.reversedDepth);setPlanes(r.planes,q.frustum,exact?0:2);
    if(useShadow){q.frustum.setFromProjectionMatrix(q.shadowClip,sc.coordinateSystem,sc.reversedDepth);setPlanes(r.shadowPlanes,q.frustum,exact?0:4);r.lastShadow.copy(q.shadowClip);r.lastShadowView.copy(sc.matrixWorld);r.lastShadowProjection.copy(sc.projectionMatrix);}
    r.lastClip.copy(q.clip);r.lastView.copy(camera.matrixWorld);r.lastProjection.copy(camera.projectionMatrix);r.lastWorld.copy(mesh.matrixWorld);r.lastShadowOn=useShadow;r.lastCount=mesh.count;r.lastRange=reach;r.initialized=true;r.dirty=false;
    jobs.push(r.reset,r.job);
  }
  if(jobs.length)try{renderer.compute(jobs);totals.dispatches+=jobs.length/2;}catch(e){totals.failures++;console.error('GPU tree dispatch failed; use ?gpuTrees=off for CPU forest comparison',e);}
  // Diagnostic-only asynchronous readback, not required for drawing or culling.
  if(new URLSearchParams(location.search).has('gpuDebug')&&now>=debugDue&&!debugPending&&records.size){debugDue=now+8000;debugPending=true;sampleGpuTreeCounts(8).then(s=>{debugSample=s;}).catch(e=>console.warn('Tree diagnostic readback',e)).finally(()=>{debugPending=false;});}
}
export async function sampleGpuTreeCounts(limit=Infinity){
  const chosen=[...records].filter(r=>r.initialized&&r.coarseVisible&&r.mesh.visible&&r.mesh.count).slice(0,limit);
  const counts=await Promise.all(chosen.map(async r=>({candidates:r.lastCount,visible:new Uint32Array(await renderer.getArrayBufferAsync(r.indirect))[1],sprite:r.sprite})));
  return counts.reduce((s,r)=>({batches:s.batches+1,candidates:s.candidates+r.candidates,visible:s.visible+r.visible,far:s.far+(r.sprite?r.visible:0),near:s.near+(r.sprite?0:r.visible)}),{batches:0,candidates:0,visible:0,far:0,near:0});
}
