import {gpuEnabled} from './gpu-runtime.js';
import {treePlacement,treeSphere,writeGpuTreeSite,writeGpuTreeWeight,markGpuTreeSites,commitGpuTreeSites} from './gpu-tree-generation.js';
import * as T from './vendor/three.module.js?v=0.1.0-alpha.3-outland';

// Adapted from ProcThreeTree 2.26.0 src/forest/distance.js and render.js.
// Copyright (c) 2026 SamG-Coder and contributors, MIT (assets/proctree/LICENSE).
// The original renderer's model-wide far buffer, hierarchical spatial lookup,
// screen-size priority and compact near buffer are retained. The streaming
// adapter owns only instances; the existing WOW Bike bake cache owns assets.
export const forestProfiles=Object.freeze({mobile:8,low:32,medium:80,high:160,epic:320});
export const FOREST_CELL=1536,FOREST_NEAR=150,FOREST_BLEND_START=135,FOREST_BLEND_MS=420;
export const FOREST_DETAIL=Object.freeze({high:0,medium:1,low:2});
export const forestDistance=value=>Number.isFinite(Number(value))?T.MathUtils.clamp(Number(value),25,500):FOREST_NEAR;
export function forestMeshWeight(distance,limit=FOREST_NEAR){
  const start=limit*.9;
  const t=T.MathUtils.clamp((distance-start)/(limit-start),0,1);
  return 1-t*t*(3-2*t);
}
export const forestBudget=value=>value==='distance'||value===Infinity?Infinity:Math.max(0,Math.min(512,Math.trunc(value)||0));
// Preserve the old saved preset values, but budget real submitted triangles.
export function forestTriangleBudget(value){
  const n=forestBudget(value);
  return n===Infinity?1200000:n*2000;
}
const DISTANCE_PROMOTIONS_PER_UPDATE=128;
const capacityFor=n=>2**Math.ceil(Math.log2(Math.max(1,n)));
// Placement coordinates are deterministic within each model/cell batch.
const placementKey=site=>`${site.x}/${site.z}/${site.placement?.[1]??site.matrix.elements[13]}`;
export function buildSpatialIndex(spheres, count, box) {
  if (count <= 64) return null
  const spanX = box.max.x - box.min.x
  const spanZ = box.max.z - box.min.z
  if (spanX <= 0 || spanZ <= 0) return null
  const divisions = Math.min(32, Math.max(2, Math.ceil(Math.sqrt(count / 40))))
  const buckets = Array.from({ length: divisions * divisions }, () => [])
  const invX = divisions / spanX
  const invZ = divisions / spanZ
  for (let id = 0; id < count; id++) {
    const cx = Math.min(divisions - 1, Math.max(0, Math.floor((spheres[4 * id] - box.min.x) * invX)))
    const cz = Math.min(divisions - 1, Math.max(0, Math.floor((spheres[4 * id + 2] - box.min.z) * invZ)))
    buckets[cz * divisions + cx].push(id)
  }
  const ids = new Uint32Array(count)
  const cells = []
  const chunkDiv = divisions > 4 ? Math.ceil(divisions / 4) : 1
  const chunkBuckets = chunkDiv > 1 ? Array.from({ length: chunkDiv * chunkDiv }, () => []) : null
  let cursor = 0
  for (let cz = 0; cz < divisions; cz++) {
    for (let cx = 0; cx < divisions; cx++) {
      const list = buckets[cz * divisions + cx]
      if (!list.length) continue
      const start = cursor
      const cellBox = new T.Box3()
      let maxRadius = 0
      const p = new T.Vector3()
      for (const id of list) {
        ids[cursor++] = id
        const i = id * 4
        p.set(spheres[i], spheres[i + 1], spheres[i + 2])
        const r = spheres[i + 3]
        if (r > maxRadius) maxRadius = r
        cellBox.expandByPoint(p)
      }
      cellBox.expandByScalar(maxRadius)
      const cellIndex = cells.length
      cells.push({ box: cellBox, maxRadius, start, end: cursor })
      if (chunkBuckets) {
        const kx = cx >> 2
        const kz = cz >> 2
        chunkBuckets[kz * chunkDiv + kx].push(cellIndex)
      }
    }
  }
  let chunks = null
  if (chunkBuckets) {
    chunks = []
    for (const list of chunkBuckets) {
      if (!list.length) continue
      const chunkBox = new T.Box3()
      let maxRadius = 0
      for (const ci of list) {
        chunkBox.union(cells[ci].box)
        if (cells[ci].maxRadius > maxRadius) maxRadius = cells[ci].maxRadius
      }
      chunks.push({ box: chunkBox, maxRadius, cells: list })
    }
  }
  return { ids, cells, chunks }
}

