import {gpuEnabled} from './gpu-runtime.js';
import {createGpuDeck} from './gpu-terrain-material.js';
import {alpineClimate} from './alpine-terrain.js?v=ground-parallax-safe1';
import * as T from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {bridgeAssembly,bridgeRailSpans} from './bridge-assembly.js?v=facade-paving1';
import {tunnelBore,TUNNEL_CEILING,TUNNEL_ROOF} from './tunnel-bore.js';
import {METRES_PER_WORLD_UNIT as M} from './units.js';
import {TILE_SIZE} from './adt.js?v=river3';
import {gridHeight} from './dolomites-grid.js?v=channel2';
import {roadTexture,roadWearLevel,packDeckMaterial,DECK_TUNNEL_FLAG,repeatMetres,TRACK_MATERIAL,LandTexture as L} from './local-ground.js?v=ground-parallax-safe1';
import {vistaUniforms,satelliteBlendGLSL} from './vista-uniforms.js?v=imageryblend1';
import {asphaltTintGLSL} from './asphalt-finish.js?v=ground-height2';
import {groundPbrUniforms,groundPbrTextureUniform,registerGroundPbrMaterial} from './ground-pbr-controls.js?v=normal-only1';
import {groundPbrGLSL} from './ground-pbr.js?v=normal-only1';
import {assetFadeClock} from './asset-fade.js?v=0.1.0-alpha.3-outland';
import {batch} from './vigo.js?v=ground-parallax-safe1';

// Supplement OSM's two carriageways and two cycleways with published
// dimensions. OSM identifies spans but generally doesn't give deck height.
// https://www.goldengate.org/bridge/history-research/statistics-data/design-construction-stats/
const gateWays=new Set([368033990,368049578,537838948,595194543,970229713,1267474226,1560010146,1560010147,1557712986,1557712987,1560010153,1560010154,1321812310]);
export function bridgeSurvey(frame){
  // Use the bends in both sidewalks at the towers. The approach curves away from this axis.
  const [x,z]=frame.project([37.814018,-122.477892]),[u,v]=frame.project([37.825495,-122.479235]);
  const length=Math.hypot(u-x,v-z),dx=(u-x)/length,dz=(v-z)/length;
  const station=(a,b)=>(a-x)*dx+(b-z)*dz-length*.5;
  const point=(s,r,h)=>[x+dx*(s+length*.5)-dz*r,z+dz*(s+length*.5)+dx*r,h];
  // Approximate the crest and approach grades, including the second
  // northern span beyond the short land section at Vista Point.
  const profile=s=>s<0?Math.max(53,80-27*(s/1300)**2):
    s<960?80-16*(s/960)**2:64+.021*(s-960);
  const isTower=(a,b)=>Math.abs(Math.abs(station(a,b))-640)<22&&Math.abs((b-z)*dx-(a-x)*dz)<26;
  return {isTower,matches:id=>gateWays.has(Math.floor(id/10)),point,profile,height:(a,b)=>profile(station(a,b))};
}

// The deck is a second riding surface. A rider below a bridge stays below
// it. Pass no reference for an explicit map start on a bridge.
export function bridgeAt(grid,x,z,reference,returnRow=false){
  if(!grid?.decks?.length)return null;
  let best=Infinity,height=null,choice=null;
  for(const row of grid.decks){
    const [a,b,c,d,w,,,h,y]=row;
    const dx=c-a,dz=d-b,u=grid.east-x-a,v=grid.north-z-b;
    const t=Math.max(0,Math.min(1,(u*dx+v*dz)/(dx*dx+dz*dz||1)));
    const dist=(u-t*dx)**2+(v-t*dz)**2;
    if(dist>=best||dist>(w/2+.18/M)**2)continue;
    const deck=(h+(y-h)*t+.045)/M;
    if(row.tunnel){
      if(reference==null||Math.abs(reference-deck)>2.1/M)continue;
    }else if(reference!=null&&reference<deck-1.6/M)continue;
    height=deck;best=dist;choice=row;
  }
  return returnRow?choice:height;
}

