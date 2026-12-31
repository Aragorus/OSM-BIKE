import {gpuEnabled} from './gpu-runtime.js';
import {createNativeHorizon} from './gpu-horizon-material.js';
import {detailSide} from './terrain-detail.js?v=regional-landscape1';
import {terrainLightGLSL} from './terrain-colour.js';
import {vistaUniforms,vistaGLSL} from './vista-material.js?v=range30k1';
import {reliefColour} from './terrain-palette.js?v=ground-parallax-safe1';
import * as T from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {METRES_PER_WORLD_UNIT as M} from './units.js';

import {TILE_SIZE} from './adt.js?v=river3';
import {gridHeight,CELLS,SUBDIVISIONS} from './dolomites-grid.js';
import {karstGLSL} from './hillside.js?v=ground-parallax-safe1';
import {canopyUniforms,canopyGLSL} from './dolomites-canopy.js';
import {alpineSnowGLSL} from './dolomites-snow.js?v=snow1';
import {snowMinHeight,snowEvidenceGLSL} from './snow-classification.js';

export async function loadHorizon(revision,dir=new URL('./data/dolomites/',import.meta.url)){
  const [meta,raw]=await Promise.all(['json','bin'].map(async ext=>{
    const response=await fetch(new URL('horizon.'+ext,dir));
    if(!response.ok)throw Error('Missing horizon '+ext);
    return ext==='json'?response.json():response.arrayBuffer();
  }));
  if(meta.revision!==revision||raw.byteLength!==meta.cols*meta.rows*2)throw Error('Rebuild Dolomites horizon');
  return {...meta,heights:new Int16Array(raw)};
}

// Both prepared and live backdrops have eight coarse cells per ride tile.
// Remove covered cells and fan each exposed border out to the exact tyre
// surface, including the 4x road subdivisions at a tile edge.
function stitch(bx,bz,cell,covered,vertices,colors,normals,offsetX,offsetZ,size=8){
  const indices=[],baseX=bx*cell,baseZ=bz*cell;
  // At most ten by ten tile lookups even on the refined mesh.
  const neighbors=[];
  for(let j=-1;j<=8;j++)for(let i=-1;i<=8;i++)
    neighbors.push(covered.get((bx*8+i)+'/'+(bz*8+j)));
  const tile=(i,j)=>neighbors[(Math.floor(j/size)+1)*10+Math.floor(i/size)+1];
  const stride=cell+1;
  function sample(g,i,j){
    const u=(baseX+i)/size,v=(baseZ+j)/size;
    return gridHeight(g,(u+offsetX)*TILE_SIZE,(v+offsetZ)*TILE_SIZE);
  }
  function extra(a,b,t,h){
    const id=vertices.length/3;
    for(const attr of [vertices,colors,normals])for(let k=0;k<3;k++)
      attr.push(attr[a*3+k]*(1-t)+attr[b*3+k]*t);
    if(h!=null)vertices[id*3+1]=h;
    return id;
  }
  for(let j=0;j<=cell;j++)for(let i=0;i<=cell;i++){
    if(i%size&&j%size)continue;
    const g=tile(i,j)||tile(i-1,j)||tile(i,j-1)||tile(i-1,j-1);
    if(g)vertices[3*(j*stride+i)+1]=sample(g,i,j);
  }
  for(let j=0;j<cell;j++)for(let i=0;i<cell;i++){
    if(tile(i,j))continue;
    const a=j*stride+i,b=a+stride,c=b+1,d=a+1;
    const left=tile(i-1,j),top=tile(i,j+1),right=tile(i+1,j),bottom=tile(i,j-1);
    if(!left&&!top&&!right&&!bottom){indices.push(a,b,d,d,b,c);continue;}
    const center=extra(b,d,.5);
    function edge(start,end,g,x,z,dx,dz){
      const count=g?CELLS*(g.roadbed?SUBDIVISIONS:1)/size:1;
      let prev=start;
      for(let k=1;k<count;k++){
        const t=k/count,id=extra(start,end,t,sample(g,x+t*dx,z+t*dz));
        indices.push(center,prev,id);prev=id;
      }
      indices.push(center,prev,end);
    }
    edge(a,b,left,i,j,0,1);edge(b,c,top,i,j+1,1,0);
    edge(c,d,right,i+1,j+1,0,-1);edge(d,a,bottom,i+1,j,-1,0);
  }
  return indices;
}

