// Render-side generation from the actual simulator data. CPU geometry is kept
// separately for picking, collision, road profiles and deterministic streaming.
import {G,N,gpuEnabled} from './gpu-runtime.js';
import {TILE_SIZE} from './adt.js?v=river3';
import {stageConfig,gpuWorkStopped,gpuComputeRequested} from './gpu-stage-config.js';
export const gpuComputeEnabled=gpuEnabled&&gpuComputeRequested(new URLSearchParams(location.search));
export const gpuTerrainEnabled=gpuComputeEnabled&&stageConfig.terrain;
export const gpuGrassEnabled=gpuComputeEnabled&&stageConfig.grass;
let renderer=null;
const stats={terrainTiles:0,terrainVertices:0,refinedRoadTiles:0,roadVertices:0,grassBlocks:0,grassCards:0,grassDispatches:0,computeFailures:0,referenceMaxError:null,referenceNormalError:null};
export const gpuGenerationReport=()=>({...stats});
export function bindGpuGeneration(r){renderer=r;}
let didCheck=false;const releaseInputs=(...attrs)=>{for(const a of attrs)renderer?._attributes?.delete(a);};
const failed=error=>{stats.computeFailures++;console.warn('GPU generation fallback',error);};
// Compact triangle adjacency. Each pair is the other two vertices in winding
// order; summing their crosses yields the same area-weighted normals as Three.
export function terrainAdjacency(indices,count){
  const starts=new Uint32Array(count+1);
  for(const id of indices)starts[id+1]++;
  for(let i=1;i<starts.length;i++)starts[i]+=starts[i-1];
  const cursor=starts.slice(),pairs=new Uint32Array(indices.length*2);
  for(let i=0;i<indices.length;i+=3)for(let k=0;k<3;k++){
    const a=indices[i+k],j=cursor[a]++*2;
    pairs[j]=indices[i+(k+1)%3];pairs[j+1]=indices[i+(k+2)%3];
  }
  return {starts,pairs};
}
export function generateGpuTerrain(data,root,origin){
  if(!gpuTerrainEnabled||!renderer||gpuWorkStopped(renderer)||!data?.grid||!root.userData.singleTerrainMesh)return false;
  const source=root.geometry,count=data.positions.length/3,geo=source.clone();
  // Input coordinates are the exact graded lattice and heights from the
  // production grid, including locally refined road cells and stitched fans.
  const input=new Float32Array(count*4),uv=data.meshBuffers.uv;
  for(let i=0;i<count;i++)input.set([uv[i*2],data.positions[i*3+1],uv[i*2+1],0],i*4);
  const {starts,pairs}=terrainAdjacency(data.indices,count);
  const field=new G.StorageBufferAttribute(input,4),offsets=new G.StorageBufferAttribute(starts,1),adjacency=new G.StorageBufferAttribute(pairs,2);
  const output=new G.StorageBufferAttribute(new Float32Array(data.positions),3),normal=new G.StorageBufferAttribute(new Float32Array(data.meshBuffers.normals),3);
  const a=N.storage(field,'vec4',count),b=N.storage(offsets,'uint',starts.length),c=N.storage(adjacency,'uvec2',pairs.length/2);
  const p=N.storage(output,'vec3',count),n=N.storage(normal,'vec3',count);
  const tileSize=TILE_SIZE,east=N.float(data.grid.east-origin.x),north=N.float(data.grid.north-origin.z);
  const at=i=>{const h=a.element(i);return N.vec3(east.sub(h.x.mul(tileSize)),h.y,north.sub(h.z.mul(tileSize)));};
  const job=N.Fn(()=>{
    const i=N.instanceIndex;
    N.If(i.lessThan(N.uint(count)),()=>{
      const v=at(i).toVar(),sum=N.vec3(0).toVar();
      p.element(i).assign(v);
      N.Loop({start:b.element(i),end:b.element(i.add(1)),type:'uint',condition:'<'},({i:j})=>{
        const pair=c.element(j);
        sum.addAssign(N.cross(at(pair.x).sub(v),at(pair.y).sub(v)));
      });
      n.element(i).assign(sum.normalize());
    });
  })().compute(count);
  geo.setAttribute('position',output);geo.setAttribute('normal',normal);
  const display=new G.Mesh(geo,root.material);
  display.matrixAutoUpdate=false;display.matrixWorldAutoUpdate=false;
  display.userData.gpuGeneratedTerrain=true;
  // Do not publish until dispatch has been submitted. On failure retain the
  // original CPU mesh. Buffers/compute objects follow the tile's lifecycle.
  try{renderer.compute(job);}
  catch(error){job.dispose();geo.dispose();failed(error);return false;}
  if(!didCheck&&new URLSearchParams(location.search).has('gpuDebug')){
    didCheck=true;
    Promise.all([renderer.getArrayBufferAsync(output),renderer.getArrayBufferAsync(normal)]).then(([pb,nb])=>{
      const p=new Float32Array(pb),n=new Float32Array(nb),pStride=p.length/count,nStride=n.length/count;let pe=0,ne=0;
      for(let i=0;i<count;i++)for(let axis=0;axis<3;axis++){
        pe=Math.max(pe,Math.abs(p[i*pStride+axis]-data.positions[i*3+axis]));
        ne=Math.max(ne,Math.abs(n[i*nStride+axis]-data.meshBuffers.normals[i*3+axis]));
      }
      stats.referenceMaxError=Number.isFinite(pe)?pe:-1;stats.referenceNormalError=Number.isFinite(ne)?ne:-1;
      console.info('GPU terrain reference readback:',stats.referenceMaxError,'position,',stats.referenceNormalError,'normal');
    }).catch(failed);
  }
  const hidden=new G.MeshBasicMaterial({visible:false});
  root.material=hidden;root.add(display);root.userData.renderMeshes=[display];root.userData.singleTerrainMesh=false;root.userData.gpuGeneratedTerrain=true;
  geo.addEventListener('dispose',()=>{job.dispose();releaseInputs(field,offsets,adjacency);stats.terrainTiles--;stats.terrainVertices-=count;if(data.grid.roadbed){stats.refinedRoadTiles--;stats.roadVertices-=count;}});
  stats.terrainTiles++;stats.terrainVertices+=count;if(data.grid.roadbed){stats.refinedRoadTiles++;stats.roadVertices+=count;}
  return true;
}

