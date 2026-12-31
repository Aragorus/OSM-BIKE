import * as T from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {groundPbrGLSL,ROAD_PARALLAX_MATERIALS,PARALLAX_END_METRES} from './parallax-lab-pbr.js?v=1';
import {groundPbrUniforms,groundPbrTextureUniform,roadHeightUniform} from './parallax-lab-controls.js?v=1';
import {repeatMetres} from './local-ground.js?v=ground-parallax-safe1';
import {asphaltTintGLSL} from './asphalt-finish.js?v=ground-height2';
import {satelliteBlendGLSL,vistaUniforms} from './vista-uniforms.js?v=imageryblend1';
import {rangeFadeGLSL} from './render-range-fade.js';
import {terrainLightGLSL} from './terrain-colour.js?v=ortho1';
import {assetFadeClock} from './asset-fade.js?v=0.1.0-alpha.3-outland';

const M=.9144,FADE_END=PARALLAX_END_METRES,BUCKETS=32;
export const roadParallaxId=id=>ROAD_PARALLAX_MATERIALS.includes(id);
const slot=code=>code%40-1;
// Conservative coarse occupancy keeps only triangles touching selected roads.
// Copied vertex buffers are independent of the original terrain's GPU buffers.
export function roadParallaxGeometry(geometry,ids,size){
  const pos=geometry.getAttribute('position'),normal=geometry.getAttribute('normal'),uv=geometry.getAttribute('terrainUV'),index=geometry.index;
  if(!pos||!normal||!uv||!index||!ids?.length||ids.length!==size*size)return null;
  const occupied=new Uint8Array(BUCKETS*BUCKETS);
  const border=(size-512)/2;let count=0;
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    if(!roadParallaxId(slot(ids[y*size+x])))continue;
    const i=Math.max(0,Math.min(BUCKETS-1,Math.floor((x-border)*BUCKETS/512))),j=Math.max(0,Math.min(BUCKETS-1,Math.floor((y-border)*BUCKETS/512)));
    if(!occupied[j*BUCKETS+i]){occupied[j*BUCKETS+i]=1;count++;}
  }
  if(!count)return null;
  const positions=[],normals=[],uvs=[],indices=[],remap=new Map();
  const bucket=v=>Math.max(0,Math.min(BUCKETS-1,Math.floor(v*BUCKETS)));
  for(let k=0;k<index.count;k+=3){
    const a=index.getX(k),b=index.getX(k+1),c=index.getX(k+2);
    const loX=Math.max(0,bucket(Math.min(uv.getX(a),uv.getX(b),uv.getX(c)))-1);
    const hiX=Math.min(BUCKETS-1,bucket(Math.max(uv.getX(a),uv.getX(b),uv.getX(c)))+1);
    const loY=Math.max(0,bucket(Math.min(uv.getY(a),uv.getY(b),uv.getY(c)))-1);
    const hiY=Math.min(BUCKETS-1,bucket(Math.max(uv.getY(a),uv.getY(b),uv.getY(c)))+1);
    let include=false;
    for(let j=loY;j<=hiY&&!include;j++)for(let i=loX;i<=hiX;i++)if(occupied[j*BUCKETS+i]){include=true;break;}
    if(!include)continue;
    for(const v of [a,b,c]){
      let r=remap.get(v);
      if(r===undefined){
        r=positions.length/3;remap.set(v,r);
        positions.push(pos.getX(v),pos.getY(v),pos.getZ(v));normals.push(normal.getX(v),normal.getY(v),normal.getZ(v));
        uvs.push(uv.getX(v),uv.getY(v));
      }
      indices.push(r);
    }
  }
  if(!indices.length)return null;
  const result=new T.BufferGeometry();
  result.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  result.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
  result.setAttribute('terrainUV',new T.Float32BufferAttribute(uvs,2));
  result.setIndex(indices);result.computeBoundingBox();result.computeBoundingSphere();
  return result;
}