const up=(p,h)=>[p[0],p[1],p[2]+h];
const steel='#b4432b',edge='#d8d1b4';
function suspension(b,{point,profile},owned){
  for(const s of [-640,640]){
    if(!owned(point(s,0,0)))continue;
    for(const side of [-1,1]){
      const r=side*13;
      b.box(point(s,r,-7),10,16,75,steel);
      b.box(point(s,r,68),5,10,159,steel);
      for(const d of [-1,1])b.box(point(s,r+2*d,92),1.2,11,131,'#8e321e');
      b.box(point(s,r,225),6,11,3,steel);
    }
    for(const y of [16,44,65,112,151,186,211]){
      b.beam(point(s,-13,y),point(s,13,y),6,5.5,steel);
      b.beam(point(s,-13,y+5),point(s,13,y+5),7,.8,'#903420');
    }
  }
  const cable=s=>Math.abs(s)<=640?88+137*(s/640)**2:225-153*((Math.abs(s)-640)/343)**.8;
  for(const side of [-1,1])for(let s=-980;s<980;s+=10){
    const r=side*14;
    if(!owned(point(s,0,0)))continue;
    b.beam(point(s,r,cable(s)),point(s+10,r,cable(s+10)),1.02,1.02,steel);
    b.box(point(s,r,profile(s)-2),.135,.135,cable(s)-profile(s)+2,steel);
    b.beam(point(s,r,profile(s)-3.4),point(s+10,r,profile(s+10)-3.4),.52,3.2,steel);
    b.beam(point(s,-14,profile(s)-3.6),point(s,14,profile(s)-3.6),1,2.4,steel);
  }
}

