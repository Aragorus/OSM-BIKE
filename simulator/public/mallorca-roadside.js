import {alpineTurf} from './alpine-terrain.js?v=ground-parallax-safe1';
import {roadsideClearance} from './roadside-clearance.js?v=facade-paving1';
import {liquidAt} from './liquids.js?v=river3';
import {Cover as C} from './earth-cover.js?v=ground-parallax-safe1';
import * as T from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {railPoint} from './live-roads.js?v=regional-landscape1';
import {batch} from './vigo.js?v=ground-parallax-safe1';
import {METRES_PER_WORLD_UNIT as M} from './units.js';
import {TILE_SIZE} from './adt.js?v=river3';
import {buildTreeGenHedges} from './proctree-hedges.js';
import {LandTexture as L} from './local-ground.js?v=ground-parallax-safe1';

const iron='#545758',zinc='#a6aaac',white='#fffcde',red='#bc2826',black='#222725',wood='#805738';
const up=(p,h)=>[p[0],p[1],p[2]+h];
const mix=(p,q,t)=>p.map((v,i)=>v+(q[i]-v)*t);
const direction=(p,angle)=>(along,side,h)=>[
 p[0]+Math.cos(angle)*along-Math.sin(angle)*side,p[1]+Math.sin(angle)*along+Math.cos(angle)*side,p[2]+h];

// Numeric limits share the existing atlas, but use twice the former
// label width and height. The glyphs only fill part of the 256x64 cell;
// even three digits fit inside the unchanged 0.40-radius white disc.
export function speedSignLabel(value){
 const text=String(value??'').trim();
 const limit=text.match(/^(\d{1,3})(?:\s*(?:mph|km\/h|kph))?$/i);
 return limit?{text:limit[1],w:1.8,h:.6}:{text,w:.9,h:.3};
}

// One small type atlas per tile. The same lettering serves every stop sign.
function lettering(root,labels){
 if(!labels.length||typeof document==='undefined')return;
 const entries=[...new Set(labels.map(q=>q.text))];
 const canvas=document.createElement('canvas');canvas.width=256;canvas.height=64*entries.length;
 const ctx=canvas.getContext('2d');
 ctx.font='bold 52px Arial';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='white';
 for(const [i,s] of entries.entries())ctx.fillText(s,128,64*i+33,236);
 const map=new T.CanvasTexture(canvas),pos=[],uv=[],colors=[];
 for(const {text,f,w,h,y,color} of labels){
  const n=entries.indexOf(text),ink=new T.Color(color);
  for(const [u,v] of [[0,0],[1,0],[1,1],[0,0],[1,1],[0,1]]){
   const p=f(-.105,(u-.5)*w,y+(.5-v)*h);
   pos.push(p[0],p[2],p[1]);uv.push(u,1-(n+v)/entries.length);colors.push(ink.r,ink.g,ink.b);
  }
 }
 const geo=new T.BufferGeometry();
 for(const [name,array,size] of [['position',pos,3],['uv',uv,2],['color',colors,3]])geo.setAttribute(name,new T.Float32BufferAttribute(array,size));
 const mesh=new T.Mesh(geo,new T.MeshBasicMaterial({map,vertexColors:true,side:T.DoubleSide,alphaTest:.33}));
 mesh.name='Road sign lettering';mesh.userData.tileAtlas=true;root.add(mesh);
}