// Streamed grass: the expensive geographic eligibility test stays on the CPU;
// one compact record per accepted site is sent to WebGPU. Three cards per site
// are expanded, culled and compacted on the GPU with an indirect draw count.
const grassJobs=new Set();
export function buildGpuGrass(rows,geometry,reach,cards=3){
  if(!gpuGrassEnabled||!renderer||gpuWorkStopped(renderer)||!rows.length)return null;
  const count=rows.length*cards,input=new Float32Array(rows.length*12),seeds=new Uint32Array(rows.length);
  for(let i=0;i<rows.length;i++){
    const r=rows[i];input.set([r.px,r.y,r.pz,r.h,r.w,r.sx,r.sz,reach,...r.tint,0],i*12);seeds[i]=r.seed;
  }
  const sources=new G.StorageBufferAttribute(input,4),seedAttr=new G.StorageBufferAttribute(seeds,1);
  const a=N.storage(sources,'vec4',rows.length*3),seed=N.storage(seedAttr,'uint',rows.length);
  const attributes={};for(const name of ['place','shape','look','soilColor'])attributes[name]=new G.StorageInstancedBufferAttribute(count,4);
  const out=Object.fromEntries(Object.entries(attributes).map(([k,v])=>[k,N.storage(v,'vec4',count)]));
  const indirect=new G.IndirectStorageBufferAttribute(new Uint32Array([6,0,0,0,0]),1),counter=N.storage(indirect,'uint',5).toAtomic();
  const eye=N.uniform(new G.Vector3()),forward=N.uniform(new G.Vector3(0,0,-1)),right=N.uniform(new G.Vector3(1,0,0)),up=N.uniform(new G.Vector3(0,1,0)),tanX=N.uniform(1),tanY=N.uniform(1),budget=N.uniform(count,'uint');
  const reset=N.Fn(()=>{N.atomicStore(counter.element(N.uint(1)),N.uint(0));})().compute(1);
  const job=N.Fn(()=>{
    const index=N.instanceIndex;
    N.If(index.lessThan(budget),()=>{
      const i=index.mod(N.uint(rows.length)),card=index.div(N.uint(rows.length)),r=a.element(i.mul(3)),shape=a.element(i.mul(3).add(1)),tint=a.element(i.mul(3).add(2));
      const delta=r.xyz.sub(eye),d=N.dot(delta,forward),margin=N.float(4),limit=d.max(0);
      const visible=d.greaterThan(margin.negate()).and(N.dot(delta,right).abs().lessThan(limit.mul(tanX).add(margin))).and(N.dot(delta,up).abs().lessThan(limit.mul(tanY).add(margin))).and(N.dot(delta,delta).lessThan(130*130));
      N.If(visible,()=>{
        // Stable hash per site/card/channel; no cross-card state and no CPU
        // per-card loops. Golden angle offsets retain the original card scale.
        const rand=channel=>{const x=seed.element(i).bitXor(card.mul(N.uint(0x9e3779b9))).bitXor(N.uint(channel*0x85ebca6b>>>0)).toVar();x.assign(x.bitXor(x.shiftRight(16)).mul(N.uint(0x7feb352d)));x.assign(x.bitXor(x.shiftRight(15)).mul(N.uint(0x846ca68b)));return x.bitXor(x.shiftRight(16)).shiftRight(8).toFloat().div(16777216);};
        const angle=rand(1).mul(Math.PI*2).add(card.toFloat().mul(2.39996)).add(rand(2).mul(.39)),c=angle.cos(),s=angle.sin();
        const offset=N.select(card.equal(0),N.float(0),rand(3).mul(.3).add(.38)).mul(shape.x),dx=s.negate().mul(offset),dz=c.mul(offset);
        const tall=r.w.mul(N.select(card.equal(0),N.float(1),rand(4).mul(.53).add(.52))),wide=shape.x.mul(rand(5).mul(.38).add(.69)),lean=rand(6).sub(.44).mul(.58).mul(tall);
        const k=N.atomicAdd(counter.element(N.uint(1)),N.uint(1)).toVar();
        out.place.element(k).assign(N.vec4(r.x.add(dx),r.y.add(shape.y.mul(dx)).add(shape.z.mul(dz)),r.z.add(dz),angle));
        out.shape.element(k).assign(N.vec4(wide,tall,lean,shape.y.mul(c).add(shape.z.mul(s)).mul(wide)));
        out.look.element(k).assign(N.vec4(rand(7).mul(.48).add(.64),rand(8).mul(.09).add(.04),rand(9).mul(8).floor(),index.toFloat().div(count)));
        out.soilColor.element(k).assign(N.vec4(tint.xyz,shape.w.div(255)));
      });
    });
  })().compute(count);
  for(const [name,attr] of Object.entries(attributes))geometry.setAttribute(name,attr);
  geometry.setIndirect(indirect);
  const record={geometry,count,eye,forward,right,up,tanX,tanY,budget,reset,job,mesh:null,last:0,initialized:false};
  grassJobs.add(record);stats.grassBlocks++;stats.grassCards+=count;
  geometry.addEventListener('dispose',()=>{grassJobs.delete(record);stats.grassBlocks--;stats.grassCards-=count;reset.dispose();job.dispose();releaseInputs(sources,seedAttr,indirect);});
  return record;
}
export function attachGpuGrass(record,mesh){if(record)record.mesh=mesh;}
export function updateGpuGrass(camera,origin,now){
  if(!renderer||gpuWorkStopped(renderer)||!grassJobs.size)return;
  camera.updateMatrixWorld();const v=camera.matrixWorld.elements,jobs=[];
  for(const r of grassJobs){
    if(!r.mesh?.visible||!r.mesh?.parent)continue;
    const px=(camera.position.x+origin.x)*.9144,py=camera.position.y*.9144,pz=(camera.position.z+origin.z)*.9144;
    const changed=!r.initialized||Math.hypot(px-r.eye.value.x,py-r.eye.value.y,pz-r.eye.value.z)>1.0||r.forward.value.dot(new G.Vector3(-v[8],-v[9],-v[10]))<.997||r.budget.value!==r.geometry.instanceCount;
    if(r.initialized&&(!changed||now-r.last<100))continue;
    r.eye.value.set(px,py,pz);r.forward.value.set(-v[8],-v[9],-v[10]);r.right.value.set(v[0],v[1],v[2]);r.up.value.set(v[4],v[5],v[6]);r.tanY.value=Math.tan(camera.fov*Math.PI/360)*1.12;r.tanX.value=r.tanY.value*camera.aspect;r.budget.value=Math.min(r.count,r.geometry.instanceCount);r.last=now;r.initialized=true;jobs.push(r.reset,r.job);
  }
  if(jobs.length){try{renderer.compute(jobs);stats.grassDispatches+=jobs.length/2;}catch(error){failed(error);}}
}
