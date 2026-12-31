import {buildingIdentity} from './building-generator.js?v=shore-path1';
import * as T from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {assetFadeClock} from './asset-fade.js?v=0.1.0-alpha.3-outland';
import {G,N,gpuEnabled} from './gpu-runtime.js';

const BASE=new URL('./assets/retro-architecture/',import.meta.url);
const NORTH=new Set(['denmark','northGermany','centralEurope','nordic','temperate']);
const MED=new Set(['mallorca','greece','iberia','mediterranean']);
const INDUSTRIAL=new Set(['warehouse','industrial','garage','garages','shed','barn','farm_auxiliary','manufacture']);
const COMMERCIAL=new Set(['retail','commercial','office','supermarket','hotel','shop']);
const WALL={brick:'brick',stone:'stone',sandstone:'stone',limestone:'stone',concrete:'plaster',cement:'plaster',plaster:'plaster',stucco:'plaster',wood:'wood',timber:'wood',metal:'metal',steel:'metal'};
const ROOF={tiles:'tiles',roof_tiles:'tiles',slate:'slate'};
const lower=v=>String(v??'').toLowerCase();
const hash=(v,salt)=>{let n=2166136261;for(const c of String(v))n=Math.imul(n^c.charCodeAt(0),16777619);return (Math.imul(n^salt,0x9e3779b1)>>>0);};
const openingOK=m=>m&&!m.alpha&&!m.atlasAlpha&&m.mode!=='repeat';
// The source labels are broad. Avoid fencing, machinery, floor/duct artwork
// and settings-specific signs in the default architecture recipes.
const safe=m=>m&&!m.alpha&&!m.atlasAlpha&&!m.aliases.some(a=>/fence|duct|sign|poster|damage|rubble|war_|flag|blood|floor|grate/i.test(a));
const roofOK=(m,tag)=>safe(m)&&(!tag||(tag==='tiles'?
  ['t2577','t2578'].includes(m.id)||!/slate/i.test(m.aliases[0]):
  m.id!=='t1847'&&!/tile|clay|tetto/i.test(m.aliases[0])));
const FACADE_LEVELS={t1882:2,t2242:2,t1568:4};
const BRICK_PERIOD={t1049:.55,t1050:.58,t1051:.55,t1607:.45,t1901:1.0,t1902:1.0,t1903:1.0,
 t1015:.7,t1016:.7,t1030:.7,t1035:.7,t1066:.7,t1067:.7,t2141:.7,t2142:.7,t2143:.7,
 t1344:.55,t1557:.55,t1608:.55,t1752:.55,t1806:.6};
