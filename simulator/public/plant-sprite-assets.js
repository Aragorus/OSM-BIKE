import * as T from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {plantPages} from './plant-sprite-catalog.js?v=flora2';
import {procPlantPages} from './proctree-catalog.js';
import {extraById} from './proctree-extra-plan.js?v=ground-parallax-safe1';
import {bakeClient,decodeProcModels,makeMaterial} from './proctree-vegetation.js?v=default2';
import {assetFadeClock} from './asset-fade.js?v=0.1.0-alpha.3-outland';
import {G,N,gpuEnabled} from './gpu-runtime.js';

// A PNG of adjacent cells is only a network/decoding format. Upload each
// cell as an independent array layer, so mipmaps never bleed into neighbours.
async function decodePage(page,signal){
  const response=await fetch(new URL('./assets/plants/'+page.file,import.meta.url),{signal});
  if(!response.ok)throw Error('Plant sprites HTTP '+response.status);
  const bitmap=await createImageBitmap(await response.blob(),{colorSpaceConversion:'none'});
  try{
    const n=page.size,depth=page.entries.length;
    if(bitmap.width!==page.cols*n||bitmap.height!==page.rows*n)throw Error('Invalid flora atlas '+page.file);
    const canvas=document.createElement('canvas');canvas.width=canvas.height=n;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    const data=new Uint8Array(n*n*4*depth);
    for(let i=0;i<depth;i++){
      ctx.clearRect(0,0,n,n);ctx.drawImage(bitmap,(i%page.cols)*n,Math.floor(i/page.cols)*n,n,n,0,0,n,n);
      data.set(ctx.getImageData(0,0,n,n).data,i*n*n*4);
    }
    return {data,width:n,height:n,depth};
  }finally{bitmap.close();}
}
export function floraMaterial(texture){
  if(gpuEnabled){
    // WebGPU does not run onBeforeCompile. Port the original array lookup,
    // silhouette cutout, upward lighting normal and distance/load dither.
    const material=new G.MeshLambertNodeMaterial({color:0xffffff,alphaTest:.32,side:G.DoubleSide});
    material.name='WOW flora atlas cutout';material.userData.gpuTree=true;
    const rect=N.attribute('floraRect','vec4'),layer=N.attribute('floraLayer','float'),range=N.attribute('floraRange','float'),start=N.attribute('floraStart','float');
    const atlasUV=rect.xy.add(N.uv().mul(rect.zw));
    const tex=N.texture(texture,atlasUV).depth(N.int(layer.add(.5).floor()));
    const clock=N.uniform(assetFadeClock.value).onRenderUpdate(()=>assetFadeClock.value);
    const distance=N.length(N.positionView).mul(.9144);
    const fade=N.varying(N.float(1).sub(N.smoothstep(range.mul(.55),range,distance)).mul(N.smoothstep(0,3,clock.sub(start))));
    const pattern=N.fract(N.fract(N.dot(N.screenCoordinate.xy,N.vec2(.06711056,.00583715))).mul(52.9829189));
    material.colorNode=N.vec4(tex.rgb,tex.a.mul(pattern.lessThan(fade).toFloat()));
    material.normalNode=N.transformNormalToView(N.vec3(0,1,0));
    return material;
  }
  const material=new T.MeshLambertMaterial({color:0xffffff,alphaTest:.32,side:T.DoubleSide});
  material.onBeforeCompile=shader=>{
    shader.uniforms.uFloraArray={value:texture};shader.uniforms.uFloraClock=assetFadeClock;
    shader.vertexShader=`attribute vec4 floraRect; attribute float floraLayer; attribute float floraRange; attribute float floraStart;
      varying vec2 vFloraUV; varying float vFloraLayer; varying float vFloraFade; uniform float uFloraClock;\n`+shader.vertexShader.replace('#include <project_vertex>',`#include <project_vertex>
      vFloraUV=floraRect.xy+uv*floraRect.zw;
      vFloraLayer=floraLayer;
      float floraDistance=length(mvPosition.xyz)*.9144;
      vFloraFade=(1.-smoothstep(floraRange*.55,floraRange,floraDistance))*smoothstep(0.,3.,uFloraClock-floraStart);`);
    shader.fragmentShader=`uniform highp sampler2DArray uFloraArray; varying vec2 vFloraUV; varying float vFloraLayer; varying float vFloraFade;\n`+shader.fragmentShader
      .replace('#include <map_fragment>',`diffuseColor*=texture(uFloraArray,vec3(vFloraUV,floor(vFloraLayer+.5)));`)
      .replace('#include <alphatest_fragment>',`#include <alphatest_fragment>
        float c=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
        if(c>=vFloraFade)discard;`)
      .replace('#include <normal_fragment_begin>','#include <normal_fragment_begin>\nnormal=normalize(mat3(viewMatrix)*vec3(0.,1.,0.));');
  };
  material.customProgramCacheKey=()=> 'flora-array-cutout-v2';
  return material;
}
// All tiles in a ride share one texture and one material per requested page.
// A failed local image must not remove the original procedural plants.
// A second, single-job background queue serves compact non-tree recipes.
// It shares the same versioned IndexedDB budget as the woody worker.
export function plantLibrary(decode=decodePage,{worker=bakeClient()}={}){
  const records=new Map(),controller=new AbortController(),queue=[];let disposed=false,running=false,lastTrim=0,generated=0,cacheHits=0,priority=new Set();
  const arrayTexture=depth=>{
    const t=new T.DataArrayTexture(new Uint8Array(4*depth),1,1,depth);
    t.colorSpace=T.SRGBColorSpace;t.generateMipmaps=true;t.minFilter=T.LinearMipmapLinearFilter;t.magFilter=T.NearestFilter;t.needsUpdate=true;return t;
  };
  function propPlaceholder(){
    const g=new T.PlaneGeometry(1,1).translate(0,.5,0);
    g.setAttribute('color',new T.BufferAttribute(new Float32Array(g.attributes.position.count*3).fill(1),3));
    g.setAttribute('procPart',new T.BufferAttribute(new Uint8Array(g.attributes.position.count),1));return g;
  }
  function finish(r,asset){
    const rgba=new Uint8Array(asset.rgba);
    r.aspect=asset.width;
    if(r.mode==='prop'){
      if(asset.model){
        const [g]=decodeProcModels(asset.model);r.geometry.copy(g);g.dispose();
        r.texture.image={data:rgba,width:128,height:128,depth:2};
      }else{
        // Fixed-mesh recipes that exceed the triangle cap retain a simple
        // textured card instead of submitting their full original geometry.
        const g=new T.PlaneGeometry(Math.min(5,asset.width),1).translate(0,.5,0);
        g.setAttribute('color',new T.BufferAttribute(new Float32Array(g.attributes.position.count*3).fill(1),3));
        g.setAttribute('procPart',new T.BufferAttribute(new Uint8Array(g.attributes.position.count),1));
        r.geometry.copy(g);g.dispose();
        const data=new Uint8Array(rgba.length*2);
        for(let l=0;l<2;l++)for(let y=0;y<128;y++)data.set(rgba.subarray(y*512,(y+1)*512),l*rgba.length+(127-y)*512);
        r.texture.image={data,width:128,height:128,depth:2};
      }
      r.geometry.computeBoundingSphere();r.geometry.computeBoundingBox();
    }else if(r.mode.startsWith('crop'))r.texture.image={data:rgba,width:128,height:128};
    else r.texture.image={data:rgba,width:128,height:128,depth:1};
    r.texture.needsUpdate=true;r.ready=true;r.bytes=rgba.byteLength*4/3;
  }
  function pump(){
    if(disposed||running||!queue.length)return;
    queue.sort((a,b)=>Number(priority.has(b.name))-Number(priority.has(a.name))||Number(b.mode.startsWith('crop'))-Number(a.mode.startsWith('crop'))||a.queued-b.queued);
    const r=queue.shift();running=true;r.loading=true;
    Promise.resolve().then(()=>worker.generate({name:r.spec.name,mode:r.mode})).then(({asset,source})=>{
      if(disposed)return false;finish(r,asset);r.source=source;if(source==='cache')cacheHits++;else generated++;return true;
    }).catch(error=>{r.failed=true;if(!disposed)console.warn('Generated scenery unavailable',r.spec.name,error);return false;}).then(r.resolve).finally(()=>{r.loading=false;running=false;pump();});
  }
  function generatedRecord(name,spec,mode){
    let r=records.get(name);
    if(r)return r;
    let texture;
    if(mode.startsWith('crop')){
      texture=new T.DataTexture(new Uint8Array(4),1,1);texture.colorSpace=T.SRGBColorSpace;texture.wrapS=mode==='crop'?T.RepeatWrapping:T.ClampToEdgeWrapping;texture.generateMipmaps=true;texture.minFilter=T.LinearMipmapLinearFilter;texture.magFilter=T.NearestFilter;texture.needsUpdate=true;
    }else texture=arrayTexture(mode==='prop'?2:1);
    r={name,spec,mode,texture,ready:false,failed:false,bytes:0,users:0,queued:performance.now(),lastUsed:performance.now(),dynamic:true};
    if(mode==='prop'){r.geometry=propPlaceholder();r.material=makeMaterial(texture,false,[0,0,75,135],null);}
    else if(mode==='panel')r.material=floraMaterial(texture);
    r.promise=new Promise(resolve=>r.resolve=resolve);
    records.set(name,r);queue.push(r);pump();return r;
  }
  function get(name){
    if(records.has(name))return records.get(name);
    const dynamic=/^proc-(live|solid)-(\d+)$/.exec(name);
    if(dynamic){
      const spec=extraById.get(Number(dynamic[2]));if(!spec)throw Error('Unknown flora recipe '+name);
      return generatedRecord(name,spec,dynamic[1]==='solid'?'prop':'panel');
    }
    const page=procPlantPages[name]??plantPages[name];if(!page)throw Error('Unknown flora page '+name);
    const texture=arrayTexture(page.entries.length);
    const record={name,texture,material:floraMaterial(texture),ready:false,failed:false,bytes:0};records.set(name,record);
    record.promise=Promise.resolve().then(()=>decode(page,controller.signal)).then(image=>{
      if(disposed)return false;
      texture.image=image;texture.needsUpdate=true;record.ready=true;record.bytes=image.data.byteLength*4/3;return true;
    }).catch(error=>{record.failed=true;if(!disposed)console.warn('Plant atlas unavailable',name,error);return false;});
    return record;
  }
  function getCrop(spec,style=false){const mode=style==='bundle'?'crop-bundle':style===true||style==='plant'?'crop-plant':'crop';return generatedRecord('proc-'+mode+'-'+spec.id,spec,mode);}
  function retain(record,mesh){
    if(!record.dynamic)return;
    record.users++;record.lastUsed=performance.now();
    mesh.addEventListener('dispose',()=>{record.users--;record.lastUsed=performance.now();});
  }
  function release(r){r.material?.dispose();r.texture.dispose();r.geometry?.dispose();}
  return {get,getCrop,retain,prioritize(keys){priority=new Set(keys);},trim(now=performance.now()){
    if(now-lastTrim<10000)return;lastTrim=now;
    for(let i=queue.length-1;i>=0;i--)if(!priority.has(queue[i].name)&&queue[i].users<=0&&now-queue[i].lastUsed>12000){const r=queue[i];queue.splice(i,1);records.delete(r.name);r.resolve(false);release(r);}
    for(const [key,r] of records)if(!priority.has(key)&&r.dynamic&&!r.users&&!r.loading&&!queue.includes(r)&&now-r.lastUsed>15000){records.delete(key);release(r);}
  },stats(){return {pages:[...records.values()].filter(r=>r.ready).map(r=>r.name),bytes:Math.round([...records.values()].reduce((n,r)=>n+r.bytes,0)),generated,cacheHits,queued:queue.length,building:running};},dispose(){
    disposed=true;controller.abort();worker.dispose();for(const r of queue)r.resolve(false);queue.length=0;for(const r of records.values())release(r);records.clear();
  }};
}