// Keep the full index in CPU memory. Compact the visible triangles into
// the existing GPU buffer so a new mask can restore any previously cut area.
export function cutOffshore(geo,origin,coverage,wx,wz){
  const attr=geo.index,ids=attr.array,p=geo.attributes.position.array;
  const full=geo.userData.uncut??ids;
  let count=0;
  for(let k=0;k<full.length;k+=3){
    const a=3*full[k],b=3*full[k+1],c=3*full[k+2];
    if(coverage&&p[a+1]<0&&p[b+1]<0&&p[c+1]<0){
      const x0=(Math.min(p[a],p[b],p[c])+origin.x)*M,x1=(Math.max(p[a],p[b],p[c])+origin.x)*M;
      const z0=(Math.min(p[a+2],p[b+2],p[c+2])+origin.z)*M,z1=(Math.max(p[a+2],p[b+2],p[c+2])+origin.z)*M;
      const dx=Math.max(0,x0-wx,wx-x1),dz=Math.max(0,z0-wz,wz-z1);
      if(dx*dx+dz*dz>1700**2&&coverage(x0,z0,x1,z1)){
        if(!geo.userData.uncut)geo.userData.uncut=ids.slice();
        continue;
      }
    }
    ids[count++]=full[k];ids[count++]=full[k+1];ids[count++]=full[k+2];
  }
  if(count!==ids.length||geo.userData.uncut){
    attr.needsUpdate=true;geo.setDrawRange(0,count);
    if(count===ids.length)delete geo.userData.uncut;
  }
  return count;
}

