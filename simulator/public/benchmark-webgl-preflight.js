import * as T from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {waitForWebGLFrame} from './benchmark-frame-fence.js';

const yieldTask=()=>new Promise(resolve=>setTimeout(resolve,0));
const signature=o=>JSON.stringify([o.type,!!o.isInstancedMesh,!!o.isSkinnedMesh,!!o.isBatchedMesh,!!o.instanceColor,!!o.morphTexture,Object.keys(o.geometry?.attributes??{}).sort(),Object.entries(o.geometry?.morphAttributes??{}).map(([k,v])=>[k,v.length])]);
// Select the actual initial view's visible materials, without changing scene
// visibility or the production shaders. Do not warm every distant asset.
export function initialWebGLMaterials(scene,camera){
  scene.updateMatrixWorld(true);camera.updateMatrixWorld(true);
  const frustum=new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
  const jobs=[],seen=new Map();
  scene.traverseVisible(o=>{
    if(!(o.isMesh||o.isLine||o.isPoints||o.isSprite)||!o.layers.test(camera.layers))return;
    if(o.frustumCulled&&!(o.isSprite?frustum.intersectsSprite(o):frustum.intersectsObject(o)))return;
    const sig=signature(o),materials=Array.isArray(o.material)?o.material:[o.material];
    for(const material of materials){
      if(!material||!material.visible)continue;
      let variants=seen.get(material);if(!variants){variants=new Set();seen.set(material,variants);}
      if(variants.has(sig))continue;variants.add(sig);jobs.push({object:o,material});
    }
  });return jobs;
}
const textureValues=(material,properties)=>[...Object.values(material),...Object.values(properties?.uniforms??{}).map(u=>u?.value)].flatMap(v=>Array.isArray(v)?v:[v]).filter(t=>t?.isTexture&&!t.isRenderTargetTexture&&!t.isDepthTexture&&t.image);
// Initial compilation and uploads are deliberately outside the timed replay.
// Fence each upload before continuing, instead of submitting all terrain and
// vegetation texture work in a single large initial WebGL render call.
export async function preflightWebGL(renderer,scene,camera,progress,{stopped=()=>false,yieldWork=yieldTask}={}){
  const gl=renderer.getContext(),jobs=initialWebGLMaterials(scene,camera),textures=new Set();
  Object.assign(progress,{total:jobs.length,compiled:0,uploaded:0,phase:'compiling',item:''});
  const check=()=>{if(stopped())throw Error('Benchmark stopped');if(gl.isContextLost())throw Error('WebGL context lost during preflight');};
  for(const {object,material} of jobs){
    await yieldWork();check();
    const key=material.customProgramCacheKey?.()??'';
    progress.phase='compiling';progress.item=object.name||material.name||(object.geometry?.attributes?.terrainUV?'Terrain: '+key.slice(0,100):material.type);
    renderer.wowbikeGpuRenderContext={phase:'preflight compile',object:object.name,objectType:object.type,geometryAttributes:Object.keys(object.geometry?.attributes??{}),material:material.name,materialType:material.type,materialId:material.id,programKey:key.slice(0,200)};
    const proxy=Object.create(object);proxy.material=material;proxy.children=[];proxy.parent=null;proxy.visible=true;
    const root=new T.Group();root.children.push(proxy);
    await renderer.compileAsync(root,camera,scene);check();progress.compiled++;
    for(const texture of textureValues(material,renderer.properties.get(material))){
      if(textures.has(texture))continue;textures.add(texture);
      await yieldWork();check();progress.phase='uploading';progress.item=texture.name||texture.uuid;
      renderer.wowbikeGpuRenderContext={phase:'preflight upload',object:object.name,material:material.name,materialType:material.type,texture:progress.item,textureType:texture.constructor.name,width:texture.image?.width,height:texture.image?.height,depth:texture.image?.depth};
      renderer.initTexture(texture);await waitForWebGLFrame(gl,{stopped});check();progress.uploaded++;
    }
  }
  progress.phase='compiled';progress.item='';progress.done=true;renderer.wowbikeGpuRenderContext=null;
}

// Warm the draw path in a progressively larger scissor region, without
// changing the camera, shader complexity, terrain or vegetation. Restore the
// exact original scissor state before the normal measured replay starts.
export async function preflightWebGLRaster(renderer,progress,draw,{stopped=()=>false,yieldWork=yieldTask}={}){
  const gl=renderer.getContext(),size=renderer.getSize(new T.Vector2()),prior=renderer.getScissor(new T.Vector4()),enabled=renderer.getScissorTest(),originalDraw=renderer.renderBufferDirect;
  const scales=[.125,.25,.5,1];progress.done=false;progress.rasterCompleted=0;progress.rasterTotal=scales.length;
  renderer.renderBufferDirect=function(camera,scene,geometry,material,object,group){
    renderer.wowbikeGpuRenderContext={phase:'preflight raster',fraction:progress.rasterFraction,lastDraw:{object:object?.name,objectType:object?.type,material:material?.name,materialType:material?.type,programKey:material?.customProgramCacheKey?.()?.slice(0,200),attributes:Object.keys(geometry?.attributes??{})}};
    return originalDraw.call(this,camera,scene,geometry,material,object,group);
  };
  try{
    for(const scale of scales){
      await yieldWork();if(stopped()||gl.isContextLost())throw Error('WebGL raster warm-up stopped');
      progress.phase='raster warm-up';progress.rasterFraction=scale;progress.item=Math.round(100*scale)+'% viewport width/height';
      const w=Math.max(1,Math.floor(size.x*scale)),h=Math.max(1,Math.floor(size.y*scale));
      renderer.setScissor(Math.floor((size.x-w)/2),Math.floor((size.y-h)/2),w,h);renderer.setScissorTest(true);
      renderer.wowbikeGpuRenderContext={phase:'preflight raster',fraction:scale};draw();
      await waitForWebGLFrame(gl,{stopped});progress.rasterCompleted++;
    }
    progress.phase='done';progress.item='';progress.done=true;renderer.wowbikeGpuRenderContext=null;
  }finally{renderer.renderBufferDirect=originalDraw;renderer.setScissor(prior);renderer.setScissorTest(enabled);}
}
