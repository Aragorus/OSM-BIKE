import {splitGrass} from './grass-assets.js';
import * as T from './vendor/three.module.js?v=0.1.0-alpha.3-outland';

import {METRES_PER_WORLD_UNIT as M} from './units.js';
import {TILE_SIZE} from './adt.js?v=river3';
import {alpineSnowGLSL} from './dolomites-snow.js?v=snow1';
import {orchardModel,umbrellaPine} from './mallorca-plants.js?v=coast2';
import {SCRUB,treeHeight} from './dolomites-vegetation.js';
import {assetFadeClock,LOAD_FADE_SECONDS} from './asset-fade.js?v=0.1.0-alpha.3-outland';

import {regionalVegetationChoices,nativeRange,streamedCover} from './osm-vegetation.js?v=ground-parallax-safe1';
import {vegetationClimate} from './vegetation-zone.js';
import {grassTint} from './ground-grass.js?v=ground-parallax-safe1';

export function soullandTrees(models,island=false){
  const fileFor=regionalVegetationChoices(models,island);
  return site=>{
    const {x,z,y,h,broad,id,meta}=site;
    const file=fileFor(site);
    if(!file)return null;
    const roll=((Math.imul(Math.round(x*100),73856093)^Math.imul(Math.round(z*100),19349663))>>>0)/4294967296;
    const b=models[file].bounds;
    const crownHeight=(broad===SCRUB||broad===8||broad===5||meta?.mapped?h:treeHeight(h))/M;
    return {type:'m2',id,file,noCollision:true,crownHeight,hillsideFade:nativeRange(broad),s:crownHeight/(b[5]-b[2]),r:[0,broad===5?0:roll*720,0],
      p:[32*TILE_SIZE-x/M,y/M,32*TILE_SIZE-z/M],tint:site.tint?.toArray()};
  };
}

