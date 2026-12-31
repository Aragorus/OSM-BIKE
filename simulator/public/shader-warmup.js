import * as THREE from './vendor/three.module.js?v=0.1.0-alpha.3-outland';

const flags=['fog','vertexColors','flatShading','side','transparent','alphaTest','alphaHash','premultipliedAlpha','dithering','toneMapped','wireframe','sizeAttenuation','normalMapType','combine','depthPacking'];
const geometryKeys=new WeakMap(),meshKeys=new WeakMap(),groupKeys=new WeakMap();
function materialsFor(mesh){
 if(!Array.isArray(mesh.material))return [mesh.material];
 const groups=mesh.geometry?.groups||[];let cached=groupKeys.get(groups);
 if(!cached||cached.count!==groups.length){cached={count:groups.length,indices:[...new Set(groups.map(group=>group.materialIndex))]};groupKeys.set(groups,cached);}
 return cached.indices.map(index=>mesh.material[index]);
}
function features(mesh,material,row,frame){
 const geometry=mesh.geometry,attributeCount=Object.keys(geometry?.attributes||{}).length;
 let geometryKey=geometryKeys.get(geometry);
 if(!geometryKey||geometryKey.attributeCount!==attributeCount){
  const attributes=Object.entries(geometry?.attributes||{}).map(([name,a])=>name+':'+a.itemSize).sort();
  const morphs=Object.entries(geometry?.morphAttributes||{}).map(([name,a])=>name+':'+a.length).sort();
  geometryKey={attributeCount,key:JSON.stringify([attributes,morphs,!!geometry?.morphTargetsRelative])};geometryKeys.set(geometry,geometryKey);
 }
 if(row.frame!==frame||row.version!==material.version){
  row.frame=frame;
  if(row.version!==material.version||flags.some(key=>row.values?.[key]!==material[key])){
   const textures=Object.entries(material).filter(([,value])=>value?.isTexture).map(([name,t])=>[name,t.channel,t.mapping,t.colorSpace]).sort();
   row.values=Object.fromEntries(flags.map(key=>[key,material[key]]));row.version=material.version;
   // Double-sided transparency increments version during each draw. The actual
   // shader inputs stay identical, so reuse its already prepared variants.
   row.key=JSON.stringify([row.values,material.defines,material.customProgramCacheKey(),textures]);
  }
 }
 const kind=[mesh.type,!!mesh.isSkinnedMesh,!!mesh.isInstancedMesh,!!mesh.instanceColor,!!mesh.morphTexture].join('/');
 let entries=meshKeys.get(mesh);if(!entries){entries=new WeakMap();meshKeys.set(mesh,entries);}
 let cached=entries.get(material);
 if(!cached||cached.geometry!==geometryKey.key||cached.material!==row.key||cached.kind!==kind){cached={geometry:geometryKey.key,material:row.key,kind,key:row.key+geometryKey.key+kind};entries.set(material,cached);}
 return cached.key;
}
const yieldTask=()=>new Promise(resolve=>setTimeout(resolve,0));