// The low-resolution backdrop never participates in wheel, camera or route sampling.
export function createHorizon(data,origin,textures){
  const {cols,rows,step,range,x,z,heights,axis}=data;
  const at=i=>axis?axis[i]:i*step;
  const spacing=i=>(at(Math.min(cols-1,i+1))-at(Math.max(0,i-1)))/(i===0||i===cols-1?1:2);
  const vista=vistaUniforms(textures);
  let ownsPhoto=false,photoStart=0,localStart=0,regionalProviders=[];
  function setDetailPhoto({canvas,bounds,providers=[]}){
    regionalProviders=providers;
    vista.uLocalNAIP.value=providers.includes('naip');
    const map=new T.CanvasTexture(canvas);
    map.flipY=false;map.colorSpace=T.SRGBColorSpace;
    const previous=vista.uLocalMap.value;
    vista.uLocalMap.value=map;vista.uLocalRect.value.fromArray(bounds);
    localStart=previous?-Infinity:performance.now();
    ownsPhoto=true;previous?.dispose();
  }
  function clearDistantPhoto(){
    vista.uDistantMap.value?.dispose();vista.uDistantMask.value?.dispose();
    vista.uDistantMap.value=null;vista.uDistantMask.value=null;vista.uDistantRange.value=0;
  }
  function setDistantPhoto({canvas,bounds,times,width,height,range,started}){
    if(vista.uDistantMap.value?.image!==canvas){
      clearDistantPhoto();
      const map=new T.CanvasTexture(canvas);map.flipY=false;map.colorSpace=T.SRGBColorSpace;
      const mask=new T.DataTexture(times,width,height,T.RGBAFormat);
      mask.minFilter=mask.magFilter=T.NearestFilter;mask.generateMipmaps=false;
      vista.uDistantMap.value=map;vista.uDistantMask.value=mask;
      vista.uDistantRect.value.fromArray(bounds);vista.uDistantTiles.value.set(width,height);
      vista.uDistantRange.value=range;vista.uDistantStart.value=started/1000;
    }
    vista.uDistantMap.value.needsUpdate=true;vista.uDistantMask.value.needsUpdate=true;
    vista.uDistantClock.value=performance.now()/1000;ownsPhoto=true;
  }
  function setBackdrop({canvas,bounds}){
    const map=new T.CanvasTexture(canvas);
    map.flipY=false;map.colorSpace=T.SRGBColorSpace;
    const previous=vista.uVistaMap.value;
    vista.uVistaMap.value=map;vista.uVistaRect.value.fromArray(bounds);
    photoStart=previous?-Infinity:performance.now();
    ownsPhoto=true;previous?.dispose();
  }
  function inheritBackdrop(previous){
    if(previous?.releaseBackdrop?.()===vista){ownsPhoto=true;photoStart=localStart=-Infinity;regionalProviders=previous.regionalProviders??[];}
  }
  function releaseBackdrop(){
    if(!ownsPhoto)return null;
    ownsPhoto=false;return vista;
  }
  const root=new T.Group(),blocks=new Map(),cell=64,span=cell*step;
  root.name='Dolomites relief';root.userData.loadFadeManaged=true;
  const material=gpuEnabled?createNativeHorizon(textures,origin):new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
  const index=[],covered=new Map(),dirty=new Set();
  const offsetX=Math.round(x/(TILE_SIZE*M)),offsetZ=Math.round(z/(TILE_SIZE*M));
  function setTile(grid,visible=true){
    if(!grid)return;
    const i=Math.round(grid.east/TILE_SIZE)-1-offsetX,j=Math.round(grid.north/TILE_SIZE)-1-offsetZ;
    const key=i+'/'+j;
    if(visible)covered.set(key,grid);
    else covered.delete(key);
    for(let b=Math.floor((j-1)/8);b<=Math.floor((j+1)/8);b++)
      for(let a=Math.floor((i-1)/8);a<=Math.floor((i+1)/8);a++)dirty.add(a+'/'+b);
  }
  for(let j=0;j<cell;j++)for(let i=0;i<cell;i++){
    const a=j*(cell+1)+i;
    index.push(a,a+cell+1,a+1,a+1,a+cell+1,a+cell+2);
  }
  const altitude=(i,j)=>heights[Math.max(0,Math.min(rows-1,j))*cols+Math.max(0,Math.min(cols-1,i))]*.25;
  function make(bx,bz){
    // Refine only the four central blocks of live, extended relief. Use
    // the same tile mask and edge fans as the original mesh, never stack
    // a second surface over the road or the water.
    const refined=data.detail&&bx>=3&&bx<=4&&bz>=3&&bz<=4;
    const factor=refined?2:1,side=cell*factor;
    const level=refined?(i,j)=>data.detail[Math.max(0,Math.min(256,j-384))*detailSide+Math.max(0,Math.min(256,i-384))]:altitude;
    const axisAt=refined?i=>at(192)+(i-384)*step*.5:at;
    const interval=refined?()=>step*.5:spacing;
    const vertices=[],colors=[],normals=[],c=new T.Color(),n=new T.Vector3();
    for(let j=bz*side;j<=bz*side+side;j++)for(let i=bx*side;i<=bx*side+side;i++){
      const h=level(i,j);
      n.set((level(i-1,j)-level(i+1,j))/interval(i),2,(level(i,j-1)-level(i,j+1))/interval(j)).normalize();
      const slope=1-n.y;
      reliefColour(h,slope,textures.island,c);
      // Keep zero-height offshore cells just below the water plane.
      let surface=h===0?-1.5:h;
      if(refined&&((i%2&&(j===384||j===640))||(j%2&&(i===384||i===640)))){
        const a=level(i-i%2,j-j%2),b=level(i+i%2,j+j%2);
        surface=((a===0?-1.5:a)+(b===0?-1.5:b))*.5;
      }
      vertices.push((x+axisAt(i))/M-origin.x,surface/M,(z+axisAt(j))/M-origin.z);
      colors.push(c.r,c.g,c.b);normals.push(n.x,n.y,n.z);
    }
    let nearby=false;
    for(let j=bz*8-1;j<=bz*8+8&&!nearby;j++)for(let i=bx*8-1;i<=bx*8+8;i++)
      if(covered.has(i+'/'+j)){nearby=true;break;}
    const triangles=nearby||refined?stitch(bx,bz,side,covered,vertices,colors,normals,offsetX,offsetZ,8*factor):index;
    const geo=new T.BufferGeometry();
    for(const [key,values] of Object.entries({position:vertices,color:colors,normal:normals}))
      geo.setAttribute(key,new T.Float32BufferAttribute(values,3));
    geo.setIndex(triangles);
    const mesh=new T.Mesh(geo,material);
    mesh.name='Mountain relief '+bx+'/'+bz;mesh.matrixAutoUpdate=false;
    root.add(mesh);return mesh;
  }
  if(!gpuEnabled)material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,canopyUniforms(textures),vista);
    shader.uniforms.uSnowMinHeight={value:snowMinHeight(data.latitude??textures.snowLatitude)};
    shader.uniforms.uSnowOrigin={value:new T.Vector2(origin.x*M,origin.z*M)};
    shader.uniforms.uMountainTextures={value:textures.terrain};
    shader.vertexShader='varying vec3 reliefNormal; varying vec3 reliefPoint; varying float reliefRange;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      reliefNormal=normal;
      reliefPoint=position*.9144;
      reliefRange=length(position.xz-cameraPosition.xz)*.9144;

    `);
    shader.fragmentShader=(textures.canopy?'':'#define OMIT_CANOPY_MASK\n')+terrainLightGLSL+vistaGLSL+snowEvidenceGLSL+alpineSnowGLSL+canopyGLSL+karstGLSL+'uniform vec2 uSnowOrigin; varying vec3 reliefNormal; uniform highp sampler2DArray uMountainTextures; varying vec3 reliefPoint; varying float reliefRange;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec3 mountain=reliefPoint;
      mountain.xz+=uSnowOrigin;
      vec3 normalM=normalize(reliefNormal);
      float cliff=mountainRockBlend(1.-abs(normalM.y),alpineNoise(mountain.xz/14.+mountain.y*.023));
      if(cliff>.001)diffuseColor.rgb=mix(diffuseColor.rgb,karst(mountain,normalM,uMountainTextures,.51),cliff);
      diffuseColor.rgb=woodedSlope(diffuseColor.rgb,mountain,normalM,reliefRange);
      float climate=snowClimate(mountain.y);
      if(climate>.001)diffuseColor.rgb=alpineCover(diffuseColor.rgb,mountain,normalM,reliefRange,climate*vistaSnow(mountain.xz));
      diffuseColor.rgb=vistaColour(diffuseColor.rgb,mountain.xz,renderRangeDistance(mountain.xz),1.-normalM.y);
    `).replace('#include <opaque_fragment>',`
      // Vary the sampling scale to avoid a visible repeating grid on distant slopes.
      vec2 ridgeUV=reliefPoint.xz+reliefPoint.y*vec2(.17,.65);
      vec3 crag=texture(uMountainTextures,vec3(ridgeUV/88.5,4.)).rgb;
      vec3 shadowRock=texture(uMountainTextures,vec3(ridgeUV.yx/215.,5.)).rgb;
      float grain=dot(crag,vec3(.3,.55,.15))*4.3+shadowRock.r*5.4;
      outgoingLight*=mix(clamp(.65+grain,.7,1.42),1.,max(smoothstep(.38,.7,diffuseColor.g),smoothstep(1000.,3600.,reliefRange)));
      outgoingLight=terrainLight(outgoingLight,reliefRange);
      #include <opaque_fragment>`);
  };
  if(!gpuEnabled)material.customProgramCacheKey=()=> 'dolomites-relief-v10-rock-feather-'+Number(!!textures.canopy);
  let previous='',activeMask=null,cutX=Infinity,cutZ=Infinity;
  const pendingCuts=new Set();
  function update(wx,wz,mask=null,until=0){
    if(ownsPhoto){
      if(vista.uVistaMap.value)vista.uVistaAmount.value=T.MathUtils.smoothstep(performance.now()-photoStart,0,3200);
      if(vista.uLocalMap.value)vista.uLocalAmount.value=T.MathUtils.smoothstep(performance.now()-localStart,0,4000);
      if(vista.uDistantMap.value)vista.uDistantClock.value=performance.now()/1000;
    }
    if(mask!==activeMask){
      for(const m of blocks.values())if(m.geometry.userData.uncut)cutOffshore(m.geometry,origin,null,0,0);
      activeMask=mask;pendingCuts.clear();cutX=cutZ=Infinity;
      if(mask)for(const id of blocks.keys())pendingCuts.add(id);
    }
    if(mask&&Math.hypot(wx*M-cutX,wz*M-cutZ)>128){
      cutX=wx*M;cutZ=wz*M;
      for(const [id,m] of blocks){
        const [i,j]=id.split('/').map(Number);
        const dx=Math.max(0,Math.abs(x+(i+.5)*span-cutX)-span/2);
        const dz=Math.max(0,Math.abs(z+(j+.5)*span-cutZ)-span/2);
        if(dx*dx+dz*dz<2000**2)pendingCuts.add(id);
      }
    }
    let budget=2;
    for(const id of pendingCuts){
      pendingCuts.delete(id);
      const m=blocks.get(id);
      if(m&&mask)cutOffshore(m.geometry,origin,mask,cutX,cutZ);
      if(!--budget)break;
    }
    const cx=(wx*M-x)/span,cz=(wz*M-z)/span;
    const key=Math.floor(cx*4)+'/'+Math.floor(cz*4);
    if(key===previous&&!dirty.size)return true;
    for(const id of dirty){
      const m=blocks.get(id);
      if(m){root.remove(m);m.geometry.dispose();blocks.delete(id);}
    }
    dirty.clear();
    previous=key;
    const wanted=new Set();
    for(let j=0;j<(rows-1)/cell;j++)for(let i=0;i<(cols-1)/cell;i++){
      if(axis){
        // Physical bounds of the stretched cells, with one update interval of slack.
        const dx=Math.max(0,x+at(i*cell)-wx*M,wx*M-x-at((i+1)*cell));
        const dz=Math.max(0,z+at(j*cell)-wz*M,wz*M-z-at((j+1)*cell));
        if(dx*dx+dz*dz>(range+span*.4)**2)continue;
      }else if(Math.hypot(i+.5-cx,j+.5-cz)>range/span+1.15)continue;
      const id=i+'/'+j;wanted.add(id);
      if(!blocks.has(id)){
        blocks.set(id,make(i,j));if(mask)pendingCuts.add(id);
        if(until&&performance.now()>=until){previous='';return false;}
      }
    }
    for(const [id,m] of blocks)if(!wanted.has(id)){
      root.remove(m);m.geometry.dispose();blocks.delete(id);
    }
    return true;
  }
  // Build out of view, in short tasks. Stitch against the current tile set
  // immediately before the swap, since more tiles can arrive in the meantime.
  async function prepare(wx,wz,signal){
    while(!signal.aborted&&!update(wx,wz,null,performance.now()+2)){
      await new Promise(resolve=>setTimeout(resolve,0));
    }
    if(signal.aborted){dispose();return false;}
    return true;
  }
  if(!data.deferred)update(origin.x,origin.z);
  function dispose(){
    root.removeFromParent();for(const mesh of blocks.values())mesh.geometry.dispose();
    root.clear();blocks.clear();material.dispose();
    if(ownsPhoto){
      vista.uLocalMap.value?.dispose();vista.uLocalMap.value=null;vista.uLocalAmount.value=0;vista.uLocalNAIP.value=false;
      vista.uVistaMap.value?.dispose();vista.uVistaMap.value=null;vista.uVistaAmount.value=0;
      clearDistantPhoto();
      ownsPhoto=false;
    }
  }
  return {root,update,prepare,setTile,far:range/M,dispose,setBackdrop,setDetailPhoto,setDistantPhoto,clearDistantPhoto,inheritBackdrop,releaseBackdrop,get regionalProviders(){return regionalProviders;}};
}