// Conservative horizontal range query; the shadow selector retains its exact
// sphere/volume test. It never uses the rider camera to cull shadow casters.
export function spatialRangeIds(spatial,spheres,count,x,z,reach){
  if(!spatial)return null;
  const overlaps=(box)=>Math.max(box.min.x-x,0,x-box.max.x)**2+Math.max(box.min.z-z,0,z-box.max.z)**2<=reach*reach;
  const ids=[];
  const test=cell=>{if(overlaps(cell.box))for(let i=cell.start;i<cell.end;i++)ids.push(spatial.ids[i]);};
  if(spatial.chunks){for(const chunk of spatial.chunks)if(overlaps(chunk.box))for(const ci of chunk.cells)test(spatial.cells[ci]);}
  else for(const cell of spatial.cells)test(cell);
  return ids;
}

function queueColourRanges(colour, dirty) {
  // The renderer clears pending ranges after upload. A culled batch can
  // accumulate several camera updates before the next GPU submission.
  for (const id of dirty) colour.addUpdateRange(id * colour.itemSize, colour.itemSize)
  const ranges = colour.updateRanges
  ranges.sort((a, b) => a.start - b.start)
  let count = 0
  for (const range of ranges) {
    const last = ranges[count - 1]
    if (last && range.start <= last.start + last.count)
      last.count = Math.max(last.count, range.start + range.count - last.start)
    else ranges[count++] = range
  }
  ranges.length = count
  if (count > 16) {
    const end = ranges[count - 1]
    ranges[0].count = end.start + end.count - ranges[0].start
    ranges.length = 1
  }
}



// Each managed batch gets one private float attribute, but shares the baked
// vertex/index buffers. This is cheaper than cloning its base geometry.
const wrapperOwners=new WeakMap(),baseUsers=new WeakMap();
function fadeGeometry(base,capacity,sprite){
  // WebGPU accesses cached attribute bindings during geometry disposal. Give its wrappers private buffers rather than deleting shared bindings before disposal.
  if(gpuEnabled){const g=base.clone();g.setAttribute('procMeshWeight',new T.InstancedBufferAttribute(new Float32Array(capacity),1).setUsage(T.DynamicDrawUsage));if(sprite)g.setAttribute('procPivot',new T.InstancedBufferAttribute(new Float32Array(capacity*4),4).setUsage(T.DynamicDrawUsage));wrapperOwners.set(g,{base,sprite,owned:true});return g;}
  const g=new T.BufferGeometry();
  for(const [name,a] of Object.entries(base.attributes))g.setAttribute(name,a);
  g.setIndex(base.index);for(const group of base.groups)g.addGroup(group.start,group.count,group.materialIndex);
  g.boundingBox=base.boundingBox;g.boundingSphere=base.boundingSphere;
  g.setAttribute('procMeshWeight',new T.InstancedBufferAttribute(new Float32Array(capacity),1).setUsage(T.DynamicDrawUsage));
  wrapperOwners.set(g,{base,sprite});baseUsers.set(base,(baseUsers.get(base)??0)+1);
  return g;
}
function releaseFadeGeometry(g){
  const owner=wrapperOwners.get(g);if(!owner)return;if(owner.owned){wrapperOwners.delete(g);g.dispose();return;}const users=(baseUsers.get(owner.base)??1)-1;
  wrapperOwners.delete(g);if(users)baseUsers.set(owner.base,users);else baseUsers.delete(owner.base);
  // Last near wrapper frees GPU copies; the base retains CPU arrays and can
  // be promoted again later. The shadow plane may still be in use elsewhere.
  if(users||owner.sprite){for(const name of Object.keys(g.attributes))if(name!=='procMeshWeight')g.deleteAttribute(name);g.setIndex(null);}
  g.dispose();
}