export function roadParallaxMaterial({base,textures,roads,roadMaterials,mapped,origin,detailVisibility,groundRelief,photoUniform,photoEnabled,photoStart}){
  const material=base.clone();
  // Exact same triangles. Depth test against the world; offset only to win
  // against the underlying terrain. Never change the collision mesh.
  material.vertexColors=false;material.transparent=true;material.forceSinglePass=true;material.opacity=1;
  material.depthWrite=false;material.polygonOffset=true;material.polygonOffsetFactor=-1;material.polygonOffsetUnits=-1;
  material.onBeforeCompile=shader=>{
    base.onBeforeCompile(shader);
    Object.assign(shader.uniforms,groundPbrUniforms(textures),vistaUniforms(textures),{
      uGroundPbr:groundPbrTextureUniform(textures),uRoadHeights:roadHeightUniform(textures),
      uRoadLand:{value:textures.terrain},uRoadMask:{value:roads},uRoadIds:{value:roadMaterials},
      uRoadMapped:{value:mapped},uRoadHasPortals:{value:mapped?.format===T.RGBAFormat},
      uRoadOrigin:{value:origin},uRoadChunk:detailVisibility,uRoadRelief:groundRelief,
      uRoadPhoto:photoUniform,uRoadPhotoEnabled:photoEnabled,uRoadPhotoStart:photoStart,uRoadClock:assetFadeClock
    });
    shader.vertexShader='attribute vec2 terrainUV; varying vec2 vRoadUV; varying vec3 vRoadNormal; varying float vRoadHeight;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvRoadUV=terrainUV; vRoadNormal=normal; vRoadHeight=position.y*.9144;');
    shader.fragmentShader='#define DOLO_PBR\n#define DOLO_PARALLAX\n#define DOLO_ROAD_HEIGHTS\n'+asphaltTintGLSL+groundPbrGLSL+satelliteBlendGLSL+rangeFadeGLSL+terrainLightGLSL+`
      uniform highp sampler2DArray uRoadLand;
      uniform sampler2D uRoadMask,uRoadIds,uRoadMapped,uRoadPhoto;
      uniform bool uRoadHasPortals,uRoadPhotoEnabled;
      uniform vec2 uRoadOrigin;
      uniform float uRoadChunk,uRoadRelief,uRoadPhotoStart,uRoadClock;
      varying vec2 vRoadUV; varying vec3 vRoadNormal; varying float vRoadHeight;
      const float roadRepeat[${repeatMetres.length}]=float[${repeatMetres.length}](${repeatMetres.map(n=>n.toFixed(2)).join(',')});
      int roadId(ivec2 ij,ivec2 last){return int(texelFetch(uRoadIds,clamp(ij,ivec2(0),last),0).r*255.+.5)%40-1;}
    `+shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      vec2 xz=uRoadOrigin-vRoadUV*487.68;
      vec2 dx=dFdx(xz),dy=dFdy(xz);
      float roadDist=length(vViewPosition)*.9144;
      float w=parallaxWeight(roadDist);
      if(uPbrLiveEnabled<.5||uRoadRelief<.001||w<.001||roadDist>=uPbrRange)discard;
      // Preserve holes cut into the terrain at tunnel entrances.
      if(uRoadHasPortals&&textureSize(uRoadMapped,0).x==258){
        vec2 roof=texture2D(uRoadMapped,(vRoadUV*256.+1.)/258.).ba;
        if(roof.x>0.&&vRoadHeight<dot(roof,vec2(65280.,255.))*.25-2048.)discard;
      }
      float size=float(textureSize(uRoadMask,0).x);
      vec2 maskUV=(vRoadUV-.5)*(512./size)+.5;
      float coverage=texture2D(uRoadMask,maskUV).a;
      if(coverage<.25)discard;
      vec2 texel=maskUV*size-.5,f=fract(texel);
      ivec2 ij=ivec2(floor(texel)),last=ivec2(int(size)-1);
      ivec4 ids=ivec4(roadId(ij,last),roadId(ij+ivec2(1,0),last),roadId(ij+ivec2(0,1),last),roadId(ij+ivec2(1,1),last));
      int id=ids[int(step(.5,f.x)+2.*step(.5,f.y))];
      if(!chunkyRoadHeightMaterial(id))discard;
      vec4 weights=vec4(1.-f.x,f.x,1.-f.x,f.x)*vec4(1.-f.y,1.-f.y,f.y,f.y);
      float same=dot(vec4(equal(ids,ivec4(id))),weights);
      float rangeWeight=1.-renderRangeBlend(renderRangeDistance(xz));
      float chunkNoise=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
      float alpha=smoothstep(.35,.8,coverage)*smoothstep(.48,.95,same)*rangeWeight*step(chunkNoise,uRoadChunk)
        *parallaxDistanceFade(roadDist)*min(1.,uPbrParallaxStrength*5.)*groundPbrFade(roadDist);
      if(alpha<.005)discard;
      float period=roadRepeat[id];
      vec3 worldView=transpose(mat3(viewMatrix))*(isOrthographic?vec3(0.,0.,1.):normalize(vViewPosition));
      vec4 roadInfo;
      vec3 roadColour=parallaxRoadSurface(uRoadLand,xz,dx,dy,period,id,parallaxRay(worldView,normalize(vRoadNormal)),w,roadInfo);
      if(id>=17&&id<=20){
        vec4 photo=vec4(0.);float strength=0.;
        if(uRoadPhotoEnabled){
          float side=float(textureSize(uRoadPhoto,0).x);
          vec2 uv=(vRoadUV*(side-2.)+1.)/side;
          photo=texture2D(uRoadPhoto,uv);
          photo=blendedTilePhoto(uRoadPhoto,uv,photo,side,strength);
        }
        roadColour=gravelColour(roadColour,photo,strength*smoothstep(0.,2.,uRoadClock-uRoadPhotoStart),float(id));
      }
      diffuseColor=vec4(roadColour,alpha);
    `).replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
      float pbrWeight=uRoadRelief*groundPbrFade(roadDist)*rangeWeight;
      normal=applyGroundPbr(normal,roadInfo.xyz,pbrWeight);
      roughnessFactor=mix(roughnessFactor,clamp(roadInfo.w*uPbrRoughness,.15,1.),pbrWeight);
    `).replace('#include <opaque_fragment>',`outgoingLight=terrainLight(outgoingLight,roadDist);
      #include <opaque_fragment>`);
  };
  material.customProgramCacheKey=()=> 'near-road-parallax-v3-chunky';
  return material;
}

