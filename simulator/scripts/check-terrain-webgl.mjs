// Run the actual production terrain shader against Chrome/ANGLE WebGL2.
// Local fixture only, no terrain/satellite network requests.
import {createServer} from 'node:http';
import {readFile,mkdtemp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {resolve,dirname,join,extname,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../public');
const html=`<!doctype html><meta charset=utf-8><pre id=result>RUNNING</pre><script>window.addEventListener("error",e=>document.querySelector("#result").textContent="ERROR "+e.message);window.addEventListener("unhandledrejection",e=>document.querySelector("#result").textContent="ERROR "+e.reason);</script><script type=module>
import * as T from '/vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {loadDolomitesTextures,terrainMaterial,coverageTexture} from '/dolomites-textures.js?v=alpine-realism1';
import {Cover,mapCover} from '/earth-cover.js?v=naturalblend1';
import {applyEcology} from '/ecology-data.js?v=naturalblend1';
import {packEcologyMaterials} from '/terrain-cover-blend.js?v=naturalblend1';
import {setGroundPbrSettings} from '/ground-pbr-controls.js?v=alpine-realism1';
import {bridgeMeshes} from '/live-bridges.js?v=alpine-realism1';
import {satelliteSource} from '/satellite.js';
import {earthFrame} from '/earth-track.js';
import {createHorizon} from '/dolomites-horizon.js?v=alpine-realism1';
import {vistaUniforms,setSatelliteBlend} from '/vista-uniforms.js?v=imageryblend1';
import {attachHouseFade} from '/vista-material.js?v=circle1';
import {SunShadows} from '/sun-shadows.js';
import {streamedGrassWindow} from '/ground-grass.js?v=alpine-realism1';
import {speedSignLabel,applyBoundaryTexture} from '/mallorca-roadside.js?v=alpine-realism1';
import {LandTexture as L} from '/local-ground.js?v=alpine-realism1';
import {markingPixels} from '/dolomites-roads.js?v=alpine-realism1';
import {setRenderRangeCentre,bindRenderRangeFade,renderRangeUniforms} from '/render-range-fade.js';
const out=document.querySelector('#result');
try {
 const errors=[],renderer=new T.WebGLRenderer({antialias:false,preserveDrawingBuffer:true});renderer.setSize(128,128);
 // Verify the actual browser font fits the sign's existing 24-sided inner
 // circle, using the same atlas cell and baseline as the roadside lettering.
 const signContext=document.createElement('canvas').getContext('2d');
 signContext.font='bold 52px Arial';signContext.textAlign='center';signContext.textBaseline='middle';
 for(const value of ['5','30','50','80 mph','100','130','888']){
   const {text,w,h}=speedSignLabel(value),m=signContext.measureText(text);
   const x=Math.max(Math.abs(m.actualBoundingBoxLeft),Math.abs(m.actualBoundingBoxRight))*w/256;
   const y=Math.max(Math.abs(1-m.actualBoundingBoxAscent),Math.abs(1+m.actualBoundingBoxDescent))*h/64;
   if(w!==1.8||h!==.6||Math.hypot(x,y)>.4*Math.cos(Math.PI/24))
      throw Error('Enlarged speed sign label does not fit '+value+': '+[x,y]);
 }

 renderer.debug.onShaderError=(gl,program,vertex,fragment)=>errors.push([gl.getProgramInfoLog(program),gl.getShaderInfoLog(vertex),gl.getShaderInfoLog(fragment)].join('\\n'));
 let textures,loadError;
 loadDolomitesTextures(undefined,false,new AbortController().signal).then(t=>textures=t,e=>loadError=e);
 // Keep actual asynchronous PNG decoding alive under Chrome virtual time.
 while(!textures&&!loadError)await fetch('/__shader_wait?'+performance.now(),{cache:'no-store'});
 if(loadError)throw loadError;
 if(!textures.local)throw Error('Local ground atlas not decoded');
 if(!textures.pbr||textures.pbr.image.width!==512||textures.pbr.image.height!==512||textures.pbr.image.depth!==33||textures.pbr.colorSpace!==T.NoColorSpace)
    throw Error('512px linear PBR texture array not decoded');

 const scene=new T.Scene(),camera=new T.PerspectiveCamera(60,1,.1,1000);camera.position.set(0,20,50);camera.lookAt(0,0,0);
 scene.add(new T.AmbientLight(0xffffff,2));
 const geo=new T.PlaneGeometry(200,200);geo.rotateX(-Math.PI/2);geo.setAttribute('terrainUV',geo.attributes.uv.clone());
 const basic=new T.MeshStandardMaterial({color:0xffffff,roughness:1});
 const photo=new T.DataTexture(new Uint8Array(66*66*4),66,66);for(let i=0;i<photo.image.data.length;i+=4)photo.image.data.set([100,100,100,1],i);photo.needsUpdate=true;
 const land=new T.DataTexture(new Uint8Array(64*64).fill(Cover.grass),64,64,T.RedFormat);land.needsUpdate=true;
 const roadPixels=new Uint8Array(512*512*4);for(let y=0;y<512;y++)for(let x=237;x<275;x++)roadPixels.set([86,49,57,255],(y*512+x)*4);const roads=coverageTexture(roadPixels,512),mats=new T.DataTexture(new Uint8Array(512*512).fill(97),512,512,T.RedFormat);mats.needsUpdate=true;
 const surface=terrainMaterial(basic,textures,roads,photo,0,0,null,land,null,mats,{latitude:55.7,longitude:12.5});
 scene.add(new T.Mesh(geo,surface.material));
 const row=Object.assign([0,5,0,45,8,0,3,2,2,1],{bridge:true,surface:'road',attrs:{smoothness:'very_bad'},shoulder:[{x:-25,z:-5,h:2,dx:4.29,dz:0},{x:-25,z:-45,h:2,dx:4.29,dz:0}],paint:'none',noPier:true});
 const bridge=bridgeMeshes({east:0,north:0,decks:[row]},{x:0,z:0},textures,surface);scene.add(bridge.root);renderer.render(scene,camera);
 const detailRGB=new Uint8Array(514*514*4);for(let i=0;i<detailRGB.length;i+=4)detailRGB.set([100,130,80,150],i);
 surface.setRegionalPhoto({detailRGB,rgb:photo.image.data});
 renderer.render(scene,camera);
 if(surface.photoUniform.value.image.width!==514)throw Error('Regional photo did not reach shader');
 surface.releaseRegionalPhoto();renderer.render(scene,camera);
 if(surface.photoUniform.value!==photo)throw Error('Regional photo eviction did not restore coarse texture');
 // Test independent live controls on the actual road and grass shader.
 const blendCamera=new T.OrthographicCamera(-50,50,50,-50,.1,500);
 blendCamera.position.set(0,100,0);blendCamera.up.set(0,0,-1);blendCamera.lookAt(0,0,0);
 const blendGL=renderer.getContext(),blendPixel=new Uint8Array(4);
 function sampleBlend(low,high){
   setSatelliteBlend(textures,low,high);renderer.render(scene,blendCamera);
   const result=[];
   for(const x of [64,24]){
     blendGL.readPixels(x,64,1,1,blendGL.RGBA,blendGL.UNSIGNED_BYTE,blendPixel);
     result.push([...blendPixel].slice(0,3));
   }
   return result;
 }
 const diff=(a,b)=>a.reduce((sum,v,i)=>sum+Math.abs(v-b[i]),0);
 scene.remove(bridge.root);
 for(let i=0;i<photo.image.data.length;i+=4)photo.image.data.set([155,155,145,1],i);photo.needsUpdate=true;
 // At the exact boundary between two material texels, real shader output
 // must be an intermediate colour rather than switching abruptly.
 const edgeCamera=new T.OrthographicCamera(-4,4,4,-4,.1,500);
 edgeCamera.position.set(-.03125,100,0);edgeCamera.up.set(0,0,-1);edgeCamera.lookAt(-.03125,0,0);
 const edgeSample=()=>{mats.needsUpdate=true;renderer.render(scene,edgeCamera);blendGL.readPixels(64,64,1,1,blendGL.RGBA,blendGL.UNSIGNED_BYTE,blendPixel);return [...blendPixel].slice(0,3);};
 setSatelliteBlend(textures,0,0);
 mats.image.data.fill(97);const asphaltEdge=edgeSample();
 mats.image.data.fill(29);const slabEdge=edgeSample();
 for(let j=0;j<512;j++)mats.image.data.fill(97,j*512,j*512+256);
 const transition=edgeSample();
 if(diff(asphaltEdge,slabEdge)<12||diff(asphaltEdge,transition)<4||diff(slabEdge,transition)<4||diff(asphaltEdge,transition)+diff(slabEdge,transition)>diff(asphaltEdge,slabEdge)+10)
   throw Error('Concrete/asphalt material edge failed: '+JSON.stringify([asphaltEdge,transition,slabEdge])+' '+errors.join(' '));
 // Compare exactly the same world location against the underlying grass or
 // sand, not a different UV or a separate artificial preview texture.
 for(const code of [Cover.grass,Cover.sand,Cover.wood]){
   land.image.data.fill(code);land.needsUpdate=true;
   roads.image.data.fill(0);roads.needsUpdate=true;const base=edgeSample();
   for(let y=0;y<512;y++)for(let x=237;x<275;x++)roads.image.data.set([139,128,104,255],(y*512+x)*4);
   roads.needsUpdate=true;mats.image.data.fill(35);const trail=edgeSample();
   if(code===Cover.grass){if(diff(base,trail)>1)throw Error('Grass without a defined centre strip must be unchanged: '+JSON.stringify([base,trail]));}
   else if(trail.reduce((s,v)=>s+v,0)>=base.reduce((s,v)=>s+v,0)||diff(base,trail)>85||diff(base,trail)<3)throw Error('Natural trail must gently darken terrain: '+code+' '+JSON.stringify([base,trail]));
 }
 land.image.data.fill(Cover.grass);land.needsUpdate=true;
 for(let y=0;y<512;y++)for(let x=237;x<275;x++)roads.image.data.set([86,49,57,255],(y*512+x)*4);
 roads.needsUpdate=true;
 mats.image.data.fill(97);mats.needsUpdate=true;
 const noBlend=sampleBlend(0,0),lowBlend=sampleBlend(100,0),highWithoutData=sampleBlend(0,100);
 if(diff(noBlend[0],lowBlend[0])<8||diff(noBlend[1],lowBlend[1])<4||diff(noBlend[0],highWithoutData[0])>1||diff(noBlend[1],highWithoutData[1])>1)
   throw Error('Coarse road/grass blend: '+JSON.stringify([noBlend,lowBlend,highWithoutData])+' '+errors.join(' '));
 for(let i=0;i<detailRGB.length;i+=4)detailRGB.set([135,150,110,1],i);
 surface.setRegionalPhoto({detailRGB,rgb:photo.image.data});
 const noDetailedBlend=sampleBlend(0,0),highBlend=sampleBlend(0,100),coarseFallback=sampleBlend(100,0);
 if(diff(noBlend[0],noDetailedBlend[0])>1||diff(noBlend[1],noDetailedBlend[1])>1||diff(highBlend[0],noDetailedBlend[0])<8||diff(highBlend[1],noDetailedBlend[1])<4||diff(coarseFallback[0],noDetailedBlend[0])<8)
   throw Error('Detailed road/grass blend: '+JSON.stringify([noDetailedBlend,highBlend,coarseFallback]));
 surface.releaseRegionalPhoto();setSatelliteBlend(textures,100,100);scene.add(bridge.root);
 // Verify real exposed cliff relief under a completely uniform aerial
 // photograph. Opposite test: a classified vegetated slope and asphalt
 // must not inherit the same rock pattern. No new texture samplers.
 const cliffScene=new T.Scene(),cliffCamera=new T.OrthographicCamera(-12,12,12,-12,.1,500);
 cliffScene.add(new T.AmbientLight(0xffffff,1.3));
 const cliffSun=new T.DirectionalLight(0xffffff,1.5);cliffSun.position.set(-20,25,30);cliffScene.add(cliffSun);
 const cliffGeo=new T.PlaneGeometry(190,190,38,38);cliffGeo.rotateX(-Math.PI/4);
 const cliffUV=Array.from(cliffGeo.attributes.position.array).filter((_,i)=>i%3!==1);
 cliffGeo.setAttribute('terrainUV',new T.Float32BufferAttribute(cliffUV.map(v=>(.5-v*.9144/487.68)),2));
 const cliffPhoto=coverageTexture(Uint8Array.from({length:66*66*4},(_,i)=>[160,147,125,1][i%4]),66);
 const cliffCover=new T.DataTexture(new Uint8Array(64*64).fill(Cover.rock),64,64,T.RedFormat);cliffCover.needsUpdate=true;
 const cliffRoad=coverageTexture(new Uint8Array(512*512*4),512);
 const cliffRoadMat=new T.DataTexture(new Uint8Array(512*512).fill(17),512,512,T.RedFormat);cliffRoadMat.needsUpdate=true;
 const cliff=terrainMaterial(basic,textures,cliffRoad,cliffPhoto,243.84/.9144,243.84/.9144,null,cliffCover,null,cliffRoadMat,{latitude:34.16,longitude:-117.84});
 const cliffMesh=new T.Mesh(cliffGeo,cliff.material);cliffScene.add(cliffMesh);
 cliffCamera.position.set(0,27,27);cliffCamera.lookAt(0,0,0);
 const cliffPixels=new Uint8Array(90*90*4);
 function cliffSample(kind){
   cliffCover.image.data.fill(kind);cliffCover.needsUpdate=true;
   renderer.render(cliffScene,cliffCamera);
   blendGL.readPixels(19,19,90,90,blendGL.RGBA,blendGL.UNSIGNED_BYTE,cliffPixels);
   const values=[];for(let i=0;i<cliffPixels.length;i+=4)values.push(.3*cliffPixels[i]+.55*cliffPixels[i+1]+.15*cliffPixels[i+2]);
   const mean=values.reduce((s,v)=>s+v,0)/values.length;
   let pixelVariation=0,largeVariation=0,samples=0;
   // Compare changes one pixel apart to changes over a multi-pixel rock face.
   // Fine grain has almost no spatial correlation, unlike a broad fissure.
   for(let y=0;y<82;y++)for(let x=0;x<82;x++){
     const i=y*90+x;
     pixelVariation+=Math.abs(values[i+1]-values[i])+Math.abs(values[i+90]-values[i]);
     largeVariation+=Math.abs(values[i+8]-values[i])+Math.abs(values[i+720]-values[i]);samples+=2;
   }
   return {mean,spread:Math.sqrt(values.reduce((s,v)=>s+(v-mean)**2,0)/values.length),
     pixelVariation:pixelVariation/samples,largeVariation:largeVariation/samples,pixels:cliffPixels.slice()};
 }
 const exposedCliff=cliffSample(Cover.rock),vegetatedCliff=cliffSample(Cover.scrub);
 if(exposedCliff.spread<4||exposedCliff.spread<vegetatedCliff.spread+3)
   throw Error('Uniform aerial image hid cliff texture: '+exposedCliff.spread+' / '+vegetatedCliff.spread);
 // At medium range, the dominant visual frequency must remain broad
 // rather than individual pixels. Do not satisfy this by flattening the rock.
 cliffCamera.left=-42;cliffCamera.right=42;cliffCamera.bottom=-42;cliffCamera.top=42;
 cliffCamera.position.set(0,87,87);cliffCamera.updateProjectionMatrix();cliffCamera.lookAt(0,0,0);
 const mediumCliff=cliffSample(Cover.rock);
 if(mediumCliff.spread<5.0||mediumCliff.pixelVariation>mediumCliff.largeVariation*.38)
   throw Error('Medium-range rock lost broad texture or became noise: '+JSON.stringify([mediumCliff.spread,mediumCliff.pixelVariation,mediumCliff.largeVariation]));
 const rockStats=[exposedCliff.spread,mediumCliff.spread,mediumCliff.pixelVariation/mediumCliff.largeVariation].map(v=>v.toFixed(2)).join('/');
 cliffCamera.left=-12;cliffCamera.right=12;cliffCamera.bottom=-12;cliffCamera.top=12;
 cliffCamera.position.set(0,27,27);cliffCamera.updateProjectionMatrix();cliffCamera.lookAt(0,0,0);
 for(let i=0;i<cliffRoad.image.data.length;i+=4)cliffRoad.image.data.set([86,49,57,255],i);cliffRoad.needsUpdate=true;
 const roadOverRock=cliffSample(Cover.rock),roadOverScrub=cliffSample(Cover.scrub);
 const roadDelta=roadOverRock.pixels.reduce((sum,v,i)=>sum+Math.abs(v-roadOverScrub.pixels[i]),0)/roadOverRock.pixels.length;
 if(roadDelta>2)throw Error('Exposed-rock relief altered the road: '+roadDelta);
 // Verify the actual packed rock falloff against full-cover reference renders.
 cliffRoad.image.data.fill(0);cliffRoad.needsUpdate=true;
 cliffCamera.left=-65;cliffCamera.right=65;cliffCamera.bottom=-65;cliffCamera.top=65;
 cliffCamera.position.set(0,100,100);cliffCamera.updateProjectionMatrix();cliffCamera.lookAt(0,0,0);
 const grassRef=cliffSample(Cover.grass).pixels,rockRef=cliffSample(Cover.rock).pixels;
 const rockGrid={values:new Float32Array(4225),latitude:34.16,longitude:-117.84};
 const rockRect=(l,r)=>[[l,-400],[l,400],[r,400],[r,-400]];
 mapCover(rockGrid,[{code:Cover.grass,rings:[rockRect(-400,400)]},{code:Cover.rock,rings:[rockRect(0,400)]}],243.84,243.84,487.68,.9144);
 const featherCover=new T.DataTexture(rockGrid.materials,258,258,T.RGFormat);featherCover.needsUpdate=true;
 const feather=terrainMaterial(basic,textures,cliffRoad,cliffPhoto,243.84/.9144,243.84/.9144,null,featherCover,null,cliffRoadMat,rockGrid);
 cliffMesh.material=feather.material;renderer.render(cliffScene,cliffCamera);
 blendGL.readPixels(19,19,90,90,blendGL.RGBA,blendGL.UNSIGNED_BYTE,cliffPixels);
 const distanceTo=(ref,lo,hi)=>{
   let sum=0,count=0;
   for(let y=10;y<80;y++)for(let x=lo;x<hi;x++)for(let c=0;c<3;c++){
     const i=4*(y*90+x)+c;sum+=Math.abs(cliffPixels[i]-ref[i]);count++;
   }
   return sum/count;
 };
 const endpoints=[distanceTo(grassRef,0,8),distanceTo(rockRef,82,90)];
 const blendMiddle=[distanceTo(grassRef,40,50),distanceTo(rockRef,40,50)];
 if(Math.max(...endpoints)>2.5||Math.min(...blendMiddle)<.7)
   throw Error('Mapped rock edge did not feather: '+JSON.stringify([endpoints,blendMiddle]));
 const mountainFeatherStats=[...endpoints,...blendMiddle].map(v=>v.toFixed(2)).join('/');
 feather.material.dispose();featherCover.dispose();
 cliff.material.dispose();cliffGeo.dispose();cliffPhoto.dispose();cliffCover.dispose();cliffRoad.dispose();cliffRoadMat.dispose();
 // Compare the actual lit surface against the same material with only its
 // normal relief turned off. This isolates depth from colour/tint changes.
 const bumpScene=new T.Scene(),bumpCamera=new T.OrthographicCamera(-4,4,4,-4,.1,500);
 bumpScene.add(new T.AmbientLight(0xffffff,.5));
 const bumpSun=new T.DirectionalLight(0xffffff,2.2);bumpSun.position.set(-15,8,7);bumpScene.add(bumpSun);
 const bumpGeo=new T.PlaneGeometry(200,200,40,40);bumpGeo.rotateX(-Math.PI/2);
 const bumpUV=Array.from(bumpGeo.attributes.position.array).filter((_,i)=>i%3!==1).map(v=>.5-v*.9144/487.68);
 bumpGeo.setAttribute('terrainUV',new T.Float32BufferAttribute(bumpUV,2));
 const bumpPhoto=coverageTexture(Uint8Array.from({length:66*66*4},(_,i)=>[135,145,100,1][i%4]),66);
 const bumpCover=new T.DataTexture(new Uint8Array(64*64*2),64,64,T.RGFormat);
 const bumpRoad=coverageTexture(new Uint8Array(512*512*4),512);
 const bumpRoadMat=new T.DataTexture(new Uint8Array(512*512),512,512,T.RedFormat);
 textures.wetSandSkyBands={value:Array.from({length:5},()=>new T.Color(0xc3d1db))};
 const wearField=new T.DataTexture(new Uint8Array(514*514*4),514,514);
 wearField.magFilter=wearField.minFilter=T.LinearFilter;wearField.needsUpdate=true;
 const bump=terrainMaterial(basic,textures,bumpRoad,bumpPhoto,243.84/.9144,243.84/.9144,wearField,bumpCover,null,bumpRoadMat,{latitude:55.7,longitude:12.5});
 bumpScene.add(new T.Mesh(bumpGeo,bump.material));
 const bumpPixels=new Uint8Array(100*100*4);
 function bumpFrame(on){
   bump.groundRelief.value=on?1:0;renderer.render(bumpScene,bumpCamera);
   blendGL.readPixels(14,14,100,100,blendGL.RGBA,blendGL.UNSIGNED_BYTE,bumpPixels);
   const p=renderer.properties.get(bump.material).currentProgram.program;
   const u=blendGL.getUniform(p,blendGL.getUniformLocation(p,'uGroundRelief'));
   if(u!==(on?1:0))throw Error('Ground relief uniform not uploaded '+u+' / '+on);
   if(bumpPixels.every((v,i)=>i%4===3||v===0))throw Error('Bump surface rendered black');
   return bumpPixels.slice();
 }
 function bumpDelta(kind,id=-1,far=false,moisture=0){
   for(let i=0;i<bumpCover.image.data.length;i+=2){bumpCover.image.data[i]=kind;bumpCover.image.data[i+1]=moisture;}bumpCover.needsUpdate=true;
   bumpRoad.image.data.fill(0);
   if(id>=0)for(let i=0;i<bumpRoad.image.data.length;i+=4)bumpRoad.image.data.set([86,49,57,255],i);
   bumpRoad.needsUpdate=true;bumpRoadMat.image.data.fill(id+1);bumpRoadMat.needsUpdate=true;
   if(far)bumpCamera.position.set(130,100,0);else bumpCamera.position.set(0,12,0);
   bumpCamera.up.set(0,0,-1);bumpCamera.lookAt(0,0,0);
   const flat=bumpFrame(false),relief=bumpFrame(true);
   let sum=0;for(let i=0;i<flat.length;i++)if(i%4!==3)sum+=Math.abs(flat[i]-relief[i]);
   return sum/(flat.length*.75);
 }
 const grassBump=bumpDelta(Cover.grass),gravelBump=bumpDelta(Cover.grass,L.chunkyGravel),
   asphaltBump=bumpDelta(Cover.grass,L.asphalt),naturalBump=bumpDelta(Cover.grass,34),
   areaGravelBump=bumpDelta(Cover.gravel),farBump=bumpDelta(Cover.grass,L.chunkyGravel,true),
   waterBump=bumpDelta(Cover.water);
 const bumpStats=[grassBump,gravelBump,asphaltBump,naturalBump,areaGravelBump,farBump,waterBump].map(v=>v.toFixed(2)).join('/');
 if(grassBump<.35||gravelBump<.4||gravelBump<asphaltBump*2||Math.abs(grassBump-naturalBump)>.45||areaGravelBump<.25||farBump>.01||waterBump>.01)
   throw Error('Ground relief absent, excessive on asphalt, or leaking into distance/water: '+bumpStats);
 setGroundPbrSettings(textures,{pbrGrassStrength:300});
 const boostedGrass=bumpDelta(Cover.grass),unchangedGravel=bumpDelta(Cover.grass,L.chunkyGravel);
 if(boostedGrass<grassBump*1.35||Math.abs(unchangedGravel-gravelBump)>.02)throw Error('Live grass strength is not independent: '+[grassBump,boostedGrass,gravelBump,unchangedGravel]);
 setGroundPbrSettings(textures,{pbrNormalStrength:150});
 const boostedGravel=bumpDelta(Cover.grass,L.chunkyGravel);
 if(boostedGravel<gravelBump*1.15)throw Error('Live global normal strength did not increase gravel relief: '+[gravelBump,boostedGravel]);
 setGroundPbrSettings(textures,{pbrRange:200});
 const extendedBump=bumpDelta(Cover.grass,L.chunkyGravel,true);
 if(extendedBump<.1)throw Error('Live PBR range did not extend: '+extendedBump);
 setGroundPbrSettings(textures,{pbrEnabled:false});
 const fallbackGrass=bumpDelta(Cover.grass),fallbackGravel=bumpDelta(Cover.grass,L.chunkyGravel);
 if(fallbackGrass<.25||fallbackGravel<.4)throw Error('Fallback light bump relief missing '+[fallbackGrass,fallbackGravel]);
 setGroundPbrSettings(textures,{});
 // Fully wet sand must not inherit the dry map's relief, even with maximum
 // strength. Compare illuminated pixels with roughness held constant.
 const difference=(a,b)=>a.reduce((sum,v,i)=>sum+(i%4===3?0:Math.abs(v-b[i])),0)/(a.length*.75);
 // The live renderer must ignore old saved parallax settings. Keep the
 // original normal + roughness pack and unchanged lighting on all materials.
 if(textures.pbr.userData.packedHeight||textures.roadHeight||bump.roadParallax||bump.updateParallax)throw Error('Production still has heightmap rendering');
 const originalPbr=bump.material.customProgramCacheKey(),originalTexture=textures.pbr;
 bumpDelta(Cover.grass,L.asphalt);bumpCamera.position.set(0,5,8);bumpCamera.up.set(0,1,0);bumpCamera.lookAt(0,0,0);
 const obsoleteSettingDeltas=[];
 for(let id=0;id<33;id++){
   bumpRoadMat.image.data.fill(id+1);bumpRoadMat.needsUpdate=true;
   const before=bumpFrame(true);
   setGroundPbrSettings(textures,{pbrParallaxStrength:200});
   const delta=difference(before,bumpFrame(true));obsoleteSettingDeltas.push(delta);
   if(delta>.001||textures.pbr!==originalTexture||textures.roadHeight||bump.material.customProgramCacheKey()!==originalPbr)throw Error('Obsolete parallax setting still affects '+id+' / '+delta);
   setGroundPbrSettings(textures,{});
 }
 const noHeightStats=Math.max(...obsoleteSettingDeltas).toFixed(3);
 setGroundPbrSettings(textures,{});

 bumpDelta(Cover.sand,-1,false,255);const wetNormal=bumpFrame(true);
 setGroundPbrSettings(textures,{pbrNormalStrength:300});const wetBoost=bumpFrame(true);
 if(difference(wetNormal,wetBoost)>.02)throw Error('Wet sand still has directional relief');
 // The sky gradient is shared with the actual sky and must affect wet sand
 // only. A low viewing angle amplifies the reflection.
 bumpCamera.position.set(0,8,90);bumpCamera.lookAt(0,0,0);
 const brightWet=bumpFrame(true);for(const colour of textures.wetSandSkyBands.value)colour.set(0x080c14);
 const darkWet=bumpFrame(true);
 if(difference(brightWet,darkWet)<.2)throw Error('Wet sand sky reflection missing');
 // The ocean polygon, not the dry beach polygon, owns the shallow seabed.
 bumpDelta(Cover.ocean,-1,false,255);bumpCamera.position.set(0,8,90);bumpCamera.lookAt(0,0,0);
 const darkBed=bumpFrame(true);for(const colour of textures.wetSandSkyBands.value)colour.set(0xc3d1db);
 const brightBed=bumpFrame(true);
 if(difference(brightBed,darkBed)<.2)throw Error('Shallow seabed sky reflection missing');
 if(difference(brightBed,brightWet)>3.)throw Error('Visible band between saturated beach and shallow seabed');
 for(const colour of textures.wetSandSkyBands.value)colour.set(0x080c14);
 bumpDelta(Cover.sand,-1,false,0);bumpCamera.position.set(0,8,90);bumpCamera.lookAt(0,0,0);
 const darkDry=bumpFrame(true);for(const colour of textures.wetSandSkyBands.value)colour.set(0xc3d1db);
 const brightDry=bumpFrame(true);
 if(difference(darkDry,brightDry)>.02)throw Error('Wet sky reflection leaks into dry sand');
 setGroundPbrSettings(textures,{});
 bumpDelta(Cover.sand,-1,false,0);const dryNormal=bumpFrame(true);
 setGroundPbrSettings(textures,{pbrNormalStrength:300});const dryBoost=bumpFrame(true);
 if(difference(dryNormal,dryBoost)<.08)throw Error('Dry sand lost its normal texture');
 setGroundPbrSettings(textures,{});
 bumpDelta(Cover.grass,L.asphalt);const roughBase=bumpFrame(true);
 setGroundPbrSettings(textures,{pbrRoughness:30});const smoothRoad=bumpFrame(true);
 if(difference(roughBase,smoothRoad)<.025)throw Error('Roughness setting is ineffective');
 setGroundPbrSettings(textures,{});
 // Uniform satellite imagery should still show authentic blade-scale
 // variation even with normals disabled and satellite contribution at 100%.
 setSatelliteBlend(textures,100,100);
 bumpDelta(Cover.grass);const grassPhoto=bumpFrame(false);
 const lumas=[];for(let i=0;i<grassPhoto.length;i+=4)lumas.push(.2126*grassPhoto[i]+.7152*grassPhoto[i+1]+.0722*grassPhoto[i+2]);
 const average=lumas.reduce((a,b)=>a+b,0)/lumas.length;
 const detailSpread=Math.sqrt(lumas.reduce((a,b)=>a+(b-average)**2,0)/lumas.length);
 if(detailSpread<2.)throw Error('Grass lost albedo detail beneath uniform full-strength satellite imagery: '+detailSpread);
 // A straight real marking field: the same analytic rut must follow
 // the curve in the runtime and preserve the EXACT centre/shoulder albedo.
 function fieldFor(width,attrs,roadClass,subclass){
   const mid=243.84/.9144;
   const row=Object.assign([mid,mid-60,mid,mid+60,width/.9144,1,0,0,0,1],{attrs,roadClass,subclass,paint:'none',surface:attrs.surface??'gravel'});
   wearField.image.data=markingPixels([row]);wearField.needsUpdate=true;
 }
 function bandDifference(a,b,min,max){
   let total=0,n=0;for(let y=0;y<100;y++)for(let x=0;x<100;x++){
     const lateral=Math.abs((x-49.5)*.9144*8/128);
     if(lateral<min||lateral>max)continue;
     const i=(y*100+x)*4;
     for(let c=0;c<3;c++){total+=Math.abs(a[i+c]-b[i+c]);n++;}
   }return total/n;
 }
 fieldFor(4,{surface:'dirt',tracktype:'grade3'},'track');
 bumpDelta(Cover.grass);const unwornGrass=bumpFrame(false);
 bumpDelta(Cover.grass,33);const farmFlat=bumpFrame(false),farmLit=bumpFrame(true);
 const farmCenter=bandDifference(unwornGrass,farmFlat,0,.25),farmRuts=bandDifference(unwornGrass,farmFlat,.78,1.15),farmShoulder=bandDifference(unwornGrass,farmFlat,1.75,2.4);
 const farmRelief=bandDifference(farmFlat,farmLit,.55,1.45);
 if(farmCenter>.25||farmShoulder>.4||farmRuts<3||farmRelief<.3)throw Error('Farm wear must affect only the two actual rut channels and carry relief: '+[farmCenter,farmRuts,farmShoulder,farmRelief]);
 fieldFor(2.4,{surface:'sand'},'path','cycleway');
 bumpDelta(Cover.sand);const unwornSand=bumpFrame(false);
 bumpDelta(Cover.sand,34);const bikeFlat=bumpFrame(false),bikeLit=bumpFrame(true);
 const bikeCenter=bandDifference(unwornSand,bikeFlat,0,.12),bikeShoulder=bandDifference(unwornSand,bikeFlat,.45,.75),bikeOutside=bandDifference(unwornSand,bikeFlat,1.3,2.4);
 const bikeRelief=bandDifference(bikeFlat,bikeLit,0,.20);
 if(bikeCenter<2||bikeShoulder<1.5||bikeOutside>.35||bikeRelief<.2)throw Error('Multiple bicycle passes must form a narrow worn path on the existing sand: '+[bikeCenter,bikeShoulder,bikeOutside,bikeRelief]);
 fieldFor(2.4,{surface:'grass'},'path','cycleway');
 bumpDelta(Cover.grass);const grassBefore=bumpFrame(false),grassBeforeLit=bumpFrame(true);
 bumpDelta(Cover.grass,34);const grassPath=bumpFrame(false),grassPathLit=bumpFrame(true);
 const grassTrackCore=bandDifference(grassBefore,grassPath,0,.24),grassTrackShoulder=bandDifference(grassBefore,grassPath,.76,1.15),grassTrackFar=bandDifference(grassBefore,grassPath,1.4,2.4),grassTrackLitShoulder=bandDifference(grassBeforeLit,grassPathLit,.76,1.15);
 if(grassTrackCore<6||grassTrackShoulder>.35||grassTrackFar>.2||grassTrackLitShoulder>.35)throw Error('Grass singletrack must overlay the centre only, with unchanged shoulders including PBR: '+[grassTrackCore,grassTrackShoulder,grassTrackFar,grassTrackLitShoulder]);
 bumpDelta(Cover.grass,L.gravel);const gravelColourPixels=bumpFrame(false);
 const gravelMean=[0,0,0];for(let i=0;i<gravelColourPixels.length;i+=4)for(let c=0;c<3;c++)gravelMean[c]+=gravelColourPixels[i+c]/(gravelColourPixels.length/4);
 if(gravelMean[0]<90||gravelMean[1]<gravelMean[0]*.85||gravelMean[2]>gravelMean[1])throw Error('Gravel colour too dark or red: '+gravelMean);
 // Check that the old tile's horizontal and vertical repeat intervals are no
 // longer unusually similar to themselves relative to adjacent offsets.
 function lagDifference(lag,vertical){let sum=0,n=0;for(let y=0;y<100-(vertical?lag:0);y++)for(let x=0;x<100-(vertical?0:lag);x++){
   const a=(y*100+x)*4,b=a+4*lag*(vertical?100:1);
   for(let c=0;c<3;c++){sum+=Math.abs(gravelColourPixels[a+c]-gravelColourPixels[b+c]);n++;}
 }return sum/n;}
 const repeatLag=Math.round(0.75/(.9144*8/128));
 const gravelRepeat=Math.min(...[true,false].flatMap(v=>[repeatLag,repeatLag*2].map(n=>lagDifference(n,v)/((lagDifference(n-4,v)+lagDifference(n+4,v))*.5))));
 if(gravelRepeat<.65)throw Error('Gravel still repeats at the old tile interval: '+gravelRepeat);
 // Compare each road condition with its own crack-free render. Test several
 // positions: sparse, locally worn roads must not be forced to crack everywhere.
 const atlas=textures.terrain.image,layerSize=atlas.width*atlas.height*4,startCracks=33*layerSize;
 const savedCracks=atlas.data.slice(startCracks,startCracks+layerSize);
 const conditionPositions=[-76,-27,23,74].flatMap(x=>[-74,-25,24,76].map(z=>[x,z]));
 function conditionFrames(code){
   bumpDelta(Cover.grass,L.asphalt+40*code);
   return conditionPositions.map(([x,z])=>{
     bumpCamera.position.set(x,12,z);bumpCamera.lookAt(x,0,z);return bumpFrame(false);
   });
 }
 function crackStats(reference,frame){let pixels=0,contrast=0,mean=0;
   for(let i=0;i<reference.length;i+=4){
     const delta=(reference[i]+reference[i+1]+reference[i+2]-frame[i]-frame[i+1]-frame[i+2])/3;
     mean+=Math.max(0,delta);
     if(delta>2.5){pixels++;contrast+=delta;}
   }return [pixels,contrast,mean/(reference.length/4)];
 }
 const conditionStats=[];
 for(const code of [3,5,0,4,1,2]){
   const damaged=conditionFrames(code);
   for(let i=startCracks+3;i<startCracks+layerSize;i+=4)atlas.data[i]=0;
   textures.terrain.needsUpdate=true;
   const clean=conditionFrames(code);
   atlas.data.set(savedCracks,startCracks);textures.terrain.needsUpdate=true;
   const stats=clean.map((frame,i)=>crackStats(frame,damaged[i]));
   conditionStats.push({code,mean:stats.reduce((n,v)=>n+v[2],0)/stats.length,
     quiet:stats.filter(v=>v[2]<.08).length,active:stats.filter(v=>v[0]>25).length,
     max:Math.max(...stats.map(v=>v[2])),pixels:stats.reduce((n,v)=>n+v[0],0),contrast:stats.reduce((n,v)=>n+v[1],0)});
 }
 const [goodRoad,majorRoad,ordinaryRoad,fairRoad,badRoad,severeRoad]=conditionStats;
 if(goodRoad.pixels||goodRoad.mean>.001||ordinaryRoad.quiet===0||ordinaryRoad.active===0||ordinaryRoad.mean>=.7||
    !(majorRoad.mean<=ordinaryRoad.mean&&ordinaryRoad.mean<fairRoad.mean&&fairRoad.mean<badRoad.mean&&badRoad.mean<severeRoad.mean)||badRoad.active<3)
   throw Error('Condition and local asphalt damage should differ '+JSON.stringify(conditionStats));
 const ordinaryCrackPixels=ordinaryRoad.pixels,ordinaryContrast=ordinaryRoad.contrast,crackPixels=severeRoad.pixels,crackContrast=severeRoad.contrast;
 wearField.dispose();
 // Exercise masonry shaders in the same actual WebGL2 renderer.
 const wallScene=new T.Scene(),wallCamera=new T.OrthographicCamera(-1.5,1.5,1.5,-1.5,.1,20);
 wallCamera.position.set(0,0,5);wallCamera.lookAt(0,0,0);wallScene.add(new T.AmbientLight(0xffffff,2));
 const wallGeo=new T.PlaneGeometry(3,3),wallMaterial=new T.MeshLambertMaterial({color:0xbba68d});
 const wallMesh=new T.Mesh(wallGeo,wallMaterial);wallScene.add(wallMesh);
 for(const brick of [false,true]){
   if(!applyBoundaryTexture(wallMaterial,textures,brick))throw Error('Masonry atlas missing');
   wallMaterial.needsUpdate=true;renderer.render(wallScene,wallCamera);
   blendGL.readPixels(14,14,100,100,blendGL.RGBA,blendGL.UNSIGNED_BYTE,bumpPixels);
   const contrast=[];for(let i=0;i<bumpPixels.length;i+=4)contrast.push(bumpPixels[i]);
   if(Math.max(...contrast)-Math.min(...contrast)<15)throw Error('Masonry texture missing');
 }
 wallGeo.dispose();wallMaterial.dispose();
 bump.material.dispose();bumpGeo.dispose();bumpPhoto.dispose();bumpCover.dispose();bumpRoad.dispose();bumpRoadMat.dispose();

 // The same 3200m peak must render differently only when photo evidence changes.
 const peakScene=new T.Scene(),peakCamera=new T.OrthographicCamera(-50,50,50,-50,.1,500);
 peakScene.add(new T.AmbientLight(0xffffff,1.3));
 const peakHeight=3200/.9144;
 peakCamera.position.set(0,peakHeight+100,0);peakCamera.up.set(0,0,-1);peakCamera.lookAt(0,peakHeight,0);
 const peakGeo=geo.clone();peakGeo.translate(0,peakHeight,0);
 const peakPhoto=new T.DataTexture(new Uint8Array(66*66*4),66,66);
 const rockLand=new T.DataTexture(new Uint8Array(64*64).fill(Cover.rock),64,64,T.RedFormat);rockLand.needsUpdate=true;
 const noRoad=coverageTexture(new Uint8Array(512*512*4),512);
 const peak=terrainMaterial(basic,textures,noRoad,peakPhoto,0,0,null,rockLand,null,null,{latitude:46});
 const peakMesh=new T.Mesh(peakGeo,peak.material);peakScene.add(peakMesh);
 const pixel=new Uint8Array(4),gl=renderer.getContext();
 function colour(rgb){for(let i=0;i<peakPhoto.image.data.length;i+=4)peakPhoto.image.data.set([...rgb,1],i);peakPhoto.needsUpdate=true;}
 function renderPeak(){renderer.render(peakScene,peakCamera);gl.readPixels(64,64,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);return pixel[0]+pixel[1]+pixel[2];}
 colour([130,116,95]);const bare=renderPeak();
 colour([229,234,242]);const snow=renderPeak();
 if(snow<bare+55)throw Error('Snow evidence did not brighten the peak: '+bare+' / '+snow);
 peakScene.remove(peakMesh);peak.material.dispose();peakGeo.dispose();noRoad.dispose();peakPhoto.dispose();rockLand.dispose();
 // Changing the render range must eliminate the tile photo at the edge,
 // without discarding the terrain underneath it (including painted roads).
 const ru=renderRangeUniforms(textures);
 ru.uRenderMetres.value=1000;ru.uRangeCentre.value.set(-1600,-243.84);
 const outerWithoutPhoto=sampleBlend(0,0),outerWithPhoto=sampleBlend(100,100);
 if(diff(outerWithoutPhoto[0],outerWithPhoto[0])>2||diff(outerWithoutPhoto[1],outerWithPhoto[1])>2)throw Error('Local tile colour leaks past the render radius');
 // Compare identical ground pixels just inside and outside the optimized
 // shader branch, in cardinal and diagonal directions. The terrain stays
 // opaque and the colour must not jump at the end of the fade.
 setSatelliteBlend(textures,0,0);
 let radialSeam=0;
 for(const angle of [0,Math.PI/4,Math.PI/2]){
  ru.uRangeCentre.value.set(-243.84-997*Math.cos(angle),-243.84-997*Math.sin(angle));
  const inside=edgeSample();
  ru.uRangeCentre.value.set(-243.84-1003*Math.cos(angle),-243.84-1003*Math.sin(angle));
  radialSeam=Math.max(radialSeam,diff(inside,edgeSample()));
 }
 if(radialSeam>3)throw Error('Visible seam at circular relief boundary: '+radialSeam);
 setSatelliteBlend(textures,100,100);
 ru.uRenderMetres.value=1950;ru.uRangeCentre.value.set(0,0);
 const horizon=createHorizon({x:-2048,z:-2048,cols:65,rows:65,step:64,range:4000,heights:new Int16Array(65*65).fill(12800),latitude:46},{x:0,z:0},textures);
 peakScene.add(horizon.root);
 const canvas=document.createElement('canvas');canvas.width=canvas.height=64;
 const ctx=canvas.getContext('2d');
 function farColour(rgb){ctx.fillStyle='rgb('+rgb.join(',')+')';ctx.fillRect(0,0,64,64);horizon.setBackdrop({canvas,bounds:[2048,2048,1/4096,1/4096]});vistaUniforms(textures).uVistaAmount.value=1;}
 ru.uRenderMetres.value=1000;setRenderRangeCentre(textures,peakCamera.position,{x:0,z:0});
 farColour([130,116,95]);const farBare=renderPeak();
 farColour([229,234,242]);const farSnow=renderPeak();
 if(farSnow<farBare+55)throw Error('Horizon snow evidence did not brighten the peak: '+farBare+' / '+farSnow);
 // The atlas must not make a uniform regional colour square, but
 // its fine contrast is still visible against the common EOX colour.
 peakCamera.far=10000;peakCamera.updateProjectionMatrix();peakCamera.position.set(3000,peakHeight+3000,0);peakCamera.lookAt(0,peakHeight,0);
 setRenderRangeCentre(textures,peakCamera.position,{x:0,z:0});
 farColour([168,127,82]);const eox=renderPeak();
 const ortho=document.createElement('canvas');ortho.width=ortho.height=512;const orthoCtx=ortho.getContext('2d');
 function showNAIP(stripe){
   orthoCtx.fillStyle='rgb(90,120,128)';orthoCtx.fillRect(0,0,512,512);
   if(stripe){orthoCtx.fillStyle='rgb(30,40,44)';orthoCtx.fillRect(254,0,5,512);}
   horizon.setDetailPhoto({canvas:ortho,bounds:[2048,2048,1/4096,1/4096],providers:['naip']});vistaUniforms(textures).uLocalAmount.value=1;
 }
 showNAIP(false);const flatNAIP=renderPeak();
 if(Math.abs(flatNAIP-eox)>4)throw Error('Uniform NAIP introduced a colour patch: '+eox+' / '+flatNAIP);
 showNAIP(true);const stripedNAIP=renderPeak();
 if(stripedNAIP>=flatNAIP-5)throw Error('NAIP fine detail was lost: '+flatNAIP+' / '+stripedNAIP);
 const vu=vistaUniforms(textures);vu.uLocalAmount.value=0;
 farColour([168,127,82]);const coarse=renderPeak();
 const sharp=document.createElement('canvas');sharp.width=sharp.height=256;
 const sharpCtx=sharp.getContext('2d');sharpCtx.fillStyle='rgb(40,70,30)';sharpCtx.fillRect(0,0,256,256);
 const times=new Uint8Array([0,0,0,255]),photoAtlas={canvas:sharp,bounds:[2048,2048,1/4096,1/4096],times,width:1,height:1,range:30000,started:performance.now()};
 horizon.setDistantPhoto(photoAtlas);vu.uDistantClock.value=vu.uDistantStart.value;const initial=renderPeak();
 vu.uDistantClock.value=vu.uDistantStart.value+2;const halfway=renderPeak();
 vu.uDistantClock.value=vu.uDistantStart.value+5;const finished=renderPeak();
 if(Math.abs(initial-coarse)>2||finished>=coarse-10||halfway>=coarse-1||halfway<=finished+1)throw Error('Distant photo fade: '+[coarse,initial,halfway,finished]);
 setSatelliteBlend(textures,100,0);const highDisabled=renderPeak();
 if(Math.abs(highDisabled-finished)>2)throw Error('Disabled regional imagery unexpectedly removed global distant detail: '+[finished,highDisabled]);
 setSatelliteBlend(textures,0,0);const lowDisabled=renderPeak();
 if(Math.abs(lowDisabled-coarse)<5)throw Error('Low-res horizon slider did not change colour: '+[coarse,lowDisabled]);
 setSatelliteBlend(textures,0,100);const highOnly=renderPeak();
 if(Math.abs(highOnly-lowDisabled)>2)throw Error('Global distant imagery ignored the global blend setting: '+[lowDisabled,highOnly]);
 setSatelliteBlend(textures,100,0);
 times[3]=0;horizon.setDistantPhoto(photoAtlas);if(Math.abs(renderPeak()-coarse)>2)throw Error('Missing distant tile did not keep coarse imagery');
 horizon.dispose();ru.uRenderMetres.value=1950;ru.uRangeCentre.value.set(0,0);
 // The live simulator uses four directional shadow maps and a fifth
 // spotlight shadow for the bike headlight; the original fixture omitted
 // them and failed to catch the 16-sampler limit on mobile/ANGLE devices.
 const sunlight=new T.DirectionalLight(0xffffff,1);sunlight.position.set(0,30,15);scene.add(sunlight);
 const shadows=new SunShadows(scene,renderer,sunlight);
 const headlight=new T.SpotLight(0xffffff,.5,100);headlight.position.set(0,10,20);scene.add(headlight,headlight.target);
 shadows.attachHeadlight(headlight,()=>null);
 for(const source of [...shadows.lights,headlight]){source.castShadow=true;source.shadow.mapSize.set(64,64);source.shadow.map=new T.WebGLRenderTarget(64,64);}
 scene.traverse(o=>{if(o.isMesh)o.receiveShadow=true;});
 renderer.render(scene,camera);
 if(errors.length)throw Error(errors.join('\\n'));
 const program=renderer.properties.get(surface.material).currentProgram.program;
 const samplerTypes=new Set([gl.SAMPLER_2D,gl.SAMPLER_CUBE,gl.SAMPLER_2D_SHADOW,gl.SAMPLER_2D_ARRAY,gl.SAMPLER_2D_ARRAY_SHADOW,gl.SAMPLER_3D,gl.INT_SAMPLER_2D,gl.UNSIGNED_INT_SAMPLER_2D]);
 let samplerCount=0,shadowSlots=0;const samplerNames=[];
 for(let i=0;i<gl.getProgramParameter(program,gl.ACTIVE_UNIFORMS);i++){
  const u=gl.getActiveUniform(program,i);if(!samplerTypes.has(u.type))continue;
  samplerCount+=u.size;samplerNames.push(u.name);if(/shadowmap/i.test(u.name))shadowSlots+=u.size;
 }
 if(shadowSlots<5||samplerCount>16||!samplerNames.includes('uGroundPbr')||samplerNames.includes('uDistantMap')||samplerNames.includes('uDoloAsphalt')||samplerNames.includes('uCanopyMask'))throw Error('Near terrain sampler budget: '+samplerCount+' / shadows '+shadowSlots+' '+samplerNames.join(','));
 // Check that the lit road and grassy ground still produce different pixels.
 const topCamera=new T.OrthographicCamera(-50,50,50,-50,.1,500);
 topCamera.position.set(0,100,0);topCamera.up.set(0,0,-1);topCamera.lookAt(0,0,0);scene.remove(bridge.root);
 renderer.render(scene,topCamera);gl.readPixels(64,64,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);const roadPixel=[...pixel];
 gl.readPixels(24,64,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);const grassPixel=[...pixel];
 if(roadPixel.slice(0,3).every((v,i)=>Math.abs(v-grassPixel[i])<5))throw Error('Road and ground are not distinguishable: '+roadPixel+' / '+grassPixel);
 // Test the production packed land-cover path, including the same 55%
 // satellite blend used while riding. Uniform reference renders isolate
 // the class blending from texture variation and the satellite colour.
 const ecoScene=new T.Scene(),ecoCamera=new T.OrthographicCamera(-12,12,12,-12,.1,500);
 ecoCamera.position.set(0,120,0);ecoCamera.up.set(0,0,-1);ecoCamera.lookAt(0,0,0);
 ecoScene.add(new T.AmbientLight(0xffffff,2));
 const ecoGeo=new T.PlaneGeometry(200,200);ecoGeo.rotateX(-Math.PI/2);
 ecoGeo.setAttribute('terrainUV',new T.Float32BufferAttribute(Array.from(ecoGeo.attributes.position.array).filter((_,i)=>i%3!==1).map(v=>.5-v*.9144/487.68),2));
 const ecoGrid={values:new Float32Array(4225),latitude:39.82,longitude:2.81};
 mapCover(ecoGrid,[],243.84,243.84,487.68,.9144);
 applyEcology(ecoGrid,Float32Array.from({length:66**2},(_,i)=>i%66<33?30:20),null);
 const packedEco=packEcologyMaterials(ecoGrid,ecoGrid.materials,258,2);
 const ecoRoad=coverageTexture(new Uint8Array(512*512*4),512);
 const ecoRoadMat=new T.DataTexture(new Uint8Array(512*512),512,512,T.RedFormat);ecoRoadMat.needsUpdate=true;
 const ecoPhoto=coverageTexture(Uint8Array.from({length:66*66*4},(_,i)=>[150,138,90,1][i%4]),66);
 const ecoTextures=[Cover.meadow,Cover.scrub].map(kind=>{
   const d=new Uint8Array(258*258*2);for(let i=0;i<d.length;i+=2)d[i]=kind;
   return new T.DataTexture(d,258,258,T.RGFormat);
 });
 ecoTextures.push(new T.DataTexture(ecoGrid.materials,258,258,T.RGFormat),new T.DataTexture(packedEco.pixels,258,packedEco.height,T.RGFormat));
 const ecoMaterials=ecoTextures.map(t=>{t.needsUpdate=true;return terrainMaterial(basic,textures,ecoRoad,ecoPhoto,243.84/.9144,243.84/.9144,null,t,null,ecoRoadMat,ecoGrid).material;});
 const ecoMesh=new T.Mesh(ecoGeo,ecoMaterials[0]);ecoScene.add(ecoMesh);
 const ecoRender=mat=>{ecoMesh.material=mat;renderer.render(ecoScene,ecoCamera);const d=new Uint8Array(128*128*4);gl.readPixels(0,0,128,128,gl.RGBA,gl.UNSIGNED_BYTE,d);return d;};
 const ecologyTransitions=[];
 for(const percentage of [0,55]){
   setSatelliteBlend(textures,percentage,0);
   const [a,b,hard,soft]=ecoMaterials.map(ecoRender);
   let count=0,hardMiddle=0,softMiddle=0;
   for(let y=10;y<118;y++)for(let x=16;x<112;x++){
     const i=(y*128+x)*4;
     let contrast=0,h=0,t=0;
     for(let c=0;c<3;c++){const d=b[i+c]-a[i+c];contrast+=d*d;h+=(hard[i+c]-a[i+c])*d;t+=(soft[i+c]-a[i+c])*d;}
     if(contrast<16)continue;
     count++;h/=contrast;t/=contrast;
     if(h>.15&&h<.85)hardMiddle++;
     if(t>.15&&t<.85)softMiddle++;
   }
   if(count<1000||softMiddle<hardMiddle*1.6||softMiddle<hardMiddle+200)throw Error('Eco transition did not broaden at '+percentage+'%: '+[count,hardMiddle,softMiddle]);
   ecologyTransitions.push(hardMiddle+'/'+softMiddle);
 }
 ecoMaterials.forEach(m=>m.dispose());ecoTextures.forEach(t=>t.dispose());
 ecoGeo.dispose();ecoRoad.dispose();ecoRoadMat.dispose();ecoPhoto.dispose();setSatelliteBlend(textures,100,0);
 // The range mask preserves instancing and opaque depth, not alpha sorting.
 const rangeScene=new T.Scene(),rangeCamera=new T.OrthographicCamera(-1,1,1,-1,.1,10);
 const rangeMat=new T.MeshBasicMaterial({color:0xffffff});bindRenderRangeFade(rangeMat,ru);
 const instance=new T.InstancedMesh(new T.PlaneGeometry(2,2),rangeMat,1);instance.setMatrixAt(0,new T.Matrix4());rangeScene.add(instance);rangeCamera.position.z=3;
 const framePixels=new Uint8Array(128*128*4);
 function visiblePixels(distance,range,angle){ru.uRenderMetres.value=range;ru.uRangeCentre.value.set(distance*Math.cos(angle),distance*Math.sin(angle));renderer.render(rangeScene,rangeCamera);gl.readPixels(0,0,128,128,gl.RGBA,gl.UNSIGNED_BYTE,framePixels);let count=0;for(let i=0;i<framePixels.length;i+=4)if(framePixels[i]>200)count++;return count;}
 for(const range of [250,1000,2900,5000])for(const angle of [0,Math.PI/4,Math.PI/2]){
   const inner=visiblePixels(range*.65,range,angle),half=visiblePixels(range*.85,range,angle),outer=visiblePixels(range*1.01,range,angle);
   if(inner<16000||half<inner*.45||half>inner*.55||outer!==0)throw Error('Range dither coverage '+range+': '+[inner,half,outer]);
 }
 // Verify the real building material has the same circular cut-off.
 rangeScene.remove(instance);
 const house=new T.Mesh(new T.PlaneGeometry(2,2),new T.MeshBasicMaterial({color:0xffffff}));
 const houseEye={value:new T.Vector3(0,0,1000)};attachHouseFade(house,houseEye);rangeScene.add(house);
 for(const angle of [0,Math.PI/4,Math.PI/2]){
   houseEye.value.set(990*Math.cos(angle),990*Math.sin(angle),1000);
   const inner=visiblePixels(0,1000,angle);
   houseEye.value.set(1010*Math.cos(angle),1010*Math.sin(angle),1000);
   const outer=visiblePixels(0,1000,angle);
   if(inner<=0||outer!==0)throw Error('Circular building range '+angle+': '+[inner,outer]);
 }
 if(errors.length)throw Error(errors.join('\\n'));
 out.textContent='PASS terrain WebGL '+renderer.capabilities.isWebGL2+' atlas layers '+textures.terrain.image.depth+' | PBR 512x512x33 normal XYZ / roughness | '+samplerCount+'/16 near-terrain samplers with '+shadowSlots+' shadow slots | terrain, bridge, snow, slab edge blend, exposed rock under aerial colour, TreeGen grass tint, NAIP + progressive imagery + independent satellite blend | rock near/mid contrast and noise ratio '+rockStats+' | mapped rock feather endpoints/mid '+mountainFeatherStats+' | enlarged speed sign font fit | ground relief grass/chunky/asphalt/path/area/far/water '+bumpStats+' | live grass/gravel boost and extended range '+[boostedGrass,boostedGravel,extendedBump].map(v=>v.toFixed(2)).join('/')+' | legacy height preference max delta across 33 materials '+noHeightStats+' | farm center/rut/shoulder/relief '+[farmCenter,farmRuts,farmShoulder,farmRelief].map(v=>v.toFixed(2)).join('/')+' | bike center/shoulder/outside/relief '+[bikeCenter,bikeShoulder,bikeOutside,bikeRelief].map(v=>v.toFixed(2)).join('/')+' | singletrack core/shoulder/far/lit shoulder '+[grassTrackCore,grassTrackShoulder,grassTrackFar,grassTrackLitShoulder].map(v=>v.toFixed(2)).join('/')+' | gravel repeat ratio '+gravelRepeat.toFixed(2)+' | pale gravel RGB '+gravelMean.map(v=>v.toFixed(1)).join('/')+' | condition damage mean good/major/unknown/fair/bad/severe '+conditionStats.map(v=>v.mean.toFixed(3)).join('/')+' | unknown clean/damaged sections '+ordinaryRoad.quiet+'/'+ordinaryRoad.active+' | wet sand flat and reflective, dry sand relief retained, roughness live | ecology intermediate pixels at 0/55% '+ecologyTransitions.join(' and ')+' | circular relief seam delta '+radialSeam+' | programs '+renderer.info.programs.length;
 if(new URLSearchParams(location.search).has('satellite')){
   out.textContent+=' | satellite loading...';
   const controller=new AbortController(),frame=earthFrame([55.6863,12.567]),sample=satelliteSource(frame,controller.signal);
   const image=await sample(0,0,487.68),valid=image?.rgb.filter((v,i)=>i%4===3&&v>0).length??0;
   out.textContent=out.textContent.replace('satellite loading...',valid?'satellite decoded: '+valid+'/4356 valid samples':'satellite unavailable');
   controller.abort();
 }
}catch(e){out.textContent='FAIL '+e.stack;}
</script>`;
const server=createServer(async(req,res)=>{try{const path=new URL(req.url,'http://localhost').pathname;
if(path==='/__shader_wait'){await new Promise(r=>setTimeout(r,75));res.end('wait');return;}
if(path==='/__shader_test'){res.setHeader('content-type','text/html');res.end(html);return;}
const f=resolve(root,'.'+decodeURIComponent(path));if(!f.startsWith(root+sep)){res.writeHead(403);res.end();return;}
const mime={'.js':'text/javascript','.png':'image/png','.json':'application/json'};res.setHeader('content-type',mime[extname(f)]??'application/octet-stream');res.end(await readFile(f));
}catch{res.writeHead(404);res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
if(process.argv.includes('--serve')){console.log('Open http://127.0.0.1:'+server.address().port+'/__shader_test');await new Promise(()=>{});}
const profile=await mkdtemp(join(tmpdir(),'wowbike-shader-smoke-'));
const executable=process.env.CHROME_PATH||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const args=['--headless=new','--no-first-run','--disable-extensions','--disable-background-networking','--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-gpu-sandbox','--no-sandbox','--user-data-dir='+profile,'--virtual-time-budget='+ (process.env.CHROME_VIRTUAL_MS||65000),'--dump-dom','http://127.0.0.1:'+server.address().port+'/__shader_test'];
const child=spawn(executable,args,{windowsHide:true});let stdout='',stderr='';child.stdout.on('data',d=>stdout+=d);child.stderr.on('data',d=>stderr+=d);
const timeout=setTimeout(()=>child.kill(),110000);let code;try{code=await new Promise((ok,fail)=>{child.on('close',ok);child.on('error',fail);});}finally{clearTimeout(timeout);server.close();}
const result=stdout.match(/<pre id="result">([^]*?)<\/pre>/)?.[1];console.log(result??('Chrome exit '+code+' without fixture result. '+stderr.slice(-1300)));if(!result?.startsWith('PASS'))process.exitCode=1;