// Original metre-high trees for startup and offline coverage. UVs reference the leaf and bark regions of
// the Talador foliage sheet in the supplied Soulland texture cache.
function model(broad,detail){
  const pos=[],uv=[],colors=[],indices=[];
  const point=(a,h,r)=>new T.Vector3(r*Math.cos(a),h,r*Math.sin(a));
  function vertex(v,u,w,r,g,b){
    pos.push(v.x,v.y,v.z);uv.push(u,w);colors.push(r,g,b);
  }
  function limb(a,b,r,s,n=5){
    const axis=b.clone().sub(a).normalize();
    const u=axis.clone().cross(new T.Vector3(1,0,0)).normalize(),v=axis.clone().cross(u);
    for(let i=0;i<=n;i++){
      const theta=i*2*Math.PI/n;
      const d=u.clone().multiplyScalar(Math.cos(theta)).addScaledVector(v,Math.sin(theta));
      const k=pos.length/3;
      for(const [p,size,U] of [[a,r,.34],[b,s,.945]]){
        const q=p.clone().addScaledVector(d,size);
        if(detail)vertex(q,U,.874+.039*i/n,3.8,3.3,2.7);
        else vertex(q,0,0,.19,.107,.055);
      }
      if(i)indices.push(k-2,k,k+1,k-2,k+1,k-1);
    }
  }
  limb(point(0,-.055,0),point(0,broad?.79:.99,0),broad?.025:.016,.003,detail?9:4);
  if(!detail){
    for(const [h,r,top] of broad?[[.29,.31,.89],[.49,.28,1]]:[[.16,.19,.62],[.36,.16,.79],[.57,.12,1]]){
      for(let j=0;j<7;j++){
        const a=j*2*Math.PI/6,k=pos.length/3;
        const angle=j%6;
        vertex(point(a,h+.026*Math.sin(angle*7+h*25),r*(1+.14*Math.cos(angle*13+h*8))),0,0,.081,.151,.068);
        vertex(point(a,top,.005),0,0,.19,.31,.126);
        if(j)indices.push(k-2,k-1,k+1,k-2,k+1,k);
      }
    }
  }else{
    // Each spray curves down its spine and tapers towards a ragged tip.
    let seed=broad?107:451;
    const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    const count=broad?51:83;
    for(let j=0;j<count;j++){
      const f=j/count,a=j*2.39996323+random()*.83;
      const base=(broad?.38+.49*f:.24+.755*f)+(.5-random())*.046*(1-f);
      const len=(broad?.30*Math.sqrt(1-f*f):.185*(1-f)**.79+.01)*(.72+.5*random());
      const rise=broad?.035+.15*random():len*(-.64+.57*random());
      const spread=broad?.082+random()*.071:len*(.28+random()*.21);
      const bend=(random()-.5)*len*.27;
      const tip=point(a,base+rise,len),heel=point(a,base,0);
      if(f<.84)limb(heel,heel.clone().lerp(tip,.85),broad?.008:.004,.0015,3);
      const tint=(.68+.52*f)*(.95+.14*Math.sin(j*43));
      for(const tilt of [-1,1]){
        const start=pos.length/3;
        for(let i=0;i<4;i++){
          const t=i/3;
          const half=spread*[.28,1,.72,.15][i];
          const stem=heel.clone().lerp(tip,t);
          stem.y+=Math.sin(Math.PI*t)*len*(broad?.19:.055);
          stem.add(point(a+Math.PI/2,0,bend*t*t));
          for(let side of [-1,1]){
            const p=stem.clone().add(point(a+Math.PI/2,half*(tilt*side*.55-.28),side*half*.86));
            const shade=tint*(side*tilt>0?1.13:.85);
            vertex(p,j*.3819+side*.235,.71-t*.708,shade*(broad?4.7:2.65),shade*(broad?4.1:3.5),shade*(broad?3.2:9.4));
          }
          const k=start+i*2;
          if(i)indices.push(k-2,k-1,k,k,k-1,k+1);
        }
      }
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setIndex(indices);geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.scale(1,1/geo.boundingBox.max.y,1);
  return geo;
}

// Temporary scrub cover while the selected bush streams.
function scrubModel(){
  const clump=new T.DodecahedronGeometry(1);
  const vertices=clump.attributes.position,positions=[],colors=[];
  for(const [x,z,r,h] of [[0,0,.62,1],[.51,.1,.47,.74],[-.38,-.29,.49,.82]]){
    for(let i=0;i<vertices.count;i++){
      const y=vertices.getY(i),light=.72+.32*y+.08*Math.sin(i*3);
      positions.push(x+vertices.getX(i)*r,h*(.42+.59*y),z+vertices.getZ(i)*r);
      colors.push(.12*light,.235*light,.064*light);
    }
  }
  clump.dispose();
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geo.computeVertexNormals();
  return geo;
}

export function treeLibrary(foliage,island=false,half=null){
  const shapes=[model(false,false),model(true,false),model(false,true),model(true,true),scrubModel()];
  shapes.push(orchardModel(),orchardModel(true));
  if(island)shapes.push(umbrellaPine());
  const materials=(island?[false,true,false,false]:[false,true,false]).map(detail=>new T.MeshLambertMaterial({
    vertexColors:true,side:T.DoubleSide,map:detail?foliage??null:null,alphaTest:detail?.28:0
  }));
  // Match the native renderer's screen-door fade, including its load clock.
  // The cheap stand-in fills exactly the pixels the incoming tree leaves open.
  for(const [lod,material] of materials.entries()){
    material.onBeforeCompile=shader=>{
      shader.uniforms.treeClock=assetFadeClock;
      shader.vertexShader='attribute float nativeStart; attribute vec2 nativeBand; uniform float treeClock; varying vec3 treeBlend;\n'+shader.vertexShader
        .replace('#include <begin_vertex>',`
          #include <begin_vertex>
          float d=length((modelMatrix*instanceMatrix[3]).xz-cameraPosition.xz)*.9144;
          float loaded=smoothstep(0.,${LOAD_FADE_SECONDS.toFixed(1)},treeClock-nativeStart);
          treeBlend.x=loaded*(nativeBand.y>0.?1.:1.-smoothstep(220.,250.,d));
          treeBlend.y=1.-smoothstep(${lod===3?'390.,630.':lod===2?'250.,400.':'450.,700.'},d);
          if(nativeBand.y>0.){treeBlend.y=1.-smoothstep(nativeBand.x,nativeBand.y,d);treeBlend.x=loaded*treeBlend.y;}
          treeBlend.z=${lod>=2?'1.':'1.-smoothstep(67.,98.,d)'};
        `);
      shader.fragmentShader='varying vec3 treeBlend;\n'+shader.fragmentShader
        .replace('#include <alphatest_fragment>',`
          #include <alphatest_fragment>
          float noiseValue=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
          if(noiseValue<treeBlend.x||noiseValue>=treeBlend.y)discard;
          if(${lod?'noiseValue>=treeBlend.z':'noiseValue<treeBlend.z'})discard;
        `);
    };
    if(lod===3){
      const blend=material.onBeforeCompile;
      material.onBeforeCompile=shader=>{
        blend(shader);
        shader.vertexShader='varying vec3 canopyPosition;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\ncanopyPosition=(instanceMatrix*vec4(position,1.)).xyz;');
        shader.fragmentShader=alpineSnowGLSL+'varying vec3 canopyPosition;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
          #include <color_fragment>
          vec3 coord=canopyPosition;
          vec2 uvLeaf=coord.xz+coord.y*vec2(.51,-.82);
          float mass=alpineNoise(uvLeaf*1.1);
          float dapple=alpineNoise(uvLeaf*4.1+mass);
          float leaves=alpineNoise(uvLeaf*16.3+dapple);
          float nearLeaf=1.-smoothstep(.11,.65,length(fwidth(coord)));
          float shade=clamp(.97+mass*.79+dapple*.94+leaves*nearLeaf,.32,2.);
          diffuseColor.rgb*=shade;
          if(vColor.g>vColor.r*1.25&&nearLeaf>.3&&leaves+.54*dapple<-.46)discard;
        `);
      };
    }
    material.customProgramCacheKey=()=> 'dolomites-tree-blend-'+lod;
    if(half)splitGrass(material,half);
  }
  function populate(root,trees,tileId,grid={}){
    const climate=vegetationClimate(grid.latitude,grid.longitude,island);
    const groups=[];
    for(const broad of (island?[0,1,SCRUB,3,4,5,6,7,8]:[0,1,SCRUB,3,5,8])){
      const scrub=broad===SCRUB||broad===8,pine=broad===6;
      const points=trees.filter(p=>(p[4]??0)===broad);
      if(!points.length)continue;
      const orchard=broad===3||broad===5;
      const full=streamedCover(broad),band=nativeRange(broad);
      const meshes=(pine?[3]:scrub||orchard?[2]:[0,1]).map(lod=>{
        const geo=shapes[pine?7:scrub?4:orchard?broad===3?5:6:(broad===7?0:Math.min(broad,1))+2*lod].clone();
        geo.setAttribute('nativeStart',new T.InstancedBufferAttribute(new Float32Array(points.length),1));
        const ranges=new Float32Array(points.length*2);
        if(full)for(let k=0;k<points.length;k++)ranges.set(band,k*2);
        geo.setAttribute('nativeBand',new T.InstancedBufferAttribute(ranges,2));
        const mesh=new T.InstancedMesh(geo,materials[lod],points.length);
        mesh.name=broad===8?'Marsh grass':broad===7?'Cypress':pine?'Mediterranean canopy':orchard?(broad===3?'Olive':'Vine row'):scrub?'Scrub':(lod?'Near ':'Distant ')+(broad?'deciduous':'spruce');
        mesh.count=0;mesh.receiveShadow=Boolean(lod);
        root.add(mesh);return mesh;
      });
      const transform=new T.Object3D();
      const sites=points.map(([x,z,y,height,,,exposed,meta],i)=>{
        const h=scrub||broad===5||meta?.mapped?height:treeHeight(height);
        transform.position.set(x,y,z);transform.rotation.y=broad===5?0:x*3;
        const crown=meta?.crown>0?T.MathUtils.clamp(meta.crown/(h*.6),.5,2):1;
        transform.scale.set(h*crown*(1+.11*Math.sin(z)),h,h*crown);transform.updateMatrix();
        const tint=new T.Color().setRGB(.94+.14*Math.cos(x),.93+.09*Math.sin(z),.9+.13*Math.cos(z));
        grassTint(tint,grid.satellite?.rgb,(grid.east*M-x)/(TILE_SIZE*M),(grid.north*M-z)/(TILE_SIZE*M));
        if(meta?.deciduous){const month=(new Date().getMonth()+(meta.latitude<0?6:0))%12;if(month<3||month>=10)tint.multiply(new T.Color(.73,.65,.48));}
        return {x,z,y,h,broad,exposed,meta,climate,id:`osm-${tileId}-${broad}-${i}`,matrix:transform.matrix.clone(),tint,near:false};
      });
      groups.push({sites,meshes,scrub,orchard,pine,full,range:band[1]});
    }
    let previousX=Infinity,previousZ=Infinity;
    const nearSites=new Set();
    function update(x,z,force=false){
      if(!force&&(previousX-x)**2+(previousZ-z)**2<16)return;
      const initial=previousX===Infinity;
      previousX=x;previousZ=z;
      for(const {sites,meshes,scrub,orchard,pine,full,range} of groups){
        let changed=initial||force;
        for(const site of sites){
          const d2=(site.x-x)**2+(site.z-z)**2;
          const near=d2<(range+(site.near?20:8))**2;
          const single=pine||scrub||orchard;
          const limit=full?range+8:single?410:710;
          const zone=d2>limit**2?0:single?4:d2<61**2?1:d2<105**2?2:d2<214**2?3:4;
          if(zone!==site.zone){site.zone=zone;changed=true;}
          if(near!==site.near){
            site.near=near;site.native=false;site.start=1e8;changed=true;
            if(near)nearSites.add(site);else nearSites.delete(site);
          }
        }
        if(!changed)continue;
        for(const mesh of meshes)mesh.count=0;
        for(const {matrix,tint,zone,native,start} of sites){
          if(!zone||(native&&(full||zone<4)))continue;
          for(const lod of zone===2?[0,1]:[zone===1?1:0]){
            const mesh=meshes[lod];
            mesh.geometry.attributes.nativeStart.setX(mesh.count,start??1e8);
            mesh.setMatrixAt(mesh.count,matrix);mesh.setColorAt(mesh.count++,tint);
          }
        }
        for(const mesh of meshes){
          mesh.visible=mesh.count>0;
          if(!mesh.visible)continue;
          mesh.geometry.attributes.nativeStart.needsUpdate=true;
          mesh.instanceMatrix.needsUpdate=mesh.instanceColor.needsUpdate=true;
          mesh.computeBoundingSphere();
        }
      }
    }
    update.nearSites=nearSites;
    update.sync=(records,counts)=>{
      let refresh=false,count=0;
      for(const site of nearSites){
        const record=records.get(String(site.placement?.file));
        const since=record?.loadFade?.starts.get('m2/'+site.id);
        const start=record?.loaded&&record.meshes.length&&since!=null?since:1e8;
        if(site.start!==start){site.start=start;refresh=true;}
        const shown=assetFadeClock.value-start>=LOAD_FADE_SECONDS;
        if(shown){
          count++;
          if(counts&&site.broad===SCRUB)counts.shrubs++;
          if(counts&&site.broad===3)counts.olives++;
        }
        if(shown!==Boolean(site.native)){site.native=shown;refresh=true;}
      }
      if(refresh)update(previousX,previousZ,true);
      return count;
    };
    return update;
  }
  return {populate,dispose(){for(const item of [...shapes,...materials])item.dispose();}};
}