// First-use shader linking must finish before a streamed mesh is drawn. The
// queue runs outside renderer.render(), using the actual scene lights and output
// target. Existing geometry keeps rendering while the driver compiles new work.
export class ShaderWarmup{
 constructor(renderer,scene,camera,{bind=()=>{},yieldTask:yieldWork=yieldTask,measure=(_name,work)=>work()}={}){
  Object.assign(this,{renderer,scene,camera,bind,yieldWork,measure});this.frame=0;this.materials=new WeakMap();this.uploaded=new WeakMap();this.queue=[];this.active=false;this.disposed=false;this.completed=0;this.failed=0;this.skipped=0;
 }
 render(draw){
  if(this.disposed||typeof this.renderer.compileAsync!=='function')return draw();
  this.frame++;const target=this.renderer.getRenderTarget(),lights=[];
  this.scene.traverseVisible(object=>{if(object.isLight)lights.push([object.type,!!object.castShadow]);});
  const output=JSON.stringify([target?.texture.colorSpace??this.renderer.outputColorSpace,this.renderer.toneMapping,this.renderer.shadowMap?.enabled,this.renderer.shadowMap?.type,lights]);
  this.output=output;const hidden=[];
  this.scene.traverseVisible(mesh=>{
   if(!mesh.isMesh&&!mesh.isPoints&&!mesh.isLine&&!mesh.isSprite)return;
   let ready=true;
   for(const material of materialsFor(mesh)){
    if(!material||material.visible===false)continue;
    this.bind(mesh,material);
    let row=this.materials.get(material);
    if(!row){row={states:new Map(),disposed:false};this.materials.set(material,row);material.addEventListener?.('dispose',()=>{row.disposed=true;row.states.clear();});}
    const key=output+features(mesh,material,row,this.frame);let state=row.states.get(key);
    if(!state){state={ready:false,row,material,mesh,target,key,output};row.states.set(key,state);this.queue.push(state);}
    if(!state.ready)ready=false;
   }
   if(!ready){mesh.visible=false;hidden.push(mesh);this.skipped++;}
  });
  // Traversal temporarily hides only renderable children. Restore every original
  // visibility even if rendering fails; collision and gameplay remain available.
  try{return draw();}finally{for(const mesh of hidden)mesh.visible=true;this.pump();}
 }
 pump(){
  if(this.active||this.disposed||!this.queue.length)return;
  this.active=true;
  this.run().finally(()=>{this.active=false;this.pump();});
 }
 async run(){
  await this.yieldWork();
  const state=this.queue.shift();if(!state||this.disposed||state.row.disposed)return;
  const {mesh,material,target}=state;
  if(state.output!==this.output||state.key!==state.output+features(mesh,material,state.row,++this.frame)){state.row.states.delete(state.key);return;}
  const proxy=Object.create(mesh);
  // Preserve skin/instance/morph features without cloning geometry, skeletons or
  // instance buffers. Compile one material, including sparse WMO material lists.
  proxy.material=material;proxy.children=[];proxy.parent=null;proxy.visible=true;
  const root=new THREE.Group();root.children.push(proxy);
  // An unloaded model leaves the scene immediately, but its shader program
  // must stay alive until the driver's pending compilation has finished.
  const originalDispose=material.dispose,ownDispose=Object.hasOwn(material,'dispose');let disposalRequested=false;
  material.dispose=()=>{state.row.disposed=true;state.row.states.clear();disposalRequested=true;};
  const release=()=>{if(ownDispose)material.dispose=originalDispose;else delete material.dispose;if(disposalRequested)originalDispose.call(material);};
  const previous=this.renderer.getRenderTarget(),colorSpace=this.renderer.outputColorSpace,toneMapping=this.renderer.toneMapping;let compiling;
  try{
   // Compilation only needs output shader parameters, not a framebuffer bind.
   // Avoid allocating or resolving a framebuffer in a background task.
   if(previous)this.renderer.setRenderTarget(null);
   this.renderer.outputColorSpace=target?(target.isXRRenderTarget?target.texture.colorSpace:THREE.LinearSRGBColorSpace):colorSpace;
   this.renderer.toneMapping=target&&!target.isXRRenderTarget?THREE.NoToneMapping:toneMapping;
   compiling=this.measure('shader preparation',()=>this.renderer.compileAsync(root,this.camera,this.scene));
  }catch(error){this.failed++;console.warn('Shader preparation failed; using normal rendering',error);state.ready=true;state.mesh=null;state.material=null;state.target=null;release();return;}
  finally{this.renderer.outputColorSpace=colorSpace;this.renderer.toneMapping=toneMapping;if(previous)this.renderer.setRenderTarget(previous);}
  try{
   await compiling;
   for(const value of Object.values(material))if(value?.isTexture&&!value.isRenderTargetTexture&&!value.isDepthTexture&&this.uploaded.get(value)!==value.version){
    await this.yieldWork();if(this.disposed||state.row.disposed)return;
    this.measure('texture preparation',()=>this.renderer.initTexture?.(value));this.uploaded.set(value,value.version);
   }
   if(!this.disposed&&!state.row.disposed){state.ready=true;this.completed++;}
  }catch(error){if(!this.disposed&&!state.row.disposed){this.failed++;state.ready=true;console.warn('Shader preparation failed; using normal rendering',error);}}
  finally{release();state.mesh=null;state.material=null;state.target=null;}
 }
 report(){return {pending:this.queue.length+(this.active?1:0),completed:this.completed,failed:this.failed,skipped:this.skipped,parallel:this.renderer.extensions?.has('KHR_parallel_shader_compile')??false};}
 dispose(){this.disposed=true;this.queue.length=0;}
}