// Reviewed atlas entries with a full-height weathering band or panel. Their
// vertical repeat belongs to a storey, not an arbitrary number of metres.
const STOREY_PANEL=new Set('t2503 t0719 t0725 t2244 t2151 t1528 t1352 t1760 t2204 t0768 t0786 t2119 t2615'.split(' '));
// Mirror discontinuous side edges rather than introducing a vertical seam.
const MIRROR_X=new Set('t1013 t1527 t0754 t0845 t1903 t0252 t2446'.split(' '));
// Weathered brick needs its original brick scale; mirror the vertical tile
// instead of stretching it to an entire floor and repeating dirt bands.
const MIRROR_Y=new Set('t1901 t1557 t1608 t1354 t2001 t2003 t1607 t1067 t1016'.split(' '));
const calibrated=m=>{
  const y=BRICK_PERIOD[m.id],mirror=(MIRROR_X.has(m.id)?1:0)+(MIRROR_Y.has(m.id)?2:0);
  return {...m,periodMetres:y?[y*m.runtimeSize[0]/m.runtimeSize[1],y]:m.periodMetres,storeyPanel:STOREY_PANEL.has(m.id),mirror};
};
export function architecturePalette(h,region){
  const family=h.design?.family;
  if(family==='industrial'||family==='commercial')return family;
  if(family==='alpine')return 'alpine';
  if(['mediterranean','italian','iberian','mallorcan','aegean','arid','tropical'].includes(family))return 'mediterranean';
  if(['danish','nordic','british','lowlands','central','french','american','temperate','eastAsian','civic'].includes(family))return 'northern';
  if(INDUSTRIAL.has(h.kind))return 'industrial';
  if(COMMERCIAL.has(h.kind)||/modern|international|brutalism/i.test(h.architecture??'')||h.wallMaterial==='glass')return 'commercial';
  if(region==='alpine')return 'alpine';
  if(MED.has(region))return 'mediterranean';
  if(NORTH.has(region))return 'northern';
  return null;
}
export function selectArchitecture(h,colours,manifest,byId=new Map(manifest.materials.map(m=>[m.id,m])),flat=false,shortlists){
  const palette=architecturePalette(h,colours.region),p=manifest.regionalPalettes[palette];
  if(!p)return {};
  const key=buildingIdentity(h),wt=lower(h.wallMaterial),rt=lower(h.roofMaterial),hint=wt||lower(h.design?.wall),roofHint=rt||lower(h.design?.roof);
  const pick=(ids,salt,target,check=safe)=>{
    const c=target?new T.Color(target).convertLinearToSRGB().toArray().map(x=>Math.round(x*255/24)*24):null;
    const cacheKey=(ids??[]).join(',')+'|'+salt+'|'+(c?.join(',')??'')+'|'+(salt===613?rt:'')+'|'+(salt===47&&palette==='mediterranean'&&!h.wallColor?'varied':'');
    let entries=shortlists?.get(cacheKey);
    if(!entries){
      entries=[...new Set(ids??[])].map(id=>byId.get(id)).filter(check);
      if(c){
        const dist=m=>m.averageSRGB.reduce((sum,v,i)=>sum+(v-c[i])**2,0);
        entries.sort((a,b)=>dist(a)-dist(b)||a.id.localeCompare(b.id));entries=entries.slice(0,salt===47&&palette==='mediterranean'&&!h.wallColor?Math.min(7,entries.length):3);
      }
      if(shortlists){if(shortlists.size>=1024)shortlists.clear();shortlists.set(cacheKey,entries);}
    }
    return entries.length?entries[hash(key,salt)%entries.length]:null;
  };
  const walls=p.wall,industrial=manifest.regionalPalettes.industrial.wall;
  let wallPool=hint?(walls[WALL[hint]]?.length?walls[WALL[hint]]:industrial[WALL[hint]]):
    palette==='industrial'?[...walls.plaster,...walls.brick,...walls.metal]:
    palette==='commercial'?[...walls.plaster,...walls.brick,...walls.stone]:
    [...walls.plaster,...walls.brick,...walls.stone,...(palette==='alpine'?walls.wood:[])];
  if(hint==='concrete'||hint==='cement')wallPool=industrial.plaster.filter(id=>/concrete/i.test(byId.get(id)?.aliases[0]??''));
  const roofPool=flat||h.roofShape==='flat'?[]:roofHint?(p.roof[ROOF[roofHint]]??[]):palette==='mediterranean'?p.roof.tiles:[...p.roof.tiles,...p.roof.slate];
  // Explicit colours remain the actual base colour; select compatible artwork
  // then normalize colour variation around it in the shader. Unknown materials
  // and glass retain their original untextured reconstruction.
  const selectedWall=pick(wallPool,47,colours.wall,m=>safe(m)&&m.mode==='repeat');
  const wall=selectedWall?calibrated(selectedWall):null;
  const roof=pick(roofPool,613,colours.roof,m=>roofOK(m,ROOF[roofHint])&&m.mode==='repeat');
  const genericOpenings=h.design?.religious||['arid','tropical','eastAsian'].includes(h.design?.family);
  const upper=h.design?.upperWood?pick(p.wall.wood??industrial.wood,101,null,safe):null;
  return {palette,wall,roof,upperWall:upper?calibrated(upper):null,
    window:wt==='glass'||genericOpenings?null:pick(p.window,71,null,openingOK),
    door:genericOpenings?null:pick(p.door,91,null,openingOK),
    // Only these reviewed multi-storey bays have known floor counts and no
    // baked entrance. Enabling them requires matching geometry at each wall.
    facade:wt||h.wallColor||h.part||h.base?null:pick(p.facade,191,colours.wall,m=>safe(m)&&Boolean(FACADE_LEVELS[m.id]))};
}
export function wallUV(a,b,floor,entry,storey){
  if(!entry)return null;
  const dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz)||1;
  let [w,h]=entry.periodMetres;
  if(entry.mode==='repeat'&&Number.isFinite(storey)&&storey>0){
    // Large panels and visibly banded plaster repeat once per storey. Small
    // brick/stone/wood tiles keep their physical proportions, with whole
    // repeats per floor. Avoid huge panels on unusually tall industrial bays.
    const repeats=entry.storeyPanel?Math.max(1,Math.round(storey/Math.max(5.5,h))):Math.max(1,Math.round(storey/h));
    const period=storey/repeats;
    if(entry.storeyPanel||Math.abs(period/h-1)<=.25){w*=period/h;h=period;}
  }
  return p=>[((p[0]-a[0])*dx+(p[1]-a[1])*dz)/len/w,(p[2]-floor)/h];
}
// Per-plane metric roof projection. The common ridge coordinate is retained;
// hipped/complex faces select their dominant slope without vertical stretching.
export function roofUV(field,vertices,entry){
  if(!entry)return null;
  const [w,h]=entry.periodMetres;
  const [a,b,c]=vertices,u=[b[0]-a[0],b[1]-a[1],b[2]-a[2]],v=[c[0]-a[0],c[1]-a[1],c[2]-a[2]];
  const n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
  const al=field.along,cr=field.cross,axis=[al([1,0]),al([0,1])];
  const sa=Math.abs(n[2])>1e-8?-(n[0]*axis[0]+n[1]*axis[1])/n[2]:0;
  const sc=Math.abs(n[2])>1e-8?-(-n[0]*axis[1]+n[1]*axis[0])/n[2]:0;
  const s=Math.hypot(sa,sc),slope=Math.hypot(1,s);
  const da=s>1e-6?sa/s:0,dc=s>1e-6?sc/s:1;
  return p=>{
    const x=al(p)-field.midA,y=cr(p)-field.mid;
    // Stretch only along the local downhill vector; world metres on the face.
    const extra=(x*da+y*dc)*(slope-1);
    return [(x+extra*da)/w,(y+extra*dc)/h];
  };
}
// Fit art without changing the existing available opening envelope.
export function fitOpening(w,h,entry){
  if(!entry)return [w,h];
  const aspect=entry.runtimeSize[0]/entry.runtimeSize[1];
  return [Math.min(w,h*aspect),Math.min(h,w/aspect)];
}
export function facadeBay(entry,levels,len,height){
  if(!entry||FACADE_LEVELS[entry.id]!==levels||!Number.isFinite(height)||height<=0)return null;
  const storey=height/levels;
  if(storey<2.65||storey>4.1)return null;
  const nominal=height*entry.runtimeSize[0]/entry.runtimeSize[1],bays=Math.round(len/nominal);
  if(bays<1||Math.abs(len/bays/nominal-1)>.15)return null;
  return {...entry,mode:'facade',periodMetres:[len/bays,height]};
}