// Short chords over the final road-sculpted ground. Subdivide again over
// banks and dips, stopping at a bounded segment length and recursion depth.
const grounded=new Set(['wall','city_wall','retaining_wall','kerb','hedge','fence','guard_rail','handrail','cable_barrier','chain','ditch']);
export function* groundSections(lines,ground){
 function* bend(a,c,depth){
  if(depth<3&&Math.hypot(a[0]-c[0],a[1]-c[1])>.55){
   const mid=ground((a[0]+c[0])/2,(a[1]+c[1])/2);
   if(Math.abs(mid[2]-(a[2]+c[2])/2)>.12){
    yield* bend(a,mid,depth+1);yield* bend(mid,c,depth+1);return;
   }
  }
  yield [a,c];
 }
 for(const [k,x,z,u,v,h,meta] of lines){
  let a=ground(x,z);
  if(!grounded.has(k)){yield [k,a,ground(u,v),h,meta];continue;}
  const count=Math.ceil(Math.hypot(u-x,v-z)/(k==='hedge'?1.25:k==='fence'?2.5:3));
  for(let i=1;i<=count;i++){
   const c=ground(x+(u-x)*i/count,z+(v-z)*i/count);
   for(const [l,r] of bend(a,c,0))yield [k,l,r,h,meta];
   a=c;
  }
 }
}
// Prefer mapped construction over inferred land use. Material and construction
// are independent: e.g. a metal railing, wooden post-and-rail or board fence.
export function barrierStyle(kind,meta={},urban=false){
 meta??={};
 const m=String(meta.material??'').toLowerCase().replace(/[- ]/g,'_');
 const type=String((kind==='fence'?meta.fenceType:meta.wall)??'').toLowerCase().replace(/[- ]/g,'_');
 const has=(v,re)=>re.test(v);
 const timber=/wood|timber|plank|board|bamboo/;
 if(kind==='fence'){
  if(has(type,/board|privacy|palisade|solid|panel|stockade/))return has(m,/iron|steel|metal|aluminium|aluminum/)?'iron':'woodWall';
  if(has(type,/chain_link|wire|mesh/))return 'wire';
  if(has(type,/split_rail|post_and_rail|wood|rail_fence|picket/)||has(m,timber))return 'woodRail';
  if(has(type,/railing|metal|iron|steel/)||has(m,/iron|steel|metal|aluminium|aluminum/))return 'iron';
  if(has(m,/wire|mesh|chain_link/))return 'wire';
  return urban?'iron':'woodRail';
 }
 if(has(type,timber)||has(m,timber))return 'woodWall';
 if(has(type,/brick/)||has(m,/brick/))return 'brick';
 if(has(type,/concrete/)||has(m,/concrete/))return 'concrete';
 if(has(type,/stone|gabion|rock/)||has(m,/stone|gabion|rock/))return 'stone';
 return kind==='wall'&&urban?'brick':'stone';
}
// Metric projection on each wall face and its cap, sharing the terrain atlas.
export function applyBoundaryTexture(material,textures,brick=false){
 const atlas=textures?.terrain;
 if(!textures?.local||!(atlas?.image?.depth>L.brick))return false;
 const layer=brick?L.brick:L.cobble;
 const period=brick?'vec2(.90,.90)':'vec2(1.35,1.35)';
 material.customProgramCacheKey=()=> 'boundary-masonry-v2-'+layer;
 material.onBeforeCompile=shader=>{
   shader.uniforms.uBoundaryAtlas={value:atlas};
   shader.vertexShader='varying vec3 boundaryP; varying vec3 boundaryN;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nboundaryP=position; boundaryN=normal;');
   shader.fragmentShader='uniform highp sampler2DArray uBoundaryAtlas; varying vec3 boundaryP; varying vec3 boundaryN;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
     #include <color_fragment>
     vec3 n=normalize(boundaryN);
     vec2 tangent=normalize(vec2(n.z,-n.x)+vec2(.00001));
     vec2 uv=abs(n.y)>.8?boundaryP.xz/${period}:vec2(dot(boundaryP.xz,tangent),boundaryP.y)/${period};
     vec3 pixels=texture(uBoundaryAtlas,vec3(uv,${layer}.0)).rgb;
     vec3 average=textureLod(uBoundaryAtlas,vec3(vec2(.5),${layer}.0),8.).rgb;
     float grain=dot(pixels,vec3(.2126,.7152,.0722))/max(.02,dot(average,vec3(.2126,.7152,.0722)));
     float fade=1.-smoothstep(55.,140.,length(vViewPosition));
     diffuseColor.rgb*=mix(1.,clamp(grain,.22,2.1),fade);
   `);
 };
 return true;
}
export function roadside(root,{props=[],lines=[]},height,segments=[],grid,textures=null){
 const b=batch(root,'Roadside furniture'),paint=batch(root,'Traffic signs and reflectors',true);
 const walls=batch(root,'Terraces and dry stone walls'),bricks=batch(root,'Brick walls'),boards=batch(root,'Wooden privacy walls'),labels=[];
 const ground=(x,z)=>[x,z,height(x,z)];
 const clearance=roadsideClearance(grid,segments);
 function rail(a,c){
  b.box(up(a,-.42),.11,.15,1.22,zinc);
  b.beam(up(a,.52),up(c,.52),.14,.28,zinc);
  b.beam(up(a,.62),up(c,.62),.19,.049,'#888f93');
  b.beam(up(a,.78),up(c,.78),.16,.045,'#c7caca');
 }
 const wallBin=new Set(),bin=(x,z)=>Math.round(x/6)*100000+Math.round(z/6);
 const posts=new Set();
 const urbanAt=(x,z)=>{
  if(!grid.cover)return false;
  const i=Math.max(0,Math.min(255,Math.floor((grid.east-x/M)/TILE_SIZE*256)));
  const j=Math.max(0,Math.min(255,Math.floor((grid.north-z/M)/TILE_SIZE*256)));
  return [C.urban,C.paving,C.asphalt].includes(grid.cover[j*256+i]);
 };
 function post(p,style,width,tall,tone){
  const id=style+':'+Math.round(p[0]*20)+':'+Math.round(p[1]*20);
  if(!posts.has(id)){posts.add(id);b.box(up(p,-.24),width,width,tall+.24,tone);}
 }
 function woodWall(a,c,h,w,tone){
  boards.beam(up(a,-.08),up(c,-.08),w,h+.08,tone);
  for(const p of [a,c])post(p,'woodWall',w+.045,h+.045,tone);
  b.beam(up(a,h),up(c,h),w+.025,.045,tone);
 }
 const hedgeSections=[];
 for(const [k,a,c,tag,meta] of groundSections(lines,ground)){
  const [x,z]=a,[u,v]=c;
  const h=Math.max(0,Math.min(12,tag||0));
  const width=meta?.width>0?Math.min(3,Math.max(.09,meta.width)):0;
  const colour=meta?.colour;
  if(k==='hedge'){
   hedgeSections.push([k,a,c,tag,meta]);
  }else if(k==='guard_rail'){for(const [l,r] of clearance.railSpans(a,c)){rail(l,r);for(const t of [0,.5,1])wallBin.add(bin(l[0]+(r[0]-l[0])*t,l[1]+(r[1]-l[1])*t));}}
  else if(k==='chain'){
   const tall=h||.9,tone=colour||iron;
   for(const p of [a,c]){
    const id=Math.round(p[0]*20)+':'+Math.round(p[1]*20);
    if(!posts.has(id)){posts.add(id);b.box(up(p,-.22),.09,.09,tall+.22,tone);}
   }
   const mid=up(mix(a,c,.5),tall-Math.min(.22,Math.hypot(x-u,z-v)*.085));
   b.beam(up(a,tall),mid,.045,.045,tone);b.beam(mid,up(c,tall),.045,.045,tone);
  }else if(k==='fence'){
   const style=barrierStyle(k,meta,urbanAt((x+u)/2,(z+v)/2));
   const tall=h||(style==='woodWall'?1.8:1.25);
   if(style==='woodWall')woodWall(a,c,tall,width||.095,colour||'#87694e');
   else{
    const timber=style==='woodRail',wire=style==='wire';
    const tone=colour||(timber?wood:wire?zinc:'#333b3d');
    const thick=width|| (timber?.13:wire?.07:.065);
    for(const p of [a,c])post(p,style,thick,tall,tone);
    const ratios=wire?[.2,.43,.66,.9]:timber?[.29,.62,.85]:[.16,.83];
    for(const ratio of ratios)b.beam(up(a,ratio*tall),up(c,ratio*tall),timber?thick*.58:wire?.022:.035,timber?.115:wire?.022:.045,tone);
    if(style==='iron'){
     const n=Math.max(1,Math.ceil(Math.hypot(u-x,v-z)/.20));
     for(let i=1;i<n;i++){
      const p=mix(a,c,i/n);
      b.box(up(p,tall*.09),.025,.025,tall*.88,tone);
      b.cone(up(p,tall*.97),.023,.065,4,tone);
     }
    }
   }
  }else if(k==='handrail'||k==='cable_barrier'){
   const tone=colour||iron,tall=h||(k==='handrail'?1:1.25);
   for(const p of [a,c])post(p,k,.115,tall,tone);
   for(const ratio of k==='handrail'?[.92]:[.33,.79]){
    const y=ratio*tall;
    b.beam(up(a,y),up(c,y),.08,k==='cable_barrier'?.035:.06,tone);
   }
  }else if(k==='line'||k==='minor_line'){
   const tall=k==='line'?17:7.6,mid=up(mix(a,c,.5),tall-Math.min(2,Math.hypot(x-u,z-v)*.027));
   b.beam(up(a,tall),mid,.062,.062,black);b.beam(mid,up(c,tall),.062,.062,black);
  }else if(k==='pier'){
   const mid=mix(a,c,.5),fresh=liquidAt(grid.liquids,mid[0]/M,mid[1]/M);
   const i=Math.max(0,Math.min(255,Math.floor((grid.east-mid[0]/M)/TILE_SIZE*256))),j=Math.max(0,Math.min(255,Math.floor((grid.north-mid[1]/M)/TILE_SIZE*256)));
   const deck=fresh?fresh.height*M+.7:!grid.cover||grid.cover[j*256+i]===C.ocean?.88:Math.max(a[2],c[2])+.5;
   b.beam([x,z,deck],[u,v,deck],2.65,.32,wood);b.box([x,z,Math.min(a[2],deck-.3)],.26,.26,Math.max(.3,deck-a[2]),wood);
  }else if(k==='ditch'){
   b.beam(a,c,.48,.06,'#83785e');
  }else{
   const high=h||(k==='city_wall'?4.5:k==='retaining_wall'?.73:k==='kerb'?.13:1.16);
   const style=k==='kerb'?'concrete':barrierStyle(k,meta,urbanAt((x+u)/2,(z+v)/2));
   const w=width||(style==='woodWall'?.105:k==='kerb'?.21:k==='city_wall'?1.25:.4),foot=k==='retaining_wall'?2.6:.74;
   if(style==='woodWall')woodWall(a,c,h||1.8,w,colour||'#87694e');
   else{
    const target=style==='brick'?bricks:style==='concrete'?b:walls;
    const stone=colour||({brick:'#a36b54',concrete:'#a09f98',stone:'#a89170'})[style];
    target.beam(up(a,-foot),up(c,-foot),w,high+foot,stone);
    target.beam(up(a,high),up(c,high),w+.06,.10,style==='brick'?'#9b8676':colour||'#c9b99b');
   }
   for(const t of [0,.5,1])wallBin.add(bin(x+(u-x)*t,z+(v-z)*t));
  }
 }
 const plan=grid.streets;
 if(plan){
  const owns=(a,c)=>{const x=(a[0]+c[0])/2,z=(a[1]+c[1])/2;
   return x<=grid.east*M&&x>(grid.east-TILE_SIZE)*M&&z<=grid.north*M&&z>(grid.north-TILE_SIZE)*M;};
  for(const [a,c,ha,hc,low] of plan.walls)if(owns(a,c)){
   const h=Math.min(ha,hc)-low+.4;
   if(h>0)walls.beam([...a,ha-h],[...c,hc-h],.35,h,'#908678');
  }
  for(const [a,c] of plan.kerbs)if(owns(a,c))
   b.beam(up(ground(...a),.04),up(ground(...c),.04),.14,.11,'#afa99c');
  for(const {p,d,r} of plan.controls){
   const f=direction(ground(grid.east*M-p[0],grid.north*M-p[1]),Math.atan2(-d[1],-d[0]));
   const q=(u,v)=>{const [x,z]=f(u,v,0);return up(ground(x,z),.045);};
   paint.quad(q(-.22,.1),q(0,.1),q(0,r-.16),q(-.22,r-.16),white);
  }
 }
 for(const prop of props){
  const placed=clearance.place(prop);if(!placed)continue;
  const [kind,x,z,ang,r,value]=placed,p=ground(x,z),f=direction(p,ang);
  const post=(h,thick=.09,color=zinc)=>b.box(up(p,-.4),thick,thick,h+.4,color);
  const rect=(w,h,y,color,offset=-.065)=>paint.quad(f(offset,-w/2,y),f(offset,w/2,y),f(offset,w/2,y+h),f(offset,-w/2,y+h),color);
  const disc=(n,radius,y,c,offset=-.07,angle=Math.PI/8)=>{
   const at=i=>f(offset,Math.sin(i*2*Math.PI/n+angle)*radius,y+Math.cos(i*2*Math.PI/n+angle)*radius);
   for(let i=0;i<n;i++)paint.tri(f(offset,0,y),at(i),at(i+1),c);
  };
  if(kind==='crossing'||kind==='mini_roundabout'){
   if(kind==='mini_roundabout'){
    for(let i=0;i<24;i++){
     const unit=j=>f(Math.sin(j*Math.PI/12)*1.25,Math.cos(j*Math.PI/12)*1.25,.04);
     paint.tri(up(p,.04),unit(i),unit(i+1),white);
    }
   }else for(let a=-r+.24;a<r-.46;a+=.86){
    const q=(u,v)=>{const [x,z]=f(u,v,0);return [x,z,height(x,z)+.041];};
    for(let u=-1.5;u<1.5;u+=1)paint.quad(q(u,a),q(u+1,a),q(u+1,a+.43),q(u,a+.43),white);
   }
  }else if(kind==='bench'){
   for(const side of [-.69,.69])b.box(f(0,side,-.22),.45,.12,.66,iron);
   for(const h of [.46,.76,.95])b.beam(f(h>.5?.24:0,-.94,h),f(h>.5?.24:0,.94,h),h>.5?.09:.49,.13,wood);
  }else if(kind==='pole'||kind==='street_lamp'){
   const lamp=kind==='street_lamp',h=lamp?6.6:7.6;
   post(h,lamp?.13:.22,lamp?iron:wood);
   if(lamp){b.beam(f(0,0,h),f(0,-1.47,h+.18),.1,.12,iron);paint.box(f(0,-1.46,h+.09),.26,.72,.11,white);}
   else b.beam(f(0,-1.2,7.35),f(0,1.2,7.35),.14,.17,iron);
  }else if(kind==='tower'){
   for(const dx of [-1,1])for(const dz of [-1,1]){
    b.beam(f(dx*1.7,dz*1.7,-1),f(dx*.25,dz*.25,18),.23,.14,iron);
    for(let j=0;j<5;j++)b.beam(f(dx*(1.7-j*.26),dz*(1.7-j*.26),j*3.4),f(-dx*(1.44-j*.26),dz*(1.44-j*.26),j*3.4+3.4),.09,.1,iron);
   }
   for(const h of [13,17])b.beam(f(0,-3,h),f(0,3,h),.33,.25,iron);
  }else if(kind==='gate'||kind==='lift_gate'){
   const half=(r||3.2)*.5+.09;
   for(const s of [-1,1])b.box(f(0,s*half,-.35),.21,.21,1.8,iron);
   if(kind==='lift_gate')b.beam(f(0,half,1),f(1,half,4.6),.14,.14,red);
   else for(const h of [.43,.95])b.beam(f(0,-half,h),f(2.4,-half,h),.12,.13,wood);
  }else if(kind==='bollard'||kind==='milestone'){
   post(.94,.22,white);b.box(up(p,.69),.235,.235,.16,black);
   if(kind==='milestone'&&value)labels.push({text:String(value),f,w:.35,h:.2,y:.5,color:black});
  }else if(kind==='waste_basket'||kind==='drinking_water'){
   post(.95,.44,kind==='waste_basket'?'#435449':'#bcaa8b');
   b.box(up(p,.95),.54,.56,.11,iron);
  }else if(kind==='traffic_signals'){
   post(2.6);b.box(up(p,2),.36,.42,1.12,black);
   for(let j=0;j<3;j++)disc(12,.13,2.21+j*.34,['#5be495','#48372a','#712727'][j],-.2);
  }else if(kind!=='turning_circle'){
   post(2.2);
   if(kind==='stop'||kind==='give_way'||kind==='maxspeed'){
    const stop=kind==='stop',n=stop?8:kind==='give_way'?3:24,angle=n===3?Math.PI:Math.PI/8;
    disc(n,.54,2.3,stop?white:red,-.062,angle);disc(n,stop?.49:.4,2.3,stop?red:white,-.08,angle);
    if(stop)labels.push({text:'STOP',f,w:1.12,h:.3,y:2.3,color:white});
    else if(kind==='maxspeed'){
      const label=speedSignLabel(value);
      if(label.text)labels.push({...label,f,y:2.3,color:black});
    }
   }else{
    const name=kind==='city_limit'?value:kind==='bus_stop'?'BUS':kind==='viewpoint'?'VIEW':kind==='speed_camera'?'RADAR':'!';
    const w=kind==='city_limit'?2.5:.85;
    rect(w,.65,1.97,white);rect(w-.065,.58,2.005,kind==='city_limit'?'#323b39':'#225d98',-.082);
    if(name)labels.push({text:String(name),f,w:w*.95,h:.31,y:2.29,color:white});
   }
  }
 }
 // Supplement mapped barriers only on steep exposed shoulders. Sample
 // the terrain beyond the road cut, ignoring the upper deck and its ramps.
 const east=grid.east*M,north=grid.north*M;
 for(const row of segments){
  const [a,d,u,v,w,,s,,,id]=row;
  if(s==null||(!grid.cover&&[25073139,453466724].includes(id)))continue;
  if(row.bridge||row.tunnel||row.junction||row.rail||row.roadClass==='path'||row.roadClass==='track'||grid.cover&&!row.shoulder)continue;
  const dx=(a-u)*M,dz=(d-v)*M,len=Math.hypot(dx,dz);
  if(len<.1)continue;
  const angle=Math.atan2(dz,dx),r=w*M*.5;
  for(let dist=0;dist<len;dist+=4){
   const t=Math.min(dist+4,len);
   const p=row.shoulder?railPoint(row.shoulder,dist/len,0):
     ground(east-a*M+dist*dx/len,north-d*M+dist*dz/len);
   if(p[0]>east||p[0]<=east-TILE_SIZE*M||p[1]>north||p[1]<=north-TILE_SIZE*M)continue;
   const f=direction(p,angle);
   for(const sign of [-1,1]){
    const q=row.shoulder?railPoint(row.shoulder,dist/len,sign):f(0,sign*(r+.63),0);
    const far=f(0,sign*19,0),key=sign===1?'left':'right';
    if(!clearance.clear(q[0],q[1],.15))continue;
    const wall=wallBin.has(bin(q[0],q[1]));
    const drop=row.shoulder?(row.shoulder[0][key]+row.shoulder[1][key])*.5:p[2]-height(far[0],far[1]);
    const alpine=alpineTurf(grid.latitude,p[2]);
    // Exposed high mountain roads need barriers even on less extreme drops.
    if(!wall&&((row.guard&(sign===1?1:2))||(r>=2&&drop>4.7-1.8*alpine))){
     const end=row.shoulder?railPoint(row.shoulder,t/len,sign):f(t-dist,sign*(r+.63),0);
     if(!row.shoulder)end[2]=height(...end);
     for(const [l,r] of clearance.railSpans(q,end))rail(l,r);
    }else if(!wall&&p[2]>85&&Math.floor((s+dist)/50)!==Math.floor((s+t)/50)){
     b.box(up(q,-.43),.14,.16,1.35,white);
     b.box(up(q,.62),.15,.17,.24,black);
     paint.box(up(q,.7),.16,.18,.085,sign===1?'#e98435':white);
    }
    // Tall yellow/black winter markers beside paved alpine roads, beyond
    // the carriageway and guardrail. Their height remains above deep snow.
    if(alpine>.35&&r>=1.8&&Math.floor((s+dist)/38)!==Math.floor((s+t)/38)){
      const snow=f(0,sign*(r+1.05),0);
      if(clearance.clear(snow[0],snow[1],.22)&&!grid.buildingBounds?.some(([l,d,r,t])=>snow[0]>l-.3&&snow[0]<r+.3&&snow[1]>d-.3&&snow[1]<t+.3)){
       snow[2]=height(snow[0],snow[1]);
       if(Number.isFinite(snow[2])&&Math.abs(snow[2]-q[2])<1.6){
        const id='snow:'+Math.round(snow[0]*2)+':'+Math.round(snow[1]*2);
        if(!posts.has(id)){
         posts.add(id);b.box(up(snow,-.18),.055,.055,2.38,'#d9aa36');
         for(const level of [.48,1.18,1.87])b.box(up(snow,level),.063,.063,.30,'#302e2a');
        }
       }
      }
    }
   }
  }
 }
 for(const item of [b,paint,walls,bricks,boards]){
  const mesh=item.finish();
  if(!mesh.geometry.attributes.position.count){root.remove(mesh);mesh.geometry.dispose();mesh.material.dispose();continue;}
  if((item===walls||item===bricks)&&applyBoundaryTexture(mesh.material,textures,item===bricks))continue;
   if(item===bricks||item===boards){
   const brick=item===bricks;
   mesh.material.customProgramCacheKey=()=>brick?'boundary-brick-v1':'boundary-board-v1';
   mesh.material.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 boundaryP; varying vec3 boundaryN;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nboundaryP=position; boundaryN=normal;');
    shader.fragmentShader='varying vec3 boundaryP; varying vec3 boundaryN;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
     #include <color_fragment>
     vec3 n=normalize(boundaryN);
     float along=dot(boundaryP.xz,normalize(vec2(n.z,-n.x)+vec2(.00001)));
     float fade=(1.-smoothstep(20.,75.,length(vViewPosition)))*(1.-smoothstep(.2,.8,abs(n.y)));
     ${brick?`
     vec2 cell=vec2(along/.23+mod(floor(boundaryP.y/.076),2.)*.5,boundaryP.y/.076);
     vec2 f=fract(cell);
     float seam=min(min(f.x,1.-f.x)*3.,min(f.y,1.-f.y));
     float mortar=1.-smoothstep(.025,.075,seam);
     float shade=.88+.16*fract(sin(dot(mod(floor(cell),473.),vec2(12.9898,78.233)))*4375.5);
     diffuseColor.rgb=mix(diffuseColor.rgb,mix(diffuseColor.rgb*shade,vec3(.39,.34,.29),mortar*.72),fade);
     `:`
     float cell=along/.145;
     float f=fract(cell);
     float shade=.91+.16*fract(sin(mod(floor(cell),473.)*12.9898)*4375.5);
     diffuseColor.rgb*=mix(1.,shade*mix(.59,1.,smoothstep(.012,.065,min(f,1.-f))),fade);
     `}
    `);
   };
  }
  if(item===walls){
    mesh.material.customProgramCacheKey=()=> 'boundary-stone-fallback';
   mesh.material.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 stoneP;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nstoneP=position;');
    shader.fragmentShader='varying vec3 stoneP;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
     #include <color_fragment>
     vec3 p=stoneP*vec3(2.,4.7,2.);
     p.xz+=floor(p.y)*.45;
     vec3 cell=floor(p);
     float n=fract(sin(dot(mod(cell,471.),vec3(12.9898,78.233,37.719)))*4375.5);
     float seam=min(fract(p.y),min(fract(p.x),fract(p.z)));
     float fade=1.-smoothstep(25.,100.,length(vViewPosition));
     diffuseColor.rgb*=mix(1.,(.76+n*.37)*mix(.53,1.,smoothstep(.0,.075,seam)),fade);
    `);
   };
  }
 }
 buildTreeGenHedges(root,hedgeSections,grid,height,urbanAt);
 lettering(root,labels);
}