// Keep bridges with the terrain tiles so a long crossing remains visible
// beyond the smaller vegetation window. Geometry is in the OSM metre frame.
export function bridgeMeshes(grid,origin,textures,surface=null){
  if(!grid.decks?.length)return null;
  const root=new T.Group(),east=grid.east*M,north=grid.north*M;
  root.scale.setScalar(1/M);root.position.set(-origin.x,0,-origin.z);
  const owned=([x,z])=>x<=east&&x>east-TILE_SIZE*M&&z<=north&&z>north-TILE_SIZE*M;
  const deck=batch(root,'OSM bridge pavement'),b=batch(root,'OSM bridge structure'),deckRows=[];
  const {roadLinks,pathLinks}=bridgeAssembly(grid.decks);
  // Interpolate the actual mitred pavement edge at a shared deck station.
  const edgeAt=(row,t,sign,h=0)=>{
    const [a,c]=row.shoulder,r=row[4]*M/2,ratio=sign*r/(r+.63);
    return [a.x+(c.x-a.x)*t+(a.dx+(c.dx-a.dx)*t)*ratio,
      a.z+(c.z-a.z)*t+(a.dz+(c.dz-a.dz)*t)*ratio,a.h+(c.h-a.h)*t+h];
  };
  // Extrude vertically from the structure to just below the lowest
  // footprint corner. Use the same refined triangles as tyre contact.
  function column([x,z,top],width,depth,color){
    const clamp=(v,limit)=>Math.max(limit-TILE_SIZE,Math.min(limit,v/M));
    let foot=top-.5;
    if(grid.values){
      for(const [u,v] of [[0,0],[-1,-1],[-1,1],[1,-1],[1,1]]){
        const h=gridHeight(grid,clamp(x+u*width/2,grid.east),clamp(z+v*depth/2,grid.north));
        if(h!=null)foot=Math.min(foot,h*M-1);
      }
    }else foot=top-20;
    b.box([x,z,foot],width,depth,top-foot,color);
  }
  for(const row of grid.decks){
    const [a,c]=row.shoulder;
    if(!owned([(a.x+c.x)/2,(a.z+c.z)/2]))continue;
    const r=row[4]*M/2,color=row.survey?steel:'#8a8b86';
    const at=(p,offset,h=0)=>[p.x+p.dx*offset/(r+.63),p.z+p.dz*offset/(r+.63),p.h+h];
    const p=at(a,0),q=at(c,0);
    deck.quad(at(a,-r,.045),at(a,r,.045),at(c,r,.045),at(c,-r,.045),'#ffffff');deckRows.push(row);
    if(row.tunnel){
      // Independent bore lining and soffit. The uncut hillside and the
      // crossing road above retain their own elevation and collision.
      const lining='#57554e',{inner,outer:rim}=tunnelBore(row,r);
      b.quad(at(a,-rim,TUNNEL_CEILING),at(a,rim,TUNNEL_CEILING),at(c,rim,TUNNEL_CEILING),at(c,-rim,TUNNEL_CEILING),lining);
      b.quad(at(a,-rim,TUNNEL_ROOF),at(a,rim,TUNNEL_ROOF),at(c,rim,TUNNEL_ROOF),at(c,-rim,TUNNEL_ROOF),lining);
      for(const [end,other,portal] of [[a,c,row.startPortal],[c,a,row.endPortal]]){
        if(!portal)continue;
        const len=Math.hypot(end.x-other.x,end.z-other.z)||1;
        const apron={...end,x:end.x+2*(end.x-other.x)/len,z:end.z+2*(end.z-other.z)/len,
          h:end.h+2*(end.h-other.h)/len-.12};
        deck.quad(at(end,-rim,.045),at(end,rim,.045),at(apron,rim,.045),at(apron,-rim,.045),'#ffffff');deckRows.push(row);
        b.beam(at(end,-rim,4.69),at(end,rim,4.69),.65,.65,'#afa28f');
        for(const d of [-1,1])b.beam(at(end,d*inner,-.42),at(end,d*rim,-.42),.63,5.4,'#948978');
      }
      if(row[6]%15<6)b.beam(at(a,-.86,4.72),at(a,.86,4.72),.46,.11,'#ffedbc');
      for(const d of [-1,1]){
        for(const offset of [inner,rim]){
          b.quad(at(a,d*offset,-.45),at(c,d*offset,-.45),at(c,d*offset,TUNNEL_ROOF),at(a,d*offset,TUNNEL_ROOF),'#736d60');
        }
        b.quad(at(a,d*r,0),at(c,d*r,0),at(c,d*rim,0),at(a,d*rim,0),lining);
        b.beam(at(a,d*inner,1.05),at(c,d*inner,1.05),.11,.12,edge);
        if(row.paint!=='none')b.beam(at(a,d*(r-.26),.062),at(c,d*(r-.26),.062),.115,.01,edge);
      }
      if(row.paint==='full')b.beam(up(p,.062),up(q,.062),.12,.01,edge);
      continue;
    }
    // Connect each adjoining cycle deck to the roadway, leaving both
    // original surface widths and riding profiles intact. The concrete gap
    // fill is part of the shared slab, rather than a second road ribbon.
    const connections=roadLinks.get(row)??[];
    for(const link of connections){
      if(link.gap<=.01)continue;
      const side=Math.sign(link.offset),[a0,c0]=[edgeAt(row,link.lo,side,.04),edgeAt(row,link.hi,side,.04)];
      const ps=link.p1>link.p0?-side:side;
      const a1=edgeAt(link.path,link.p0,ps,.04),c1=edgeAt(link.path,link.p1,ps,.04);
      const quad=(p,q,r,s)=>side===1?b.quad(p,q,r,s,color):b.quad(q,p,s,r,color);
      quad(a0,a1,c1,c0);quad(up(a1,-.68),up(a0,-.68),up(c0,-.68),up(c1,-.68));
    }
    const attached=pathLinks.get(row)??[];
    const attachedAt=t=>attached.some(l=>t>=Math.min(l.p0,l.p1)-.02&&t<=Math.max(l.p0,l.p1)+.02);
    const girder=row.survey&&!row.cycle?r*2+2.6:r*2;
    b.beam(up(p,-.64),up(q,-.64),girder,.64,color);
    for(const d of [-1,1]){
      const offset=d*(r-.1);
      const left=at(a,offset),right=at(c,offset);
      // A shared bridge retains the road-side safety rail as the divider.
      // Omit the redundant cycle-side rail only where coverage is complete.
      const joined=attached.filter(l=>(l.p1>l.p0?-1:1)*Math.sign(l.offset)===d)
        .reduce((n,l)=>n+Math.abs(l.p1-l.p0),0)>.985;
      if(!joined)for(const [l,r] of bridgeRailSpans(row,grid.decks,left,right)){
        b.box(l,.13,.13,1.14,color);
        for(const y of [.36,.71,1.08])b.beam(up(l,y),up(r,y),.13,.09,color);
      }

      if(row.paint!=='none')b.beam(at(a,d*(r-.34),.062),at(c,d*(r-.34),.062),.115,.01,edge);
    }
    if(row.survey&&!row.cycle){
      if(row[6]%12<6)for(const d of [-1,1])b.beam(at(a,d*r/3,.062),at(c,d*r/3,.062),.13,.01,edge);
    }else if(!row.survey){
      const kind=row.attrs?.structure,station=row[6]??0,len=Math.hypot(p[0]-q[0],p[1]-q[1]),span=Math.max(9,Math.min(row.attrs?.spanLength??48,kind==='suspension'||kind==='cable-stayed'?190:48));
      const first=station%span,last=(station+len)%span,wrap=last<first;
      const piers=kind!=='arch'&&kind!=='suspension'&&kind!=='cable-stayed';
      const pierAt=(offset,h)=>{
        const t=wrap?Math.min(1,(span-first)/len):0;
        const A=at(a,offset,h),B=at(c,offset,h);
        return A.map((value,i)=>value+(B[i]-value)*t);
      };
      if(piers&&!row.noPier&&(wrap||station<.5)){
        const t=wrap?Math.min(1,(span-first)/len):0;
        if(!attachedAt(t)){
          let left=-r,right=r;
          for(const l of connections)if(t>=l.lo-.02&&t<=l.hi+.02){
            const half=l.path[4]*M/2;
            left=Math.min(left,l.offset-half);right=Math.max(right,l.offset+half);
          }
          column(pierAt((left+right)*.5,-.5),Math.max(1,(right-left)*.5+(connections.length?.3:0)),1.6,color);
        }
      }
      if(kind==='arch'){
        const curve=s=>-Math.min(18,span*.36)*(1-Math.sin(Math.PI*s/span))-.82;
        for(const d of [-1,1]){
          const A=at(a,d*r*.68,curve(first)),Q=at(c,d*r*.68,curve(wrap?span:last));
          b.beam(A,Q,.62,.85,color);b.box(up(A,.2),.34,.34,Math.max(.5,-curve(first)-.6),color);
        }
      }else if(kind==='truss'){
        for(const d of [-1,1]){
          const A=at(a,d*r*.92,4.2),Q=at(c,d*r*.92,4.2);
          b.beam(A,Q,.22,.24,'#858e92');
          b.beam(at(a,d*r*.92,.28),Q,.16,.17,'#858e92');b.beam(A,at(c,d*r*.92,.28),.16,.17,'#858e92');
        }
        b.beam(at(a,-r*.92,4.2),at(a,r*.92,4.2),.2,.23,'#858e92');
      }else if(kind==='suspension'||kind==='cable-stayed'){
        const tall=Math.max(6,span*.18),cable=s=>kind==='suspension'?3+tall*(2*s/span-1)**2:2+tall*Math.abs(2*s/span-1);
        for(const d of [-1,1]){
          const A=at(a,d*(r+.18),cable(first)),Q=at(c,d*(r+.18),cable(wrap?span:last));
          b.beam(A,Q,.15,.15,'#858e92');b.beam(at(a,d*(r+.18),.2),A,.07,.07,'#858e92');
          if(wrap||station<.5)column(pierAt(d*(r+.4),tall+3),.65,.85,'#858e92');
        }
      }
      if(row.paint==='full'){
        const lanes=Math.max(2,Math.min(8,row.attrs?.lanes??2));
        if(station%8<4)for(let i=1;i<lanes;i++){
          const offset=-r+2*r*i/lanes;b.beam(at(a,offset,.062),at(c,offset,.062),.11,.01,edge);
        }
      }
    }
  }
  if(grid.survey)suspension(b,grid.survey,owned);
  b.finish();
  const mesh=deck.finish(),pos=mesh.geometry.attributes.position,uv=[];
  for(let i=0;i<pos.count;i++)uv.push(pos.getX(i)/2,pos.getZ(i)/2);
  mesh.geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  // Only the rideable deck needs the physically based material; structural
  // railings and all other bridge batches keep their inexpensive Lambert.
  if(textures.local&&textures.pbr){
    const old=mesh.material;
    mesh.material=new T.MeshStandardMaterial({vertexColors:true,side:old.side,roughness:.9,metalness:0});
    old.dispose();
  }
  mesh.material.map=textures.asphalt;if(textures.local)mesh.material.color.setRGB(1,1,1);else mesh.material.color.setRGB(6.48,6.21,5.8);
  let updateWear;
  if(textures.local){
    const attr=new T.Float32BufferAttribute(new Float32Array(pos.count),1);
    mesh.geometry.setAttribute('asphaltWear',attr);
    grid.updateBridgeWear=updateWear=()=>{
      for(let i=0;i<deckRows.length;i++){
        const row=deckRows[i],material=roadTexture(row.surface??(row[5]?'gravel':'road'),row.attrs,row.roadClass),id=material===TRACK_MATERIAL?L.dirt:material;
        attr.array.fill(packDeckMaterial(id,roadWearLevel(row.attrs,id,row.roadClass,row.subclass),row.tunnel),i*6,i*6+6);
      }
      attr.needsUpdate=true;
    };updateWear();
    if(gpuEnabled){const old=mesh.material;mesh.material=createGpuDeck(textures,old.side);old.dispose();}
    registerGroundPbrMaterial(textures,mesh.material);
    if(!gpuEnabled)mesh.material.onBeforeCompile=shader=>{
      const {uLowPhotoBlend,uHighPhotoBlend}=vistaUniforms(textures);
      Object.assign(shader.uniforms,{uLowPhotoBlend,uHighPhotoBlend,uDeckLand:{value:textures.terrain},uDeckPhoto:surface?.photoUniform??{value:surface?.photo??null},uDeckHasPhoto:surface?.photoEnabled??{value:!!surface?.photo},uDeckOrigin:{value:new T.Vector2(east,north)},uDeckClimate:{value:alpineClimate(grid.latitude)},uDeckClock:assetFadeClock,uDeckPhotoStart:surface?.photoStart??{value:-10},...(textures.pbr?{uGroundPbr:groundPbrTextureUniform(textures),...groundPbrUniforms(textures)}:{})});
      shader.vertexShader='attribute float asphaltWear; varying vec2 vDeckXZ; varying float vDeckWear; varying float vDeckDistance,vDeckHeight;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvDeckXZ=position.xz; vDeckHeight=position.y; vDeckWear=asphaltWear; vDeckDistance=length((modelMatrix*vec4(position,1.)).xz-cameraPosition.xz)*.9144;');
      shader.fragmentShader=(textures.pbr?'#define DOLO_PBR\n':'')+asphaltTintGLSL+satelliteBlendGLSL+groundPbrGLSL+`const float deckRepeat[${repeatMetres.length}]=float[${repeatMetres.length}](${repeatMetres.map(x=>x.toFixed(2)).join(',')}); uniform highp sampler2DArray uDeckLand; uniform sampler2D uDeckPhoto; uniform bool uDeckHasPhoto; uniform vec2 uDeckOrigin; uniform float uDeckClock,uDeckPhotoStart,uDeckClimate; varying vec2 vDeckXZ; varying float vDeckWear,vDeckDistance,vDeckHeight;\n`+shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
        vec2 deckDx=dFdx(vDeckXZ),deckDy=dFdy(vDeckXZ);
        int code=int(vDeckWear+.5);bool tunnel=code>=${DECK_TUNNEL_FLAG};code=code%${DECK_TUNNEL_FLAG};
        int id=code%40-1,wear=code/40;
        float photoSide=float(textureSize(uDeckPhoto,0).x);
        vec2 photoUV=((uDeckOrigin-vDeckXZ)/487.68*(photoSide-2.)+1.)/photoSide;
        vec4 photo=vec4(0.);float strength=0.;
        if(uDeckHasPhoto&&!tunnel){
          photo=texture2D(uDeckPhoto,photoUV);
          photo=blendedTilePhoto(uDeckPhoto,photoUV,photo,photoSide,strength);
        }
        float fade=smoothstep(0.,2.,uDeckClock-uDeckPhotoStart)*strength;
        float crackHeight=0.;
        if(id==16)diffuseColor.rgb=asphaltFinish(uDeckLand,diffuseColor.rgb,vDeckXZ,deckDx,deckDy,photo,fade,wear,vDeckDistance,tunnel?0.:uDeckClimate*smoothstep(1650.,2250.,vDeckHeight),crackHeight);
        else if(id>=0&&id<${repeatMetres.length}){
          float period=deckRepeat[id];
          diffuseColor.rgb=id>=17&&id<=20?gravelAlbedo(uDeckLand,vDeckXZ,deckDx,deckDy,period,float(id)):textureGrad(uDeckLand,vec3(vDeckXZ/period,float(id)),deckDx/period,deckDy/period).rgb;
          if(id>=17&&id<=20)diffuseColor.rgb=gravelColour(diffuseColor.rgb,photo,fade,float(id));
        }`);
      if(textures.pbr)shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_maps>',`
        #include <normal_fragment_maps>
        float deckPbrWeight=uPbrLiveEnabled*groundPbrFade(vDeckDistance);
        if(deckPbrWeight>.001){
          int pbrLayer=id>=0&&id<${repeatMetres.length}?id:${L.asphalt};
          float pbrPeriod=deckRepeat[pbrLayer];
          vec4 info;
          info=pbrLayer>=17&&pbrLayer<=20?gravelPbr(vDeckXZ,deckDx,deckDy,pbrPeriod,float(pbrLayer)):pbrXZ(vDeckXZ/pbrPeriod,deckDx/pbrPeriod,deckDy/pbrPeriod,float(pbrLayer),1.);
          normal=applyGroundPbr(normal,info.xyz,deckPbrWeight);
          roughnessFactor=mix(roughnessFactor,clamp(info.w*uPbrRoughness,.15,1.),deckPbrWeight);
        }
      `);
    };
    if(!gpuEnabled)mesh.material.customProgramCacheKey=()=> 'asphalt-deck-v13-normal-only-'+Number(!!textures.pbr);
  }
  return {root,dispose(){if(grid.updateBridgeWear===updateWear)delete grid.updateBridgeWear;root.removeFromParent();for(const m of root.children){m.geometry.dispose();m.material.dispose();}}};
}
