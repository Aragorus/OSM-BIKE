import * as T from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {METRES_PER_WORLD_UNIT as M} from './units.js';
import {TILE_SIZE} from './adt.js?v=river3';
import {Cover} from './earth-cover.js?v=ground-parallax-safe1';
import {CELLS} from './dolomites-grid.js';

// Only the original prepared island needs its historical DEM offset.
// Live beach geometry and the ocean share a zero-metre waterline.
const level=.55/M, step=TILE_SIZE/CELLS, radius=164, stride=2*radius+1;
const deep=32/M;

// The DEM has no bathymetry. Use a distance transform across the loaded
// shoreline, with enough extra samples to avoid seams at the mesh edges.
function depths(field,cx,cz,tiles){
  field.fill(deep);
  for(const {data:{grid}} of tiles.values()){
    if(!grid)continue;
    const i=Math.round(grid.east/step)-cx+radius,j=Math.round(grid.north/step)-cz+radius;
    if(i<0||j<0||i-CELLS>=stride||j-CELLS>=stride)continue;
    for(let y=Math.max(0,j-stride+1);y<=Math.min(CELLS,j);y++){
      for(let x=Math.max(0,i-stride+1);x<=Math.min(CELLS,i);x++){
        const height=grid.values[y*(CELLS+1)+x],k=(j-y)*stride+i-x;
        if(grid.cover){
          // Drive swell and foam from actual bed depth in the surf zone.
          // Further out the distance transform estimates open-water depth.
          const cell=Math.min(255,y*4)*256+Math.min(255,x*4);
          if(grid.cover[cell]!==Cover.ocean&&!grid.surf?.[cell])field[k]=0;
          else if(height>-4.99/M)field[k]=Math.min(field[k],Math.max(0,-height));
        }else if(height>=level)field[k]=0;
      }
    }
  }
  const increment=.21*step, diagonal=increment*Math.SQRT2;
  for(const s of [1,-1]){
    for(let y=1;y<stride-1;y++)for(let x=1;x<stride-1;x++){
      const k=s===1?y*stride+x:field.length-1-y*stride-x,prev=k-s*stride;
      field[k]=Math.min(field[k],field[k-s]+increment,field[prev]+increment,
        field[prev-1]+diagonal,field[prev+1]+diagonal);
    }
  }
}

// The shared Outlands material owns the wave clock, lighting, haze and user
// settings. Only the surface geometry belongs to the Mallorca scene.
export function mediterranean(material,loadOcean=null){
  const map=loadOcean?mappedSea(material,loadOcean,()=>{dirty=true;}):null;
  const offsets=[0];
  for(let i=1;i<=48;i++)offsets.push(i/2);
  for(let i=25;i<=144;i++)offsets.push(i);
  const outer=map?3600:3200;
  for(let i=154;i<outer;i*=1.32)offsets.push(i);
  offsets.push(outer);
  const axis=[...offsets.slice(1).reverse().map(v=>-v),...offsets];
  const n=axis.length,geometry=new T.PlaneGeometry(1,1,n-1,n-1);
  geometry.deleteAttribute('normal');geometry.deleteAttribute('uv');
  const pos=geometry.attributes.position;
  // PlaneGeometry rows progress along +Z, yielding upward-facing triangles.
  for(let j=0;j<n;j++)for(let i=0;i<n;i++)pos.setXYZ(j*n+i,axis[i]*step*M,0,axis[j]*step*M);
  function attribute(name,size){
    const a=new T.BufferAttribute(new Float32Array(n*n*size),size);
    geometry.setAttribute(name,a);
    return a;
  }
  const depth=attribute('liquidThickness',1),gradient=attribute('liquidShoreGradient',2);
  geometry.setAttribute('liquidShoreDepth',depth);
  const zero=attribute('liquidDepth',1);
  geometry.setAttribute('liquidAuthoredTint',zero);
  attribute('liquidNearColor',3);
  geometry.setAttribute('liquidFarColor',geometry.attributes.liquidNearColor);
  attribute('liquidFlow',2);
  const mesh=new T.Mesh(geometry,map?.material??material);
  mesh.visible=!map;
  mesh.name=map?'OSM Ocean':'Mediterranean';mesh.renderOrder=10;
  const field=new Float32Array(stride*stride);
  let prevX,prevZ,dirty=true;
  function sample(x,z){
    const i=Math.floor(x),j=Math.floor(z),u=x-i,v=z-j,k=(j+radius)*stride+i+radius;
    return (field[k]*(1-u)+field[k+1]*u)*(1-v)+(field[k+stride]*(1-u)+field[k+stride+1]*u)*v;
  }
  function update(wx,wz,tiles){
    const cx=Math.round(wx/(step*8))*8,cz=Math.round(wz/(step*8))*8;
    if(!dirty&&cx===prevX&&cz===prevZ)return;
    prevX=cx;prevZ=cz;dirty=false;
    mesh.position.set(cx*step*M,map?0:level*M,cz*step*M);
    if(map){
      mesh.visible=map.update(wx,wz,tiles);
      if(!mesh.visible)return;
    }
    depths(field,cx,cz,tiles);
    for(let j=0;j<n;j++)for(let i=0;i<n;i++){
      const k=j*n+i,x=axis[i],z=axis[j],edge=Math.max(Math.abs(x),Math.abs(z));
      if(edge>144){depth.setX(k,deep);gradient.setXY(k,0,0);continue;}
      const mix=T.MathUtils.smoothstep(edge,138,144);
      depth.setX(k,T.MathUtils.lerp(sample(x,z),deep,mix));
      const scale=(1-mix)/(2*step);
      gradient.setXY(k,(sample(x+1,z)-sample(x-1,z))*scale,(sample(x,z+1)-sample(x,z-1))*scale);
    }
    depth.needsUpdate=gradient.needsUpdate=true;
  }
  return {mesh,update,get offshore(){return mesh.visible?map?.offshore:null;},invalidate(){dirty=true;},dispose(){geometry.dispose();map?.dispose();}};
}

