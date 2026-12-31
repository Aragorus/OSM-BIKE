// Run the actual production terrain shader against Chrome/ANGLE WebGL2.
// Local fixture only, no terrain/satellite network requests.
import {createServer} from 'node:http';
import {readFile,mkdtemp,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {resolve,dirname,join,extname,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../public');
const html=`<!doctype html><meta charset=utf-8><pre id=result>RUNNING</pre><script type=module>
import * as T from '/vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {loadDolomitesTextures,terrainMaterial,coverageTexture} from '/dolomites-textures.js?v=alpine-realism1';
import {Cover as C,mapCover} from '/earth-cover.js?v=alpine-realism1';
import {gridGeometry} from '/dolomites-grid.js';
import {terrainMesh,prepareTerrainBuffers} from '/terrain-mesh.js';
import {setSatelliteBlend} from '/vista-uniforms.js?v=imageryblend1';
import {WET_SAND_LAYER,BEACH_WRACK_LAYER} from '/beach-detail.js';
const out=document.querySelector('#result');
try {
 const errors=[],renderer=new T.WebGLRenderer({antialias:false,preserveDrawingBuffer:true});renderer.setSize(900,600);
 renderer.debug.onShaderError=(gl,p,v,f)=>errors.push([gl.getProgramInfoLog(p),gl.getShaderInfoLog(v),gl.getShaderInfoLog(f)].join(' '));
 let textures,loadError;loadDolomitesTextures(undefined,false,new AbortController().signal).then(t=>textures=t,e=>loadError=e);
 while(!textures&&!loadError)await fetch('/__shader_wait?'+performance.now(),{cache:'no-store'});
 if(loadError)throw loadError;
 if(!textures.local||textures.terrain.image.depth!==37)throw Error('Missing beach texture layers');
 const size=487.68,M=.9144,shore=-215,grid={east:0,north:0,values:new Float32Array(4225).fill(1/M),latitude:39.7,longitude:2.9};
 const rect=(l,r)=>[[l,-550],[l,30],[r,30],[r,-550]];
 mapCover(grid,[{code:C.ocean,rings:[rect(-550,shore)]},{code:C.sand,rings:[rect(shore,30)]}],0,0,size,M);
 const data=gridGeometry(grid);data.meshBuffers=prepareTerrainBuffers(data,{x:0,z:0});
 const land=new T.DataTexture(grid.materials,258,258,T.RGFormat);land.needsUpdate=true;
 const noRoad=coverageTexture(new Uint8Array(512*512*4),512),photo=new T.DataTexture(new Uint8Array(66*66*4),66,66);for(let i=0;i<photo.image.data.length;i+=4)photo.image.data.set([222,192,145,1],i);photo.needsUpdate=true;
 const scene=new T.Scene();scene.add(new T.AmbientLight(0xffffff,1.5));const sun=new T.DirectionalLight('#fff4e5',1.8);sun.position.set(20,40,15);scene.add(sun);
 const basic=new T.MeshStandardMaterial({roughness:1}),surface=terrainMaterial(basic,textures,noRoad,photo,0,0,null,land,null,null,grid);scene.add(terrainMesh(data,surface.material));
 const camera=new T.OrthographicCamera(-12,12,8,-8,.1,100);camera.position.set((shore+5)/M,8,-200/M);camera.up.set(0,0,-1);camera.lookAt(camera.position.x,0,camera.position.z);
 const gl=renderer.getContext(),pixels=()=>{renderer.render(scene,camera);const p=new Uint8Array(900*600*4);gl.readPixels(0,0,900,600,gl.RGBA,gl.UNSIGNED_BYTE,p);return p;};
 const image=textures.terrain.image.data,bytes=256*256*4,start=bytes*BEACH_WRACK_LAYER,wrack=image.slice(start,start+bytes);
 const coverage=wrack.filter((v,i)=>i%4===3&&v>50).length/(256*256);if(coverage<.012||coverage>.28)throw Error('Unexpected wrack coverage '+coverage);
 setSatelliteBlend(textures,100,100);const detailed=pixels();
 // The exact same camera with only wrack alpha disabled. Difference must be
 // confined to the landward beach strandlines, even at full satellite blend.
 for(let k=start+3;k<start+bytes;k+=4)image[k]=0;textures.terrain.needsUpdate=true;
 const noWrack=pixels();let changed=0,landward=0,levels=[0,0],count=[0,0];
 for(let y=0;y<600;y++)for(let x=0;x<900;x++){
   const k=(y*900+x)*4,d=Math.abs(detailed[k]-noWrack[k])+Math.abs(detailed[k+1]-noWrack[k+1])+Math.abs(detailed[k+2]-noWrack[k+2]);
   // Camera's +X projects to screen +X, same width as the view above.
   const dx=5+(x/900-.5)*24*M;
   if(d>4){changed++;if(dx<.15||dx>12)landward++;}
   if(dx>1&&dx<2.5){levels[0]+=noWrack[k]+noWrack[k+1]+noWrack[k+2];count[0]++;}
   if(dx>13&&dx<15){levels[1]+=noWrack[k]+noWrack[k+1]+noWrack[k+2];count[1]++;}
 }
 if(changed<200||landward>changed*.04)throw Error('Wrack not confined to shore '+changed+' / '+landward+' outside');
 if(levels[0]/count[0]>=levels[1]/count[1]-25)throw Error('Wet sand not darker at full photo blend '+levels.map((a,i)=>a/count[i]));
 image.set(wrack,start);textures.terrain.needsUpdate=true;
 // A flat water surface for visual inspection only; all beach shading above
 // uses the real terrain pipeline and its OSM moisture masks.
 const water=new T.Mesh(new T.PlaneGeometry(200,100),new T.MeshStandardMaterial({color:0x426b78,roughness:.36,transparent:true,opacity:.81}));water.rotation.x=-Math.PI/2;water.position.set(shore/M-100,0,-200/M);scene.add(water);
 setSatelliteBlend(textures,0,0);renderer.render(scene,camera);const preview=document.createElement('img');preview.id='beach-preview';preview.src=renderer.domElement.toDataURL();document.body.append(preview);
 if(errors.length)throw Error(errors.join(' '));out.textContent='PASS beach: '+changed+' strandline pixels, '+Math.round(coverage*100)+'% decal coverage, full imagery wet sand '+levels.map((a,i)=>Math.round(a/count[i])).join('/')+'; 37 layers, no extra geometry';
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
const args=['--headless=new','--no-first-run','--disable-extensions','--disable-background-networking','--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-gpu-sandbox','--no-sandbox','--user-data-dir='+profile,'--virtual-time-budget='+ (process.env.CHROME_VIRTUAL_MS||40000),'--dump-dom','http://127.0.0.1:'+server.address().port+'/__shader_test'];
const child=spawn(executable,args,{windowsHide:true});let stdout='',stderr='';child.stdout.on('data',d=>stdout+=d);child.stderr.on('data',d=>stderr+=d);
const timeout=setTimeout(()=>child.kill(),60000);let code;try{code=await new Promise((ok,fail)=>{child.on('close',ok);child.on('error',fail);});}finally{clearTimeout(timeout);server.close();}
const result=stdout.match(/<pre id="result">([^]*?)<\/pre>/)?.[1];const capture=stdout.match(/id="beach-preview"[^>]*src="data:image\/png;base64,([^"]+)/)?.[1];if(capture)await writeFile(resolve(root,'../.local/beach-preview.png'),Buffer.from(capture,'base64'));console.log(result??('Chrome exit '+code+' without fixture result. '+stderr.slice(-1300)));if(!result?.startsWith('PASS'))process.exitCode=1;