export function mergeFacadeDetails(base,details){
  if(!details||details.version!==1||details.page.index!==base.pages.length)return base;
  const regionalPalettes={...base.regionalPalettes};
  const med=regionalPalettes.mediterranean;
  regionalPalettes.mediterranean={...med,door:[...med.door,...details.door],window:[...med.window,...details.window]};
  return {...base,pages:[...base.pages,details.page],materials:[...base.materials,...details.materials],regionalPalettes,detailGroups:details.groups};
}
export const PANEL_UVS=[[0,0],[1,0],[1,1],[0,1]];
export const architectureEnabled={value:1};
const textureLoader=()=>new T.TextureLoader();
export function createArchitectureLibrary(manifest,{base=BASE,loadTexture=url=>textureLoader().loadAsync(url),native=gpuEnabled}={}){
  const byId=new Map(manifest.materials.map(m=>[m.id,m])),pages=new Map(),shortlists=new Map();
  const fallback=new T.DataTexture(new Uint8Array([255,255,255,255]),1,1);
  fallback.colorSpace=T.SRGBColorSpace;fallback.needsUpdate=true;
  const pageCount=manifest.pages.length;
  const samplerNames=Array.from({length:pageCount},(_,i)=>'uArch'+i);
  const samples=samplerNames.map((name,i)=>(i?'else ':'')+'if(archPage=='+i+')tex=textureLod('+name+',coord,mip);').join(' ');
  const uniforms={uArchEnabled:architectureEnabled,uArchClock:assetFadeClock,uArchStart:{value:new Float32Array(pageCount).fill(1e9)}};
  for(let i=0;i<pageCount;i++)uniforms['uArch'+i]={value:fallback};
  // Distinct placeholder textures avoid aliasing atlas bindings before their
  // individual page has loaded. Only pages in a batch are actually sampled.
  const nativePages=native?Array.from({length:pageCount},()=>{const t=fallback.clone();t.needsUpdate=true;return {fallback:t,node:N.texture(t)};}):null;
  let generationMs=0,batches=0,triangles=0,builds=0;
  function acquire(index){
    let page=pages.get(index);
    if(page){page.refs++;clearTimeout(page.timer);return;}
    const def=manifest.pages.find(p=>p.index===index);if(!def)return;
    page={refs:1,texture:null,timer:null};pages.set(index,page);
    page.task=Promise.resolve().then(()=>loadTexture(new URL(def.file,base).href)).then(tex=>{
      if(!tex)return;
      if(pages.get(index)!==page){tex.dispose();return;}
      tex.colorSpace=T.SRGBColorSpace;tex.magFilter=T.LinearFilter;tex.minFilter=T.LinearMipmapLinearFilter;
      tex.wrapS=tex.wrapT=T.ClampToEdgeWrapping;tex.generateMipmaps=true;tex.anisotropy=1;tex.needsUpdate=true;
      page.texture=tex;uniforms['uArch'+index].value=tex;uniforms.uArchStart.value[index]=assetFadeClock.value;
      if(nativePages)nativePages[index].node.value=tex;
    }).catch(err=>{page.error=String(err);});
  }
  function release(index){
    const p=pages.get(index);if(!p||--p.refs>0)return;
    p.timer=setTimeout(()=>{
      if(p.refs>0||pages.get(index)!==p)return;
      pages.delete(index);p.texture?.dispose();uniforms['uArch'+index].value=fallback;uniforms.uArchStart.value[index]=1e9;
      if(nativePages)nativePages[index].node.value=nativePages[index].fallback;
    },15000);p.timer?.unref?.();
  }
  function attach(mesh,data){
    if(!data.used.size)return;
    const g=mesh.geometry;let mat=mesh.material;
    g.setAttribute('archUV',new T.Float32BufferAttribute(data.uv,2));
    g.setAttribute('archRect',native?new T.Float32BufferAttribute(data.rect,4):new T.Uint16BufferAttribute(data.rect,4));
    g.setAttribute('archMeta',native?new T.Float32BufferAttribute(data.meta,2):new T.Int8BufferAttribute(data.meta,2));
    g.setAttribute('archMean',native?new T.Float32BufferAttribute(data.mean.map(v=>v/65535),3):new T.Uint16BufferAttribute(data.mean,3,true));
    for(const i of data.used)acquire(i);
    const count=g.attributes.position.count/3;batches++;triangles+=count;
    mesh.userData.architecture=true;
    if(native){const old=mat;mat=mesh.material=nativeArchitecture(old,data.used,nativePages,uniforms);old.dispose();}
    mat.addEventListener('dispose',()=>{for(const i of data.used)release(i);batches--;triangles-=count;});
    if(native)return;
    mat.onBeforeCompile=shader=>{
      Object.assign(shader.uniforms,uniforms);
      shader.vertexShader=shader.vertexShader.replace('#include <common>',`#include <common>
        attribute vec2 archUV; attribute vec4 archRect; attribute vec2 archMeta; attribute vec3 archMean;
        varying vec2 vArchUV; varying vec4 vArchRect; varying vec2 vArchMeta; varying vec3 vArchMean;`)
        .replace('#include <uv_vertex>',`#include <uv_vertex>
        vArchUV=archUV; vArchRect=archRect/1024.; vArchMeta=archMeta; vArchMean=archMean;`);
      shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
        varying vec2 vArchUV; varying vec4 vArchRect; varying vec2 vArchMeta; varying vec3 vArchMean;
        uniform sampler2D ${samplerNames.join(',')};
        uniform float uArchEnabled,uArchClock,uArchStart[${pageCount}];`)
        .replace('#include <map_fragment>',`#include <map_fragment>
        vec2 archDx=dFdx(vArchUV*vArchRect.zw)*1024.;
        vec2 archDy=dFdy(vArchUV*vArchRect.zw)*1024.;
        float archMip=max(0.,.5*log2(max(1.,max(dot(archDx,archDx),dot(archDy,archDy)))));
        int archPage=int(vArchMeta.x+.5);
        bool cutout=vArchMeta.y>5.5;
        if(cutout && (uArchEnabled<.5 || archMip>=5. || uArchClock<uArchStart[archPage]))discard;
        if(vArchMeta.x>=0. && uArchEnabled>.5 && archMip<6. && uArchClock>=uArchStart[archPage]){
          float archFade=smoothstep(0.,1.,uArchClock-uArchStart[archPage])*(1.-smoothstep(3.,6.,archMip));
          float mode=vArchMeta.y;
          bool repeatWall=mode<.5||(mode>2.5&&mode<5.5);
          vec2 uv0=repeatWall?fract(vArchUV):clamp(vArchUV,0.,1.);
          if(mode>1.5&&mode<2.5)uv0.x=fract(vArchUV.x);
          if(mode>2.5&&mode<5.5){
            // Mirror only the reviewed non-seamless axes. Atlas padding is
            // retained and derivatives still use the unwrapped coordinates.
            float flags=mode-2.;
            if(mod(flags,2.)>.5)uv0.x=1.-abs(mod(vArchUV.x,2.)-1.);
            if(flags>1.5)uv0.y=1.-abs(mod(vArchUV.y,2.)-1.);
          }
          vec2 coord=vArchRect.xy+uv0*vArchRect.zw;
          float mip=min(archMip,3.);
          vec4 sampled=vec4(1.);
          {vec4 tex=vec4(1.); ${samples} sampled=tex;}
          if(cutout){
            float coverage=archFade*(1.-smoothstep(2.5,5.,archMip));
            if(sampled.a<.42||fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))>coverage)discard;
            archFade=1.;
          }
          vec3 tex=sampled.rgb;
          // Normalize surface variation to the existing OSM/satellite colour.
          // Opening artwork is not multiplied by the colour of the walls.
          vec3 detail=clamp(tex/max(vArchMean,vec3(.035)),vec3(.22),vec3(3.));
          // Retain brick joints and surface wear, but remove most of the
          // source atlas hue. The per-building vertex tint owns the colour.
          vec3 luma=vec3(.2126,.7152,.0722);
          float relative=clamp(dot(tex,luma)/max(dot(vArchMean,luma),.035),.22,2.4);
          detail=mix(vec3(relative),detail,.20);
          vec3 surface=diffuseColor.rgb*mix(vec3(1.),detail,.72);
          if(!repeatWall)surface=tex;
          if(mode>1.5&&mode<2.5)surface=mix(tex,clamp(diffuseColor.rgb*detail,0.,1.),.65);
          diffuseColor.rgb=mix(diffuseColor.rgb,clamp(surface,0.,1.),archFade);
        }`);
    };
    mat.customProgramCacheKey=()=> 'regional-architecture-v5-'+pageCount;
  }
  return {manifest,byId,attach,select:(h,colour,flat)=>selectArchitecture(h,colour,manifest,byId,flat,shortlists),
    record(ms){generationMs+=ms;builds++;},
    async ready(){await Promise.all([...pages.values()].map(p=>p.task));},
    stats(){const loaded=[...pages].filter(([,p])=>p.texture).map(([i])=>manifest.pages.find(p=>p.index===i).region);
      return {batches,triangles,loaded,estimatedMiB:loaded.length*1024*1024*4*4/3/1048576,meanGenerationMs:builds?generationMs/builds:0,failed:[...pages.values()].filter(p=>p.error).length};}};
}
function nativeArchitecture(source,used,pages,uniforms){
  const Mat=source.isMeshBasicMaterial?G.MeshBasicNodeMaterial:G.MeshLambertNodeMaterial;
  const mat=new Mat({side:source.side,vertexColors:false});
  const uv=N.attribute('archUV','vec2'),rect=N.attribute('archRect','vec4').div(1024),meta=N.attribute('archMeta','vec2'),mean=N.attribute('archMean','vec3'),base=N.attribute('color','vec3');
  const clock=N.uniform(0).onRenderUpdate(()=>assetFadeClock.value),enabled=N.uniform(1).onRenderUpdate(()=>architectureEnabled.value);
  mat.colorNode=N.Fn(()=>{
    const dx=N.dFdx(uv.mul(rect.zw)).mul(1024),dy=N.dFdy(uv.mul(rect.zw)).mul(1024),mip=N.dot(dx,dx).max(N.dot(dy,dy)).max(1).log2().mul(.5);
    const mode=meta.y,cutout=mode.greaterThan(5.5),repeat=mode.lessThan(.5).or(mode.greaterThan(2.5).and(mode.lessThan(5.5)));
    const tile=N.select(repeat,uv.fract(),uv.clamp(0,1)).toVar();
    N.If(mode.greaterThan(1.5).and(mode.lessThan(2.5)),()=>tile.x.assign(uv.x.fract()));
    const mirror=N.float(1).sub(uv.mod(2).sub(1).abs()),flags=mode.sub(2);
    N.If(repeat.and(mode.greaterThan(2.5)),()=>{N.If(flags.mod(2).greaterThan(.5),()=>tile.x.assign(mirror.x));N.If(flags.greaterThan(1.5),()=>tile.y.assign(mirror.y));});
    const coord=rect.xy.add(tile.mul(rect.zw)),tex=N.vec4(1).toVar(),start=N.float(1e9).toVar();
    for(const i of used){const ready=N.uniform(1e9).onRenderUpdate(()=>uniforms.uArchStart.value[i]);N.If(meta.x.round().equal(i),()=>{tex.assign(pages[i].node.sample(coord).level(mip.min(3)));start.assign(ready);});}
    const active=meta.x.greaterThanEqual(0).and(enabled.greaterThan(.5)).and(clock.greaterThanEqual(start)),fade=N.smoothstep(0,1,clock.sub(start)).mul(N.float(1).sub(N.smoothstep(3,6,mip))).mul(active.toFloat());
    const noise=N.fract(N.fract(N.dot(N.screenCoordinate.xy,N.vec2(.06711056,.00583715))).mul(52.9829189));
    N.If(cutout.and(active.not().or(mip.greaterThanEqual(5)).or(tex.a.lessThan(.42)).or(noise.greaterThan(fade.mul(N.float(1).sub(N.smoothstep(2.5,5,mip)))))),()=>N.Discard());
    const luma=N.vec3(.2126,.7152,.0722),detail=N.mix(N.vec3(N.dot(tex.rgb,luma).div(N.dot(mean,luma).max(.035)).clamp(.22,2.4)),tex.rgb.div(mean.max(.035)).clamp(.22,3),.20);
    const wall=base.mul(N.mix(N.vec3(1),detail,.72)),facade=N.mix(tex.rgb,base.mul(detail).clamp(0,1),.65),surface=N.select(repeat,wall,N.select(mode.greaterThan(1.5).and(mode.lessThan(2.5)),facade,tex.rgb));
    return N.vec4(N.mix(base,surface.clamp(0,1),N.select(cutout,N.float(1),fade)),1);
  })();mat.userData.nativeArchitecture=true;return mat;
}
let pending;
export function getArchitectureLibrary(native=gpuEnabled){
  return pending??=(async()=>{
    try{const r=await fetch(new URL('regional-materials.json',BASE),{signal:AbortSignal.timeout(6000)});if(!r.ok)throw Error('HTTP '+r.status);const m=await r.json();
      try{const d=await fetch(new URL('facade-details.json',BASE),{signal:AbortSignal.timeout(3500)});if(d.ok)return createArchitectureLibrary(mergeFacadeDetails(m,await d.json()),{native});}catch{}
      return createArchitectureLibrary(m,{native});}
    catch(e){console.warn('Regional architecture unavailable, retaining original buildings',e);return null;}
  })();
}
export function architectureVertexData(){
  const uv=[],rect=[],meta=[],mean=[],used=new Set(),means=new Map(),rects=new Map();
  return {uv,rect,meta,mean,used,tri(entry,points,coords){
    if(entry&&coords){
      used.add(entry.page);
      let values=means.get(entry.id);if(!values){values=new T.Color().setRGB(...entry.averageSRGB.map(v=>v/255),T.SRGBColorSpace).toArray().map(v=>Math.round(v*65535));means.set(entry.id,values);}
      const mode=entry.mode==='repeat'?(entry.mirror?2+entry.mirror:0):entry.mode==='facade'?2:entry.mode==='cutout'?6:1;
      let bounds=rects.get(entry.id);if(!bounds){bounds=entry.uvRect.map(v=>Math.round(v*1024));rects.set(entry.id,bounds);}
      for(let i=0;i<3;i++){uv.push(...(typeof coords==='function'?coords(points[i]):coords[i]));rect.push(...bounds);meta.push(entry.page,mode);mean.push(...values);}
    }else for(let i=0;i<3;i++){uv.push(0,0);rect.push(0,0,0,0);meta.push(-1,0);mean.push(65535,65535,65535);}
  }};
}