// The shared ocean renderer uses world coordinates in yards. Its wave,
// lighting and settings uniforms stay live. Only this instance clips to OSM.
// Summed land mask. Only remove a triangle if its entire bounding box and
// one extra texel on all sides are covered by the active offshore map.
export function offshoreCoverage({mask,width,east,north,span}){
  const n=width+1,k=width/span,land=new Uint32Array(n*n);
  for(let j=0;j<width;j++){
    let sum=0;
    for(let i=0;i<width;i++){
      if(mask[j*width+i]!==Cover.ocean)sum++;
      land[(j+1)*n+i+1]=sum+land[j*n+i+1];
    }
  }
  return (left,bottom,right,top)=>{
    const a=Math.floor((east-right)*k)-1,b=Math.floor((north-top)*k)-1;
    const c=Math.floor((east-left)*k)+2,d=Math.floor((north-bottom)*k)+2;
    return a>=0&&b>=0&&c<=width&&d<=width&&
      land[d*n+c]-land[b*n+c]-land[d*n+a]+land[b*n+a]===0;
  };
}
function mappedSea(base,load,changed){
  const material=base.clone(),side=9,res=128,n=side*res;
  const pixels=new Uint8Array(n*n);
  const texture=new T.DataTexture(pixels,n,n,T.RedFormat);
  texture.magFilter=T.LinearFilter;
  const rect=new T.Vector3(),outer=new T.Vector3();
  const far={value:null};
  material.uniforms={...base.uniforms,uOceanMap:{value:texture},uOceanRect:{value:rect},
    uOffshore:far,uOffshoreRect:{value:outer}};
  material.fragmentShader=`
    uniform sampler2D uOceanMap,uOffshore;
    uniform vec3 uOceanRect,uOffshoreRect;
    bool onMap(vec2 uv){return all(greaterThanEqual(uv,vec2(0.)))&&all(lessThan(uv,vec2(1.)));}
  `+material.fragmentShader.replace('void main(){',`void main(){
    vec2 seaUV=(uOceanRect.xy-vWorld.xz)*uOceanRect.z;
    // 0 is dry, 1 is salt water and 0.5 means a pending tile.
    float sea=onMap(seaUV)?texture2D(uOceanMap,seaUV).r:.5;
    if(abs(sea-.5)<.01){
      vec2 farUV=(uOffshoreRect.xy-vWorld.xz)*uOffshoreRect.z;
      sea=onMap(farUV)?texture2D(uOffshore,farUV).r*255.:0.;
    }
    if(sea<.5)discard;
  `);
  // There is no seabed to blend through beyond the offshore cut.
  material.fragmentShader=material.fragmentShader.replace('gl_FragColor=vec4(color,alpha);',
    'gl_FragColor=vec4(color,mix(alpha,1.,smoothstep(1200.,1500.,length(fogRay.xz)*.9144)));');
  let cx=Infinity,cz=Infinity,busy=false,closed=false,retry=0,hasFar=false;
  let previous=[],lastX,lastZ,offshore=null;
  function update(wx,wz,tiles){
    const x=wx*M,z=wz*M;
    if(!busy&&performance.now()>=retry&&Math.hypot(x-cx,z-cz)>2900){
      busy=true;
      load(x,z).then(({mask,east,north,span,width})=>{
        if(closed)return;
        cx=x;cz=z;
        far.value?.dispose();
        far.value=new T.DataTexture(mask,width,width,T.RedFormat);
        far.value.needsUpdate=true;
        outer.set(east/M,north/M,M/span);
        hasFar=mask.includes(Cover.ocean);
        offshore=hasFar?offshoreCoverage({mask,width,east,north,span}):null;
        changed();
      }).catch(e=>{
        retry=performance.now()+30000;
        if(!closed&&e.name!=='AbortError')console.warn('Offshore coverage delayed',e);
      }).finally(()=>{busy=false;});
    }
    const a=Math.floor(32-wx/TILE_SIZE)-4,b=Math.floor(32-wz/TILE_SIZE)-4;
    const moved=a!==lastX||b!==lastZ;
    lastX=a;lastZ=b;
    rect.set((32-a)*TILE_SIZE,(32-b)*TILE_SIZE,1/(side*TILE_SIZE));
    let any=false,dirty=false;
    for(let j=0;j<side;j++)for(let i=0;i<side;i++){
      const grid=tiles.get((a+i)+'/'+(b+j))?.data.grid,k=j*side+i;
      const wet=grid?.hasOcean||grid?.hasSurf;
      if(wet)any=true;
      if(!moved&&previous[k]===grid)continue;
      previous[k]=grid;dirty=true;
      for(let v=0;v<res;v++){
        const start=(j*res+v)*n+i*res;
        if(!wet)pixels.fill(grid?0:128,start,start+res);
        else for(let u=0;u<res;u++){
          // Let the water plane intersect the sloping beach. Hard clipping
          // at the map edge would expose its underside above the sand.
          const i=(2*v+1)*256+2*u+1;
          pixels[start+u]=grid.cover[i]===Cover.ocean||grid.surf?.[i]?255:0;
        }
      }
    }
    if(dirty)texture.needsUpdate=true;
    return any||hasFar;
  }
  return {material,update,get offshore(){return offshore;},dispose(){closed=true;far.value?.dispose();texture.dispose();material.dispose();}};
}
