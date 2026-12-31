import {clusterLeafAtlas} from './proctree-leaf-clusters.mjs';
import {woodyMetadata} from '../public/proctree-species-metadata.js';
// ProcThreeTree's showy bloom cards can be oversized relative to stem height.
// Calibrate only flowering woody species; an actual large tree remains intact.
export function shrubOrganScale(name){
  const meta=woodyMetadata[name];
  if(name==='Brittlebush')return .30;
  if(meta?.kind!=='shrub')return 1;
  if(/dog rose|bearberry|cotoneaster|lingonberry/i.test(name))return .42;
  if(meta.traits?.some(t=>/berr(y|ies)|fruit|hips/.test(t)))return .50;
  if(meta.traits?.some(t=>t==='flowering'||t==='flowers'))return .67;
  return 1;
}
// Shared CPU baker. No DOM, WebGL, filesystem or Node-specific APIs.
export const N=128;
const tau=2*Math.PI;
export const directions=Array.from({length:8},(_,i)=>[i*tau/8,0]).concat(Array.from({length:4},(_,i)=>[i*tau/4,Math.PI/4]),[[0,Math.PI/2]]);
export const vdir=([a,e])=>[Math.sin(a)*Math.cos(e),Math.sin(e),Math.cos(a)*Math.cos(e)];
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const linear=c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4;
const srgb=c=>c<=.0031308?12.92*c:1.055*Math.pow(Math.max(0,c),1/2.4)-.055;
export function createProcBaker({rules,ThreeJSTreeGen,createMeshLOD}){
function fromTexture(mesh,n=N){
  const im=mesh.material.map.image,buf=new Uint8Array(n*n*4);
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    let p=4*(Math.min(im.width-1,Math.floor(x*im.width/n))+Math.min(im.height-1,Math.floor(y*im.height/n))*im.width);
    buf.set(im.data.subarray(p,p+4),(y*n+x)*4);
  }
  return buf;
}
function make(name,seed=1,full=false){
  const p=rules({species:name});
  const organScale=shrubOrganScale(name);
  p.leafSize*=organScale;
  p.organSize*=organScale;
  return new ThreeJSTreeGen({...p,seed:p.seed+seed*3571,resolution:N,...(full||p.planes?{}:{branches:Math.min(p.branches,32),forks:Math.min(p.forks,6),density:p.density,leafSize:p.leafSize*1.12})});
}
function shape(tree){
  const b=tree.bounds,scale=1/Math.max(.05,b.max.y-b.min.y),base=b.min.y;
  let radius=.5,xWidth=.1;
  for(const m of tree.children){const p=m.geometry.attributes.position;for(let i=0;i<p.count;i++){
    const x=p.getX(i)*scale,y=(p.getY(i)-base)*scale-.5,z=p.getZ(i)*scale;
    radius=Math.max(radius,Math.hypot(x,y,z));xWidth=Math.max(xWidth,Math.hypot(x,z));
  }}
  return {scale,base,radius:radius*1.035,width:xWidth*2*1.035};
}
function bake(tree,s,angle,elev,n=N,rect=null,depthOut=null){
  const ca=Math.cos(angle),sa=Math.sin(angle),ce=Math.cos(elev),se=Math.sin(elev);
  const w=rect?.w??s.radius*2,h=rect?.h??s.radius*2;
  const pixels=new Uint8Array(n*n*4),depth=new Float32Array(n*n).fill(-Infinity);
  for(const m of tree.children){
    const g=m.geometry,{position:p,uv,normal,color}=g.attributes,idx=g.index.array;
    if(!idx.length)continue;
    const tex=fromTexture(m),bark=m.name==='bark',alpha=m.material.alphaTest||0;
    const points=new Float32Array(p.count*3),shades=new Float32Array(p.count);
    for(let i=0;i<p.count;i++){
      const x=p.getX(i)*s.scale,y=(p.getY(i)-s.base)*s.scale-.5,z=p.getZ(i)*s.scale;
      points[3*i]=n*(.5+(ca*x-sa*z)/w);
      points[3*i+1]=n*(.5+(-sa*se*x+ce*y-ca*se*z)/h);
      points[3*i+2]=sa*ce*x+se*y+ca*ce*z;
      shades[i]=.87+.13*Math.abs(normal.getY(i));
    }
    const coord=(i,k)=>points[i*3+k],sample=(i,k)=>color?color.array[i*color.itemSize+k]:1;
    for(let q=0;q<idx.length;q+=3){
      const a=idx[q],b=idx[q+1],c=idx[q+2],ax=coord(a,0),ay=coord(a,1),bx=coord(b,0),by=coord(b,1),cx=coord(c,0),cy=coord(c,1);
      const det=(by-cy)*(ax-cx)+(cx-bx)*(ay-cy);if(Math.abs(det)<.001)continue;
      for(let j=Math.max(0,Math.floor(Math.min(ay,by,cy)));j<=Math.min(n-1,Math.ceil(Math.max(ay,by,cy)));j++)
        for(let i=Math.max(0,Math.floor(Math.min(ax,bx,cx)));i<=Math.min(n-1,Math.ceil(Math.max(ax,bx,cx)));i++){
          const v=((by-cy)*(i+.5-cx)+(cx-bx)*(j+.5-cy))/det,u=((cy-ay)*(i+.5-cx)+(ax-cx)*(j+.5-cy))/det,t=1-v-u;
          if(v<0||u<0||t<0)continue;
          const z=v*coord(a,2)+u*coord(b,2)+t*coord(c,2),at=j*n+i;if(z<depth[at])continue;
          let tx=v*uv.getX(a)+u*uv.getX(b)+t*uv.getX(c),ty=v*uv.getY(a)+u*uv.getY(b)+t*uv.getY(c);
          if(bark){tx-=Math.floor(tx);ty-=Math.floor(ty)}
          const k=4*(clamp(Math.floor(tx*N),0,N-1)+clamp(Math.floor(ty*N),0,N-1)*N);
          if(tex[k+3]<Math.max(1,alpha*255))continue;
          depth[at]=z;
          const shade=v*shades[a]+u*shades[b]+t*shades[c];
          for(let l=0;l<3;l++)pixels[at*4+l]=Math.round(255*clamp(srgb(linear(tex[k+l]/255)*clamp(v*sample(a,l)+u*sample(b,l)+t*sample(c,l),0,1.3)*shade),0,1));
          pixels[at*4+3]=255;
        }
    }
  }
  // Reserve zero for no geometry; quantize signed distance from the tree
  // centre to 1..255. Keep the closest covered sample when reducing size.
  if(depthOut){
    const side=Math.sqrt(depthOut.length),ratio=n/side;
    if(!Number.isInteger(ratio)||ratio<1)throw Error('Invalid tree shadow depth size');
    for(let y=0;y<side;y++)for(let x=0;x<side;x++){
      let z=-Infinity;
      for(let j=0;j<ratio;j++)for(let i=0;i<ratio;i++)z=Math.max(z,depth[(y*ratio+j)*n+x*ratio+i]);
      depthOut[y*side+x]=Number.isFinite(z)?1+Math.round(clamp(.5+.5*z/s.radius,0,1)*254):0;
    }
  }
  return pixels;
}
function packGeometry(tree,s){
  const a={positions:[],normals:[],uv:[],colors:[],parts:[],indices:[]};
  for(let j=0;j<tree.children.length;j++){
    const m=tree.children[j],g=m.geometry,{position:p,normal,uv,color}=g.attributes,offset=a.positions.length/3;
    for(let i=0;i<p.count;i++){
      a.positions.push(p.getX(i)*s.scale,(p.getY(i)-s.base)*s.scale,p.getZ(i)*s.scale);
      a.normals.push(normal.getX(i),normal.getY(i),normal.getZ(i));
      a.uv.push(uv.getX(i),uv.getY(i));
      for(let k=0;k<3;k++)a.colors.push(Math.round(255*clamp(color?color.array[i*color.itemSize+k]:1,0,1)));
      a.parts.push(m.name==='bark'?0:1);
    }
    for(const k of g.index.array)a.indices.push(k+offset);
  }
  // Some regenerated low-detail crowns exceed the source model's bounds.
  // Preserve the shape while correcting scale and root placement to [0,1].
  let minY=Infinity,maxY=-Infinity;
  for(let i=1;i<a.positions.length;i+=3){minY=Math.min(minY,a.positions[i]);maxY=Math.max(maxY,a.positions[i]);}
  if(minY<-.08||maxY>1.15||maxY<.8){const k=1/Math.max(.001,maxY-minY);for(let i=0;i<a.positions.length;i+=3){a.positions[i]*=k;a.positions[i+1]=(a.positions[i+1]-minY)*k;a.positions[i+2]*=k;}}
  const n=a.positions.length/3;
  return {triangles:a.indices.length/3,n,buffers:[new Float32Array(a.positions),new Float32Array(a.normals),new Float32Array(a.uv),new Uint8Array(a.colors),new Uint8Array(a.parts),new Uint32Array(a.indices)]};
}