export function roadParallaxOverlay(options){
  const {textures,roadMaterials}=options;
  let mesh=null,empty=false,version=-1;
  const dispose=()=>{if(mesh){mesh.removeFromParent();mesh.geometry.dispose();mesh.material.dispose();mesh=null;}};
  return {
    get mesh(){return mesh;},
    update(terrain,camera,enabled=true){
      if(!textures.roadHeight||!enabled){dispose();return;}
      if(!terrain?.userData.singleTerrainMesh||!roadMaterials)return;
      const bounds=terrain.geometry.boundingBox;
      if(!bounds||bounds.distanceToPoint(camera)*M>FADE_END+2){if(mesh)mesh.visible=false;return;}
      if(version!==roadMaterials.version){dispose();empty=false;version=roadMaterials.version;}
      if(empty)return;
      if(!mesh){
        const geometry=roadParallaxGeometry(terrain.geometry,roadMaterials.image.data,roadMaterials.image.width);
        if(!geometry){empty=true;return;}
        mesh=new T.Mesh(geometry,roadParallaxMaterial(options));mesh.name='Near road parallax';
        mesh.renderOrder=-1;mesh.raycast=()=>{};mesh.castShadow=false;mesh.userData.shadowCategory='terrain';
        terrain.add(mesh);
      }
      mesh.visible=mesh.geometry.boundingBox.distanceToPoint(camera)*M<=FADE_END+2;
      mesh.receiveShadow=terrain.receiveShadow;
    },dispose
  };
}

