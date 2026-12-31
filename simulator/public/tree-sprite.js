import {treeBand,treeFadeVertex,treeDither,faceTree} from './tree-lod.js';
import * as T from './vendor/three.module.js?v=0.1.0-alpha.3-outland';

// Orthographic cutout baked once per shared species from its actual branches,
// including leaf transparency. No per-tile canvas or GPU readback.
export function treeSprite(model,atlas){
  const n=96,rgba=new Uint8Array(n*n*4),depth=new Float32Array(n*n).fill(-Infinity);
  const {position:p,color:c,uv,woody}=model.attributes,idx=model.index?.array;
  const pixels=atlas.image.data;
  const width=2*Math.max(.2,-model.boundingBox.min.x,model.boundingBox.max.x)*1.04;
  const x=i=>n*(.5+p.getX(i)/width),y=i=>n*(p.getY(i)+.06)/1.07;
  for(let k=0;k<(idx?.length??p.count);k+=3){
    const a=idx?idx[k]:k,b=idx?idx[k+1]:k+1,d=idx?idx[k+2]:k+2;
    const ax=x(a),ay=y(a),bx=x(b),by=y(b),cx=x(d),cy=y(d);
    const det=(by-cy)*(ax-cx)+(cx-bx)*(ay-cy);
    if(Math.abs(det)<.001)continue;
    const bark=uv?uv.getX(a)>.75&&uv.getY(a)>.5:woody.getX(a);
    const right=Math.min(n-1,Math.max(ax,bx,cx)),top=Math.min(n-1,Math.max(ay,by,cy));
    for(let j=Math.max(0,Math.floor(Math.min(ay,by,cy)));j<=top;j++)
      for(let i=Math.max(0,Math.floor(Math.min(ax,bx,cx)));i<=right;i++){
        const s=((by-cy)*(i+.5-cx)+(cx-bx)*(j+.5-cy))/det;
        const t=((cy-ay)*(i+.5-cx)+(ax-cx)*(j+.5-cy))/det,u=1-s-t;
        if(s<0||t<0||u<0)continue;
        const at=j*n+i,z=p.getZ(a)*s+p.getZ(b)*t+p.getZ(d)*u;
        if(z<depth[at])continue;
        const tex=uv?4*(Math.floor(1024*(uv.getX(a)*s+uv.getX(b)*t+uv.getX(d)*u))+
          1024*Math.floor(512*(uv.getY(a)*s+uv.getY(b)*t+uv.getY(d)*u))):0;
        if(uv&&pixels[tex+3]<92)continue;
        depth[at]=z;
        for(let l=0;l<3;l++){
          const value=c.array[3*a+l]*s+c.array[3*b+l]*t+c.array[3*d+l]*u;
          rgba[4*at+l]=Math.min(255,value*(uv?pixels[tex+l]:255)*(bark?1:1.08));
        }
        rgba[4*at+3]=255;
      }
  }
  // Leave transparent texels black. Each automatic mip is then an
  // alpha-weighted RGB sum, recovered after filtering in the shader.
  const map=new T.DataTexture(rgba,n,n);
  map.minFilter=T.LinearMipmapLinearFilter;map.magFilter=T.LinearFilter;
  map.generateMipmaps=true;map.needsUpdate=true;
  const g=new T.PlaneGeometry(width,1.07).translate(0,.475,0);
  return [g,map];
}

export function spriteMaterial(map,band=treeBand,only=false,range=null){
  const mat=new T.MeshLambertMaterial({map,side:T.DoubleSide,shadowSide:T.DoubleSide,alphaTest:.16});
  mat.onBeforeCompile=shader=>{
    shader.uniforms.uFoliageBand=range??{value:new T.Vector4(...band)};
    shader.vertexShader='uniform vec4 uFoliageBand; varying vec2 vLeaves;\n'+shader.vertexShader
      .replace('#include <begin_vertex>',faceTree+treeFadeVertex)
      .replace('#include <defaultnormal_vertex>',`
        vec3 transformedNormal=normalize(mat3(viewMatrix)*vec3(0.,1.,.04));
      `);
    shader.fragmentShader='varying vec2 vLeaves;\n'+shader.fragmentShader
      .replace('#include <map_fragment>',`
        vec4 treeTex=texture2D(map,vMapUv,-.4);
        diffuseColor*=vec4(treeTex.rgb/max(treeTex.a,.16),treeTex.a);
      `)
      .replace('#include <alphatest_fragment>',only?treeDither(true).replace('pattern < vLeaves.x','false'):treeDither(false));
  };
  mat.customProgramCacheKey=()=> 'woodland-billboard-fade-'+band.join(',')+'-'+only;
  return mat;
}