function packModels(models){
  const header=4+models.length*8;
  const buffer=new ArrayBuffer(header+models.reduce((n,m)=>n+m.buffers.reduce((a,b)=>a+b.byteLength,0),0));
  const view=new DataView(buffer);view.setUint32(0,models.length,true);
  let offset=header;
  models.forEach((m,i)=>{
    view.setUint32(4+i*8,m.n,true);view.setUint32(8+i*8,m.triangles*3,true);
    for(const a of m.buffers){new Uint8Array(buffer,offset,a.byteLength).set(new Uint8Array(a.buffer,a.byteOffset,a.byteLength));offset+=a.byteLength;}
  });
  return buffer;
}
function detailModels(tree,s,starter=false,shrub=false){
  const recipes=shrub?[[.055,5500],[.018,2400],[.003,850]]:starter?[[.075,10000],[.025,4200],[.003,1500]]:[[.065,8500],[.014,3200],[.002,1100]];
  return recipes.map(([ratio,budget])=>{
    let lod=createMeshLOD(tree,ratio);
    try{
      let model=packGeometry(lod,s);
      if(model.triangles>budget&&ratio>.001){lod.dispose();lod=createMeshLOD(tree,Math.max(.001,ratio*.4));model=packGeometry(lod,s);}
      return model;
    }finally{lod.dispose();}
  });
}
function generateMeshes(name,seed=1,fullShape=false,starter=false,shrub=false){
  const tree=make(name,seed,fullShape);
  try{const models=detailModels(tree,shape(tree),starter,shrub);return {model:packModels(models),triangles:models.map(m=>m.triangles),meshVersion:1};}finally{tree.dispose();}
}
function generate(name, {shrub=false, meshes=true, starter=false, fullShape=shrub,seed=1,singleLOD=false,atlasSize=N,shadowDepth=false,detail=false,leafClusters=true}={}){
  const tree=make(name,seed,fullShape);
  try{
    const s=shape(tree),models=[];
    if(detail)models.push(...detailModels(tree,s,starter,shrub));
    else if(meshes&&!shrub)for(const [ratio,budget] of (starter?[[.025,4200],[.008,2100],[.001,1300]]:[[.014,3200],[.004,1600],[.001,950]]).slice(0,singleLOD?1:3)){
      let lod=createMeshLOD(tree,ratio);
      try{
        let model=packGeometry(lod,s);
        if(model.triangles>budget&&ratio>.001){lod.dispose();lod=createMeshLOD(tree,ratio*.4);model=packGeometry(lod,s);}
        models.push(model);
      }finally{lod.dispose();}
    }
    // Re-rasterize the actual procedural geometry at the requested view
    // resolution. Bark and leaf source artwork remains the original 128px;
    // only the view silhouette is higher resolution, not an upscaled bake.
    const depth=shadowDepth?new Uint8Array(N*N*(directions.length+2)):null;
    const leafAtlas=fromTexture(tree.children[1],atlasSize);
    if(leafClusters)clusterLeafAtlas(tree,leafAtlas,atlasSize);
    const imgs=[fromTexture(tree.children[0],atlasSize),leafAtlas,...directions.map(([a,e],i)=>bake(tree,s,a,e,atlasSize,null,depth?.subarray((i+2)*N*N,(i+3)*N*N)))];
    const rgba=new Uint8Array(atlasSize*atlasSize*4*imgs.length);
    imgs.forEach((im,i)=>rgba.set(im,i*atlasSize*atlasSize*4));
    return {rgba:rgba.buffer,...(detail?{meshVersion:1}:{}),...(depth?{shadowDepth:depth.buffer}:{}),...(atlasSize===N?{}:{size:atlasSize}),model:models.length?packModels(models):null,radius:s.radius,width:s.width,triangles:models.map(m=>m.triangles)};
  }finally{tree.dispose();}
}
function generateShadowDepth(name,seed=1,fullShape=false){
  const tree=make(name,seed,fullShape);
  try{const s=shape(tree),depth=new Uint8Array(N*N*(directions.length+2));
    directions.forEach(([a,e],i)=>bake(tree,s,a,e,N,null,depth.subarray((i+2)*N*N,(i+3)*N*N)));
    return depth.buffer;
  }finally{tree.dispose();}
}
return {make,shape,bake,fromTexture,packGeometry,packModels,generate,generateMeshes,generateShadowDepth};
}
