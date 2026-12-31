import * as THREE from './vendor/three.module.js?v=0.1.0-alpha.3-outland';

// Rasterize ONLY the local riding assembly into a visible-pixel mask. The
// scenery is never drawn again, and the original meshes/materials are untouched.
// Compare against the already-resolved scene depth so a wall or another rider
// in front of the bike is still blurred. The mask has no separate depth buffer.
export class MotionBlurExclusion{
  constructor(renderer,worldDepth){
    this.renderer=renderer;this.scene=new THREE.Scene();this.target=null;
    this.depth={value:worldDepth};this.resolution={value:new THREE.Vector2(1,1)};
    this.meshes=new Map();this.materials=new Map();this.seen=new Set();this.used=new Set();
    this.clearColor=new THREE.Color();
  }
  maskMaterial(source){
    if(!source)return null;
    this.used.add(source);
    let mask=this.materials.get(source);
    if(!mask){
      mask=new THREE.MeshBasicMaterial({color:0xffffff,toneMapped:false,blending:THREE.NoBlending,
        depthTest:false,depthWrite:false,side:source.side,map:source.map??null,alphaMap:source.alphaMap??null,
        alphaTest:Math.max(source.alphaTest??0,source.transparent ? .05 : 0),opacity:source.opacity??1});
      mask.onBeforeCompile=shader=>{
        shader.uniforms.uSceneDepth=this.depth;shader.uniforms.uMaskResolution=this.resolution;
        shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
          uniform sampler2D uSceneDepth;
          uniform vec2 uMaskResolution;`).replace('#include <alphatest_fragment>',`#include <alphatest_fragment>
          float worldDepth=texture2D(uSceneDepth,gl_FragCoord.xy/uMaskResolution).r;
          float depthTolerance=max(0.000002,0.65*(abs(dFdx(gl_FragCoord.z))+abs(dFdy(gl_FragCoord.z))));
          if(gl_FragCoord.z>worldDepth+depthTolerance)discard;
        `).replace('#include <opaque_fragment>','#include <opaque_fragment>\n gl_FragColor=vec4(1.0);');
      };
      mask.customProgramCacheKey=()=> 'motion-exclusion-visible-depth-v1';
      this.materials.set(source,mask);
    }
    mask.visible=source.visible;mask.opacity=source.opacity??1;
    if(mask.map!==source.map&&!(mask.map==null&&source.map==null)){mask.map=source.map??null;mask.needsUpdate=true;}
    if(mask.alphaMap!==source.alphaMap&&!(mask.alphaMap==null&&source.alphaMap==null)){mask.alphaMap=source.alphaMap??null;mask.needsUpdate=true;}
    const alphaTest=Math.max(source.alphaTest??0,source.transparent ? .05 : 0);
    if(mask.alphaTest!==alphaTest)mask.alphaTest=alphaTest;
    if(mask.side!==source.side){mask.side=source.side;mask.needsUpdate=true;}
    return mask;
  }
  sync(roots,camera){
    this.seen.clear();this.used.clear();
    for(const root of roots??[]){
      if(!root)continue;
      let visible=true;for(let p=root;p;p=p.parent)if(!p.visible){visible=false;break;}
      if(!visible)continue;
      root.traverseVisible(source=>{
        if(!source.isMesh||source.isInstancedMesh||!source.geometry||!source.layers.test(camera.layers)||!source.material)return;
        const sourceMaterials=Array.isArray(source.material)?source.material:[source.material];
        if(!sourceMaterials.some(m=>m&&m.visible!==false&&m.opacity!==0))return;
        this.seen.add(source);
        let proxy=this.meshes.get(source);
        if(!proxy){
          proxy=source.isSkinnedMesh?new THREE.SkinnedMesh(source.geometry):new THREE.Mesh(source.geometry);
          proxy.material.dispose();proxy.matrixAutoUpdate=false;proxy.frustumCulled=false;
          this.meshes.set(source,proxy);this.scene.add(proxy);
        }
        proxy.geometry=source.geometry;
        proxy.material=Array.isArray(source.material)?sourceMaterials.map(m=>this.maskMaterial(m)):this.maskMaterial(source.material);
        proxy.matrix.copy(source.matrixWorld);proxy.matrixWorldNeedsUpdate=true;proxy.layers.mask=source.layers.mask;
        proxy.morphTargetInfluences=source.morphTargetInfluences;proxy.morphTargetDictionary=source.morphTargetDictionary;
        if(source.isSkinnedMesh){proxy.skeleton=source.skeleton;proxy.bindMode=source.bindMode;proxy.bindMatrix.copy(source.bindMatrix);proxy.bindMatrixInverse.copy(source.bindMatrixInverse);}
      });
    }
    for(const [source,proxy] of this.meshes)if(!this.seen.has(source)){this.scene.remove(proxy);this.meshes.delete(source);}
    for(const [source,material] of this.materials)if(!this.used.has(source)){material.dispose();this.materials.delete(source);}
    return this.seen.size>0;
  }
  render(camera,roots,width,height,samples){
    if(!roots?.length||!this.sync(roots,camera))return false;
    if(!this.target)this.target=new THREE.WebGLRenderTarget(width,height,{format:THREE.RedFormat,type:THREE.UnsignedByteType,
      depthBuffer:false,stencilBuffer:false,minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter,samples});
    if(this.target.samples!==samples){this.target.dispose();this.target.samples=samples;}
    this.target.setSize(width,height);this.resolution.value.set(width,height);
    const renderer=this.renderer,previous=renderer.getRenderTarget(),autoClear=renderer.autoClear,alpha=renderer.getClearAlpha();
    renderer.getClearColor(this.clearColor);
    try{
      renderer.autoClear=false;renderer.setRenderTarget(this.target);renderer.setClearColor(0,0);
      renderer.clear(true,false,false);renderer.render(this.scene,camera);
    }finally{renderer.setRenderTarget(previous);renderer.setClearColor(this.clearColor,alpha);renderer.autoClear=autoClear;}
    return true;
  }
  dispose(){this.target?.dispose();this.target=null;for(const m of this.materials.values())m.dispose();this.materials.clear();this.meshes.clear();this.scene.clear();}
}