// Shared adaptive batches by model and coarse world cell, not data tile.
// This also limits shadow/source bounds without fragmenting every tile.
export function streamingForest(root,makeBatch,{budget=80,distance=FOREST_NEAR,detail="medium",triangleMode=false,hdLimit=Infinity}={}){
  budget=forestBudget(budget);
  let nearLimit=forestDistance(distance),detailLOD=FOREST_DETAIL[detail]??1,settingsDirty=false;
  const batches=new Map(),eye=new T.Vector3(),clip=new T.Matrix4(),previous=new T.Matrix4(),frustum=new T.Frustum(),sphere=new T.Sphere();
  let dirty=true,nextSelection=0,lastX=Infinity,lastZ=Infinity,nearTrees=0,selectionMs=0,uploads=0;
  let previousBudget=budget,lastAdvance=null,desired=[],transitioning=false,hasSelected=false,nearTriangles=0;
  let hdRecords=new Set(),lastTrim=0;
  const triangleLimit=()=>triangleMode?forestTriangleBudget(budget):Infinity;
  const countLimit=()=>triangleMode?Infinity:budget;
  const cost=batch=>batch.rec.spec.triangles?.[detailLOD]??batch.rec.spec.triangles?.[0]??(batch.near?.geometry.index?.count??batch.near?.geometry.attributes.position.count??0)/3;
  const localEye=new T.Vector3(),inverseWorld=new T.Matrix4(),scale=new T.Vector3();
  const actualCost=batch=>{const g=batch.rec.models?.[batch.rec.models.length===1?0:detailLOD];return g?(g.index?.count??g.attributes.position.count)/3:Math.max(1,cost(batch));};
  const dropMesh=m=>{if(m){m.visible=false;m.count=0;m.removeFromParent();m.dispose();releaseFadeGeometry(m.geometry);}};
  function attach(groups){
    const members=new Map();
    for(const group of groups){
      const {rec,shrub,onlySprite,sites}=group;
      for(const site of sites){
        const key=[rec.spec.key,shrub,Math.floor(site.x/FOREST_CELL),Math.floor(site.z/FOREST_CELL)].join('/');
        let batch=batches.get(key);
        if(!batch){batch={rec,shrub,members:new Set(),sites:[],dirty:true,active:[],weights:new Map(),targets:new Map(),phaseDirty:new Set(),coloursDirty:false};batches.set(key,batch);}
        site.eligible=!onlySprite;
        batch.members.add(site);batch.dirty=true;dirty=true;
        if(!members.has(batch))members.set(batch,[]);
        members.get(batch).push(site);
      }
    }
    let disposed=false;
    return {
      tintChanged(){if(!disposed)for(const batch of members.keys())batch.coloursDirty=true;},
      dispose(){if(disposed)return;disposed=true;for(const [batch,sites] of members){
        for(const site of sites)batch.members.delete(site);
        batch.dirty=true;
      }dirty=true;}
    };
  }
  function ensure(batch,lod,count){
    const key=lod===3?'far':'near';
    let mesh=batch[key];
    const capacity=mesh?.userData.gpuTree?.capacity??mesh?.instanceMatrix?.count??0;
    if(mesh&&mesh.userData.forestLOD===lod&&capacity>=count&&capacity<=Math.max(32,capacityFor(count)*4))return mesh;
    dropMesh(mesh);
    // Capacity grows geometrically; later tile changes reuse the existing GPU buffer.
    mesh=makeBatch(root,batch.rec,lod,{length:capacityFor(count)},batch.shrub,true,null,false,true);
    mesh.userData.forestLOD=lod;
    if(!mesh.userData.gpuTree){
      mesh.geometry=fadeGeometry(mesh.geometry,mesh.instanceMatrix.count,lod===3);
      mesh.instanceColor=new T.InstancedBufferAttribute(new Float32Array(mesh.instanceMatrix.count*3),3).setUsage(T.DynamicDrawUsage);
    }
    // Instanced vertex buffers change, but these batch transforms never do.
    mesh.updateWorldMatrix(true,false);mesh.matrixAutoUpdate=false;mesh.matrixWorldAutoUpdate=false;
    batch[key]=mesh;
    return mesh;
  }
  function upload(attr,count){
    attr.clearUpdateRanges();attr.addUpdateRange(0,count*attr.itemSize);attr.needsUpdate=true;uploads++;
  }
  function rebuild(batch){
    batch.dirty=false;
    // Keep ongoing fades for unchanged placements when a neighbouring tile
    // is attached or evicted. IDs in the compact buffers may shift.
    const previousWeights=new Map([...batch.weights].map(([id,value])=>[placementKey(batch.sites[id]),value]));
    batch.sites=[...batch.members];
    if(!batch.sites.length)return false;
    const {sites}=batch,far=ensure(batch,3,sites.length),phase=far.geometry.attributes.procMeshWeight;
    far.count=sites.length;far.visible=true;
    far.userData.treeCasters.fill(1,0,sites.length);
    batch.active=[];batch.weights=new Map();batch.targets=new Map();batch.phaseDirty.clear();
    if(batch.near){batch.near.count=0;batch.near.visible=false;}
    if(!far.geometry.boundingSphere)far.geometry.computeBoundingSphere();
    batch.spheres=new Float32Array(sites.length*4);
    batch.bounds=new T.Box3();batch.maxRadius=0;batch.eligible=0;
    for(const [i,site] of sites.entries()){
      const weight=site.eligible?previousWeights.get(placementKey(site))??0:0;
      if(weight>0)batch.weights.set(i,weight);
      if(far.userData.gpuTree){writeGpuTreeSite(far,i,site,weight);const s=treeSphere(treePlacement(site),far.userData.gpuTree.baseSphere);sphere.center.set(s[0],s[1],s[2]);sphere.radius=s[3];}
      else{far.setMatrixAt(i,site.matrix);far.setColorAt(i,site.tint);if(gpuEnabled){const e=site.matrix.elements;far.geometry.attributes.procPivot.setXYZW(i,e[12],e[13],e[14],Math.atan2(e[8],e[10]));}phase.setX(i,weight);sphere.copy(far.geometry.boundingSphere).applyMatrix4(site.matrix);}
      if(site.eligible)batch.eligible++;
      sphere.center.toArray(batch.spheres,4*i);batch.spheres[4*i+3]=sphere.radius;
      batch.bounds.expandByPoint(sphere.center);batch.maxRadius=Math.max(batch.maxRadius,sphere.radius);
    }
    // Billboard planes rotate in the vertex shader: the enclosing sphere is
    // conservative for all orientations, so it is safe for camera/light culling.
    batch.bounds.expandByScalar(batch.maxRadius);
    far.boundingBox=batch.bounds;far.boundingSphere=batch.bounds.getBoundingSphere(new T.Sphere());
    if(far.userData.gpuTree)far.frustumCulled=true;
    batch.spatial=buildSpatialIndex(batch.spheres,sites.length,batch.bounds);
    far.userData.shadowRangeIds=(position,reach)=>{
      inverseWorld.copy(far.matrixWorld).invert();localEye.copy(position).applyMatrix4(inverseWorld);
      scale.setFromMatrixScale(far.matrixWorld);
      return spatialRangeIds(batch.spatial,batch.spheres,sites.length,localEye.x,localEye.z,reach/Math.max(.00001,Math.min(scale.x,scale.z)));
    };
    if(far.userData.gpuTree){markGpuTreeSites(far,0,far.count);commitGpuTreeSites(far);uploads++;}
    else{upload(far.instanceMatrix,far.count);upload(far.instanceColor,far.count);upload(phase,far.count);if(gpuEnabled)upload(far.geometry.attributes.procPivot,far.count);}
    batch.coloursDirty=false;
    return true;
  }
  function weightAt(batch,id,value){
    if(value===0)batch.weights.delete(id);else batch.weights.set(id,value);
    batch.phaseDirty.add(id);
  }
  function syncVisuals(batch){
    const {far,sites,active,weights,phaseDirty}=batch;
    if(!weights.size&&!active.length&&!phaseDirty.size&&!batch.coloursDirty)return;
    const indices=[...weights.keys()].sort((a,b)=>a-b);
    const changed=indices.length!==active.length||indices.some((v,i)=>v!==active[i])||(indices.length>0&&batch.near?.userData.forestLOD!==detailLOD);
    if(!changed&&!phaseDirty.size&&!batch.coloursDirty)return;
    if(far.userData.gpuTree){
      if(batch.coloursDirty){for(const [i,site] of sites.entries())writeGpuTreeSite(far,i,site,weights.get(i)??0);markGpuTreeSites(far,0,sites.length);}
      else for(const id of phaseDirty){writeGpuTreeWeight(far,id,weights.get(id)??0);markGpuTreeSites(far,id,1);}
      if(batch.coloursDirty||phaseDirty.size){commitGpuTreeSites(far);uploads++;}
    }else{
    if(batch.coloursDirty){
      for(const [i,site] of sites.entries())far.setColorAt(i,site.tint);
      upload(far.instanceColor,sites.length);
    }
    const phase=far.geometry.attributes.procMeshWeight;
    if(phaseDirty.size){
      for(const id of phaseDirty)phase.setX(id,weights.get(id)??0);
      queueColourRanges(phase,[...phaseDirty]);phase.needsUpdate=true;uploads++;
    }
    }
    if(indices.length){
      const near=ensure(batch,detailLOD,indices.length),nearPhase=near.geometry.attributes.procMeshWeight;
      near.count=indices.length;near.visible=true;batch.nearIdleAt=null;near.userData.procSetQuality(hdRecords.has(batch.rec)?batch.qualityDistance??0:Infinity);
      // Only the stable far quad casts a shadow, even while the 3D tree is shown.
      near.userData.treeCasters.fill(0);near.userData.shadowCategory='terrain';
      if(near.userData.gpuTree){
        if(changed||batch.coloursDirty||phaseDirty.size){
          for(const [i,id] of indices.entries())writeGpuTreeSite(near,i,sites[id],weights.get(id));
          markGpuTreeSites(near,0,near.count);commitGpuTreeSites(near);uploads++;
        }
        if(changed||!near.boundingSphere){const bounds=new T.Box3();for(const id of indices){const s=treeSphere(treePlacement(sites[id]),near.userData.gpuTree.baseSphere);sphere.center.set(s[0],s[1],s[2]);sphere.radius=s[3];bounds.union(sphere.getBoundingBox(new T.Box3()));}near.boundingSphere=bounds.getBoundingSphere(new T.Sphere());near.frustumCulled=true;}
      }else{
      for(const [i,id] of indices.entries()){
        if(changed)near.setMatrixAt(i,sites[id].matrix);
        if(changed||batch.coloursDirty)near.setColorAt(i,sites[id].tint);
        nearPhase.setX(i,weights.get(id));
      }
      if(changed){upload(near.instanceMatrix,near.count);near.computeBoundingSphere();}
      if(changed||batch.coloursDirty)upload(near.instanceColor,near.count);
      if(changed||phaseDirty.size)upload(nearPhase,near.count);
      }
    }else if(batch.near){batch.near.count=0;batch.near.visible=false;batch.nearIdleAt=performance.now();}
    batch.active=indices;batch.phaseDirty.clear();batch.coloursDirty=false;
  }
  function choose(camera,x,z,now){
    if(camera){previous.copy(clip);frustum.setFromProjectionMatrix(clip,camera.coordinateSystem??T.WebGLCoordinateSystem);}
    nextSelection=now+100;lastX=x;lastZ=z;
    const candidates=[],quality=new Map();
    for(const batch of batches.values()){
      const {far,bounds,maxRadius,spatial,spheres,sites}=batch;
      const d=Math.hypot(Math.max(bounds.min.x-x,0,x-bounds.max.x),Math.max(bounds.min.z-z,0,z-bounds.max.z));
      batch.distance=d;batch.targets.clear();
      if(d<450&&hdLimit>0&&(hdLimit===Infinity||batch.rec.atlasData)){
        // Coarse model cells can span several terrain tiles. Use nearby
        // spatial subcells for atlas priority, not the coarse cell's corners.
        let nearest=Infinity;
        const ids=spatialRangeIds(spatial,spheres,sites.length,x,z,450);
        for(let j=0;j<(ids?.length??sites.length);j++){
          const site=sites[ids?ids[j]:j];nearest=Math.min(nearest,(site.x-x)**2+(site.z-z)**2);
        }
        batch.qualityDistance=Math.sqrt(nearest);
        if(batch.qualityDistance<450){const prev=quality.get(batch.rec);if(prev===undefined||batch.qualityDistance<prev)quality.set(batch.rec,batch.qualityDistance);}
      }else batch.qualityDistance=Infinity;
      if(!budget||!batch.eligible||d>nearLimit+maxRadius||camera&&!frustum.intersectsBox(bounds))continue;
      function test(id){
        if(!sites[id].eligible)return;
        const i=id*4,r=spheres[i+3];
        sphere.center.fromArray(spheres,i);sphere.radius=r;
        const dx=sites[id].x-x,dz=sites[id].z-z,distance=Math.hypot(dx,dz);
        if(distance>=nearLimit)return;
        const keep=batch.weights.has(id)?1.15:1;
        const d2=sphere.center.distanceToSquared(eye);
        // Screen-size priority, with a small incumbent preference to avoid
        // repeatedly swapping similarly sized nearby trees at a budget edge.
        if(camera&&!frustum.intersectsSphere(sphere))return;
        candidates.push({batch,id,priority:d2/Math.max(.001,(r*keep)**2),target:forestMeshWeight(distance,nearLimit)});
      }
      function testCell(cell){
        if(camera&&!frustum.intersectsBox(cell.box))return;
        if(Math.hypot(Math.max(cell.box.min.x-x,0,x-cell.box.max.x),Math.max(cell.box.min.z-z,0,z-cell.box.max.z))>nearLimit+cell.maxRadius)return;
        for(let i=cell.start;i<cell.end;i++)test(spatial.ids[i]);
      }
      if(spatial?.chunks){for(const chunk of spatial.chunks)if(!camera||frustum.intersectsBox(chunk.box))for(const ci of chunk.cells)testCell(spatial.cells[ci]);}
      else if(spatial){for(const cell of spatial.cells)testCell(cell);}
      else for(let i=0;i<sites.length;i++)test(i);
    }
    // Rank HD by nearest batch, with hysteresis for already resident species.
    hdRecords=new Set([...quality].sort((a,b)=>(a[1]-(hdRecords.has(a[0])?25:0))-(b[1]-(hdRecords.has(b[0])?25:0))).slice(0,hdLimit).map(([record])=>record));
    for(const batch of batches.values()){
      const distance=hdRecords.has(batch.rec)?batch.qualityDistance:Infinity;
      batch.far.userData.procSetQuality(distance);batch.near?.userData.procSetQuality(distance);
    }
    candidates.sort((a,b)=>a.priority-b.priority);
    // Keep a small share of the same global budget available for nearby shrubs;
    // otherwise tall crowns can monopolize every slot in dense woodland.
    if(triangleMode){
      const limit=triangleLimit(),reserved=new Set();let used=0;
      // Preserve a quarter of capacity for shrubs, without exceeding the
      // global triangle ceiling even when fading between models.
      for(const c of candidates)if(c.batch.shrub){
        const n=actualCost(c.batch);if(used+n>limit*.25)continue;reserved.add(c);used+=n;
      }
      desired=[...reserved];
      for(const c of candidates)if(!reserved.has(c)){
        const n=actualCost(c.batch);if(used+n>limit)continue;used+=n;desired.push(c);
      }
      desired.sort((a,b)=>a.priority-b.priority);
    }else if(!Number.isFinite(budget))desired=candidates;
    else{
      const shrubSlots=Math.floor(budget*.25),reserved=new Set();
      if(shrubSlots)for(const candidate of candidates){if(candidate.batch.shrub)reserved.add(candidate);if(reserved.size>=shrubSlots)break;}
      desired=[...reserved];
      for(const candidate of candidates){if(desired.length>=budget)break;if(!reserved.has(candidate))desired.push(candidate);}
      desired.sort((a,b)=>a.priority-b.priority);
    }
    for(const {batch,id,target} of desired)batch.targets.set(id,target);
  }
  function advance(now,initial=false){
    const step=lastAdvance===null?0:T.MathUtils.clamp((now-lastAdvance)/FOREST_BLEND_MS,0,1);
    lastAdvance=now;transitioning=false;
    let count=0,triangles=0;
    const maxCount=countLimit(),maxTriangles=triangleLimit();
    for(const batch of batches.values()){
      const n=actualCost(batch);
      for(const [id,value] of batch.weights){
        const target=batch.targets.get(id)??0;
        // An explicit lower budget takes effect immediately, while normal
        // camera/range demotions use a short reversible fade.
        if(budget===0||(count>=maxCount||triangles+n>maxTriangles)&&!batch.targets.has(id)){weightAt(batch,id,0);continue;}
        const next=value<target?Math.min(target,value+step):Math.max(target,value-step);
        if(next!==value)weightAt(batch,id,next);
        if(next>0){count++;triangles+=n;if(next!==target)transitioning=true;}
      }
    }
    // Enforce a strict global mesh budget, even for an explicit reduction.
    if(count>maxCount||triangles>maxTriangles){
      for(const batch of batches.values())for(const [id] of batch.weights){
        if(count<=maxCount&&triangles<=maxTriangles)break;
        if(!batch.targets.has(id)){weightAt(batch,id,0);count--;triangles-=actualCost(batch);}
      }
      for(const batch of batches.values())for(const [id] of batch.weights){
        if(count<=maxCount&&triangles<=maxTriangles)break;
        weightAt(batch,id,0);count--;triangles-=actualCost(batch);
      }
    }
    // Incoming trees wait in impostor form until outgoing trees have faded
    // out. Thus transitions never add another full set of 3D geometry.
    let promotions=0;
    for(const {batch,id,target} of desired){
      if(batch.weights.has(id))continue;
      const n=actualCost(batch);
      if(count>=maxCount||triangles+n>maxTriangles||(!Number.isFinite(maxCount)&&promotions>=DISTANCE_PROMOTIONS_PER_UPDATE)){transitioning=true;continue;}
      promotions++;
      const value=initial?target:Math.min(target,.0001);
      weightAt(batch,id,value);count++;triangles+=n;
      if(value!==target)transitioning=true;
    }
    for(const batch of batches.values())syncVisuals(batch);
    nearTrees=count;nearTriangles=triangles;
  }
  function update(camera,x,z,now=performance.now()){
    const start=performance.now();
    // Camera pans can temporarily hide a whole species batch; retain its
    // buffers briefly to avoid churn, then retire it even on a stationary ride.
    if(start-lastTrim>=1000){lastTrim=start;for(const batch of batches.values())if(batch.near&&batch.nearIdleAt!=null&&start-batch.nearIdleAt>=5000){dropMesh(batch.near);batch.near=null;batch.nearIdleAt=null;}}
    const inputDirty=dirty||settingsDirty||previousBudget!==budget;settingsDirty=false;
    if(inputDirty){
      for(const [key,batch] of batches)if(batch.dirty&&!rebuild(batch)){
        dropMesh(batch.far);dropMesh(batch.near);batches.delete(key);
      }
      dirty=false;previousBudget=budget;
    }
    const moved=(x-lastX)**2+(z-lastZ)**2>=4;
    if(camera){
      camera.updateWorldMatrix(true,false);root.updateWorldMatrix(true,false);
      clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(root.matrixWorld);
      root.worldToLocal(camera.getWorldPosition(eye));
    }else eye.set(x,0,z);
    const changedView=moved||(camera&&!clip.equals(previous));
    const retint=[...batches.values()].some(b=>b.coloursDirty);
    const selectionDue=inputDirty||changedView&&now>=nextSelection;
    if(selectionDue)choose(camera,x,z,now);
    if(!selectionDue&&!retint&&!transitioning){lastAdvance=now;return;}
    advance(now,!hasSelected);
    if(selectionDue){hasSelected=true;selectionMs=performance.now()-start;}
  }
  return {attach,update,setDetail(value){const lod=FOREST_DETAIL[value];if(lod!==undefined&&lod!==detailLOD){detailLOD=lod;settingsDirty=true;}},setDistance(value){const d=forestDistance(value);if(d!==nearLimit){nearLimit=d;settingsDirty=true;}},setBudget(value){budget=forestBudget(value);},invalidateQuality(){settingsDirty=true;},
    dispose(){for(const batch of batches.values()){dropMesh(batch.far);dropMesh(batch.near);}batches.clear();dirty=true;nearTrees=0;nearTriangles=0;desired=[];hdRecords.clear();hasSelected=false;lastAdvance=null;transitioning=false;},
    stats(){let trees=0,drawCalls=0,triangles=0,fading=0;for(const b of batches.values()){trees+=b.sites.length;
      for(const weight of b.weights.values())if(weight<1)fading++;
      for(const m of [b.far,b.near])if(m?.visible&&m.count){drawCalls++;triangles+=m.count*(m.geometry.index?.count??m.geometry.attributes.position.count)/3;}}
      return {budget:Number.isFinite(budget)?budget:'distance',distance:nearLimit,detail:Object.keys(FOREST_DETAIL).find(k=>FOREST_DETAIL[k]===detailLOD),nearTrees,nearTriangles,triangleBudget:triangleMode?triangleLimit():null,hdSpecies:hdRecords.size,impostors:trees-nearTrees,trees,batches:batches.size,drawCalls,triangles,selectionMs,uploads,fading};}
  };
}
