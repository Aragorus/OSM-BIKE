import * as T from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {prepareBuildingDesign,buildingContextResolver} from './building-generator.js?v=shore-path1';
import {prepareRoof} from './roof-plan.js?v=building-gen1';
import {inside} from './osm-detail.js?v=building-gen1';
import {structuredRoof} from './roof-surfaces.js';
import {batch} from './vigo.js?v=ground-parallax-safe1';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
import {cafeFurniture} from './cafe-furniture.js';
import {storefrontBatch} from './storefronts.js?v=router1';
import {buildingColours,localFacadeColours,localRoofColours} from './building-colours.js?v=shore-path1';
import {wallUV,roofUV,fitOpening,facadeBay,PANEL_UVS} from './architecture.js?v=shore-path1';
import {facadeDetailPlan,facadeDetailEntry,detailRandom,intersectsFacade,laundrySlot,ivySlot,streetLaundryLines,planterBox} from './facade-details.js?v=shore-path1';
const up=(p,h)=>[p[0],p[1],h];
const mix=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
function normal(a,b,sign){const l=Math.hypot(b[0]-a[0],b[1]-a[1])||1;return [sign*(b[1]-a[1])/l,-sign*(b[0]-a[0])/l];}
function splitPolygon(poly,f,level){
  const out=[[],[]];for(let i=0;i<poly.length;i++){const a=poly[i],b=poly[(i+1)%poly.length],u=f(a)-level,v=f(b)-level;
    if(u<=1e-8)out[0].push(a);if(u>=-1e-8)out[1].push(a);
    if(u*v<0){const p=mix(a,b,u/(u-v));out[0].push(p);out[1].push(p);}
  }return out.filter(p=>p.length>=3);
}
export function roofField(points,h,island){
  let longest=0,axis=[1,0];
  for(let i=0;i<points.length;i++){const a=points[i],b=points[(i+1)%points.length],d=Math.hypot(b[0]-a[0],b[1]-a[1]);if(d>longest){longest=d;axis=[(b[0]-a[0])/d,(b[1]-a[1])/d];}}
  // Choose the minimum-area oriented box for a tagged roof. Unlike a
  // single longest edge this stays stable when an eave is split by doors.
  if((h.roofShape||h.roofOrientation||h.design)&&points.length<=96){
    let best=Infinity;
    for(let i=0;i<points.length;i++){
      const a=points[i],b=points[(i+1)%points.length],len=Math.hypot(b[0]-a[0],b[1]-a[1]);
      if(len<.02)continue;
      const x=(b[0]-a[0])/len,z=(b[1]-a[1])/len;
      let l=Infinity,r=-Infinity,d=Infinity,u=-Infinity;
      for(const [px,pz] of points){
        const v=px*x+pz*z,w=-px*z+pz*x;
        l=Math.min(l,v);r=Math.max(r,v);d=Math.min(d,w);u=Math.max(u,w);
      }
      const area=(r-l)*(u-d);
      if(area<best-1e-5){best=area;axis=r-l>=u-d?[x,z]:[-z,x];}
    }
  }
  if(h.roofDirection!==undefined){const a=h.roofDirection*Math.PI/180;axis=[Math.cos(a),Math.sin(a)];}
  else if(h.roofOrientation==='across')axis=[-axis[1],axis[0]];
  const along=p=>p[0]*axis[0]+p[1]*axis[1],cross=p=>p[0]*-axis[1]+p[1]*axis[0];
  const a=points.map(along),b=points.map(cross),l=Math.min(...a),r=Math.max(...a),d=Math.min(...b),u=Math.max(...b);
  const mid=(d+u)/2,half=Math.max(.05,(u-d)/2),midA=(l+r)/2,halfA=Math.max(.05,(r-l)/2);
  // A single ridge spanning a city block puts the courtyard on the roof.
  // Keep the triangulated openings and use the short span for house roofs.
  const block=h.holes?.length>0||Math.min(u-d,r-l)>24||Math.max(u-d,r-l)>44||
    (u-d)*(r-l)>650||h.levels>=5||(h.h??0)>16;
  const requested=h.roofShape??h.design?.roofShape;
  // A failed inferred skeleton must never make a single fictitious ridge
  // span a courtyard or a complicated building wing.
  const requiresPlan=h.design&&!h.roofShape&&(h.holes?.length||points.length>4)&&['gabled','hipped','mansard'].includes(requested);
  const shape=(requiresPlan&&!h.roofPlan?'flat':requested)??(block||h.flat||['industrial','commercial','garage','garages','warehouse','shed'].includes(h.kind)?'flat':'gabled');
  const wallBudget=Math.max(.1,(h.h??18)-(h.base??0));
  const maxRise=Math.max(0,wallBudget-Math.min(wallBudget,Math.max(2.45,(h.levels||1)*2.35)));
  const run=h.roofPlan?.run??(shape==='skillion'?2*half:half);
  const measured=h.roofHeight??(h.roofAngle>0&&h.roofAngle<89?run*Math.tan(h.roofAngle*Math.PI/180):undefined);
  const budget=h.explicitHeight||h.estimatedHeight||h.renderOnly||h.roofHeight!=null;
  const rise=shape==='flat'?0:measured!=null?clamp(measured,0,budget?Math.max(0,wallBudget-1.5):80):
    Math.min(5.5,maxRise,wallBudget*(h.design?.pitch!=null?.42:.33),run*(h.design?.pitch??(island?.32:.53)));
  const height=p=>{
    const v=clamp(1-Math.abs(cross(p)-mid)/half,0,1),w=clamp(1-Math.abs(along(p)-midA)/halfA,0,1);
    let factor=v;
    if(shape==='flat')factor=0;
    else if(shape==='skillion')factor=clamp((u-cross(p))/(u-d||1),0,1);
    else if(shape==='hipped'||shape==='pyramidal')factor=Math.min(v,w);
    else if(shape==='half-hipped')factor=Math.min(v,.5+.5*w);
    else if(shape==='gambrel')factor=v<.5?v*1.35:.675+(v-.5)*.65;
    else if(shape==='mansard')factor=Math.min(v,w)<.35?Math.min(v,w)*2.1:.735+(Math.min(v,w)-.35)*.4077;
    else if(shape==='round'||shape==='barrel')factor=Math.sqrt(Math.max(0,1-(1-v)**2));
    else if(shape==='dome'||shape==='onion')factor=Math.sqrt(Math.max(0,1-(1-v)**2-(1-w)**2))**(shape==='onion'?1.5:1);
    else if(shape==='saltbox')factor=clamp(cross(p)<mid-half*.28?(cross(p)-d)/(half*.72):(u-cross(p))/(half*1.28),0,1);
    return rise*clamp(factor,0,1);
  };
  // Insert the same break points in the roof and the end wall. A single
  // centre cut would turn barrels, gambrels and saltboxes into plain gables.
  const breaks=shape==='gambrel'?[-.5,0,.5]:shape==='saltbox'?[-.28]:
    shape==='round'||shape==='barrel'?[-.924,-.707,-.383,0,.383,.707,.924]:
    shape==='skillion'||shape==='flat'?[]:[0];
  const cuts=breaks.map(t=>[cross,mid+t*half]);
  if(!['skillion','flat','gambrel','saltbox','round','barrel'].includes(shape))cuts.push([along,midA]);
  return {shape,rise,height,along,cross,mid,midA,half,halfA,cuts};
}
function facesForRoof(triangle,field){
  if(field.shape==='flat')return [triangle];
  let faces=[triangle];
  for(const [f,v] of field.cuts){
    faces=faces.flatMap(p=>splitPolygon(p,f,v));
  }
  return faces;
}
function edgePoints(a,b,field){
  if(field.shape==='flat')return [a,b];
  const ts=[0,1];
  for(const [f,v] of field.cuts){
    const x=f(a)-v,y=f(b)-v;if(x*y<0)ts.push(x/(x-y));
  }return ts.sort((a,b)=>a-b).map(t=>mix(a,b,t));
}
// Orient both outer and inner facades towards the air. Record the eave at
// each shared ground-level edge. Upper floors and overhangs remain separate.
function facadeRuns(p,holes,base,eave,walls){
  return [p,...holes].map((ring,index)=>{
    const sign=(T.ShapeUtils.isClockWise(ring.map(q=>new T.Vector2(...q)))?-1:1)*(index?-1:1);
    const neighbours=[];
    if(!base){
      const keys=ring.map(([x,z])=>Math.round(x*100)+','+Math.round(z*100));
      for(let i=0;i<keys.length;i++){
        const a=keys[i],b=keys[(i+1)%keys.length];
        const key=a<b?a+';'+b:b+';'+a,side=(a<b?1:-1)*sign;
        let pair=walls.get(key);
        if(!pair){pair=[-Infinity,-Infinity];walls.set(key,pair);}
        const face=side>0?1:0;
        pair[face]=Math.max(pair[face],eave);
        neighbours[i]={pair,other:1-face};
      }
    }
    return {ring,sign,neighbours};
  });
}
// The recess is part of the ordinary building batch. The facade is split at
// both jambs so the opening remains visible from oblique viewing angles.
function garageBay(b,point,door,height,eave){
  const {x,width}=door,l=x-width/2,r=x+width/2;
  const ground=d=>height(...point(d,0,0).slice(0,2));
  const y=ground(x),low=Math.min(y,ground(l),ground(r))-.45;
  const lintel=Math.min(eave-.08,y+2.55),back=-1.35;
  if(lintel-y<1.9)return;
  for(const d of [l,r]){
    b.quad(point(d,low,0),point(d,low,back),point(d,lintel,back),point(d,lintel,0),'#504e48');
    b.box(point(d,low,.02),.15,.15,lintel-low+.12,'#85827a');
  }
  b.quad(point(l,lintel,0),point(r,lintel,0),point(r,lintel,back),point(l,lintel,back),'#373732');
  b.quad(point(l,low,back),point(r,low,back),point(r,lintel,back),point(l,lintel,back),'#1e2324');
  b.quad(point(l,y+.02,0),point(r,y+.02,0),point(r,y-.24,back),point(l,y-.24,back),'#494947');
  b.beam(point(l,lintel),point(r,lintel),.18,.12,'#97958e');
  b.box(point(l+.21,low,-.16),.26,.26,y-low+1.12,'#424749');
  for(let i=0;i<9;i++){
    const at=k=>point(l+.21+k*(width-.38)/9,y+.93,-.16);
    b.beam(at(i),at(i+1),.09,.12,i%2?'#f3eddb':'#be3324');
  }
  return {...door,l,r,lintel};
}
export function detailedBuildings(...args){
  // The initial pass is synchronous. Late replacements can yield between
  // buildings, leaving the complete old batch visible until commit.
  for(const _ of buildBuildingBatch(...args)){}
}
export function* buildBuildingBatch(root,houses,height,entrances=[],island=false,grid={},architecture=null,skyUniforms){
  const started=performance.now(),b=batch(root,'OSM building footprints and architecture',false,architecture),walls=new Map(),prepared=[],panels=[],plaques=[];
  let seatingBudget=64,decor=null,decals=0;
  const detailCounts={laundry:0,ivy:0,flowers:0};
  const advanced=grid.buildingReconstruction!==false&&(Number.isFinite(grid.latitude)||grid.buildingEnvironment||houses.some(h=>h.design));
  const resolve=advanced&&houses.some(h=>!h.design)?buildingContextResolver(grid.buildingZones??[],houses,grid.buildingRoads??[]):null;
  const designs=Object.create(null);
  for(const original of houses){
    let h=original;
    if(advanced&&!h.design&&h.p?.length>=3)h=prepareRoof(prepareBuildingDesign(h,{latitude:grid.latitude,longitude:grid.longitude,island,...grid.buildingEnvironment},h.buildingContext??resolve?.(h)));
    if(!advanced&&h.design){const {design,roofPlan,...plain}=h;h=h.roofShape?prepareRoof(plain):plain;}
    yield;
    const p=h.p,holes=h.holes??[];if(p.length<3||p.length>800)continue;
    const points=[...p,...holes.flat()],terrain=points.map(q=>height(...q)),low=Math.min(...terrain),high=Math.max(...terrain);
    let field=roofField(p,h,island);const id=Math.abs(h.id??0),kind=h.kind??'house',base=Number(h.base)||0;
    const floor=base>0?low+base:high;
    const total=h.h??(kind==='church'?15:kind==='hotel'?12:kind==='shed'?3.5:6+id%3);
    const roofIncluded=h.explicitHeight||h.estimatedHeight||h.renderOnly||h.roofHeight!==undefined;
    let roofTop=Math.max(floor+1.5,(base>0?low:floor)+total-(roofIncluded?field.rise:0));
    // Keep parapets inside measured/estimated total height.
    const parapet=h.design?.parapet&&field.shape==='flat'&&!h.part&&!base&&roofTop-floor>3.1&&p.length+holes.flat().length<=28?.32:0;
    let eave=roofTop-parapet,shaped=structuredRoof(h,field,eave);
    if(!shaped&&h.design&&!h.roofShape&&h.roofPlan&&(holes.length||p.length>4)&&field.shape!=='flat'){
      field=roofField(p,{...h,roofShape:'flat'},island);roofTop=Math.max(floor+1.5,(base>0?low:floor)+total);eave=roofTop-parapet;
    }
    const contour=p.map(q=>new T.Vector2(...q)),holeVectors=holes.map(r=>r.map(q=>new T.Vector2(...q)));
    const tris=T.ShapeUtils.triangulateShape(contour,holeVectors);
    if(!tris.length)continue;
    prepared.push({h,field,kind,base,floor,eave,high,parapet,shaped,points,tris,facades:facadeRuns(p,holes,base,eave,walls)});
  }
  const colourHouses=prepared.map(row=>row.h),localColours=localFacadeColours(colourHouses,grid,island),localRoofs=localRoofColours(colourHouses,grid,island);
  for(const {h,field,kind,base,floor,eave,high,parapet,shaped,points,tris,facades} of prepared){
    yield;
    const colours=buildingColours({...h,facadeColour:localColours.get(h),facadeRoofColour:localRoofs.get(h)},grid,island),{wall,roof}=colours,design=h.design;
    let detailBudget=design?.detailBudget??0,sideBudget=Infinity;
    if(design)designs[design.family+'/'+design.archetype]=(designs[design.family+'/'+design.archetype]??0)+1;
    const decoration=(cost,draw)=>{if(detailBudget<cost||sideBudget<cost)return false;detailBudget-=cost;sideBudget-=cost;draw();return true;};
    const choices=architecture?.select(h,colours,field.shape==='flat')??{};
    const details=facadeDetailPlan(h,architecture?.manifest.detailGroups),decorated={laundry:false,ivy:false,flowers:0};
    const levels=clamp(Math.round(h.levels!=null?Math.max(1,h.levels-(h.minLevel??0)):design?.religious?1:(eave-floor)/(choices.palette==='commercial'?3.7:3)),1,45);
    const storey=(eave-floor)/levels;
    const top=shaped?q=>up(q,eave):q=>up(q,eave+field.height(q));
    if(shaped){
      for(const pts of shaped.roof)b.tri(...pts,roof,choices.roof,roofUV(field,pts,choices.roof));
      for(const pts of shaped.gables)b.tri(...pts,wall,choices.wall,wallUV(pts[0],pts[1],floor,choices.wall,storey));
    }
    for(const indices of tris){
      const tri=indices.map(i=>points[i]);if(!shaped)for(const face of facesForRoof(tri,field))for(let i=2;i<face.length;i++){const pts=[top(face[0]),top(face[i-1]),top(face[i])];b.tri(...pts,roof,choices.roof,roofUV(field,pts,choices.roof));}
      if(base>0)b.tri(...tri.map(q=>up(q,floor)),wall);
    }
    // A compact stack on a pitched house provides silhouette variation
    // without modifying the surveyed height or requiring another draw.
    if(design?.chimney&&h.p.length===4&&!h.holes?.length&&!h.roadClipped&&field.rise>1.3&&['gabled','hipped'].includes(field.shape)){
      const axis=[field.along([1,0]),field.along([0,1])],a=field.midA+field.halfA*.28,c=field.mid+field.half*.44;
      const x=a*axis[0]-c*axis[1],z=a*axis[1]+c*axis[0],w=.58,d=.48;
      const corners=[[x-w/2,z-d/2],[x+w/2,z-d/2],[x+w/2,z+d/2],[x-w/2,z+d/2]];
      if(corners.every(q=>inside(q,h.p))){
        const surface=q=>{
          if(!shaped)return eave+field.height(q);
          for(const [a,b,c] of shaped.roof){
            const dx=b[0]-a[0],dz=b[1]-a[1],ux=c[0]-a[0],uz=c[1]-a[1],det=dx*uz-dz*ux;
            if(Math.abs(det)<1e-8)continue;
            const x=q[0]-a[0],z=q[1]-a[1],u=(x*uz-z*ux)/det,v=(dx*z-dz*x)/det;
            if(u>=-1e-6&&v>=-1e-6&&u+v<=1.000001)return a[2]+u*(b[2]-a[2])+v*(c[2]-a[2]);
          }
          return eave;
        };
        const heights=corners.map(surface),bottom=Math.min(...heights)-.18,max=Math.max(...heights),top=Math.min(eave+field.rise-.02,max+.85);
        if(top-max>.28)decoration(14,()=>{
          b.box([x,z,bottom],w,d,top-bottom,design.family==='alpine'?'#777064':'#95604b');
          b.quad([x-w*.44,z-d*.44,top+.001],[x+w*.44,z-d*.44,top+.001],[x+w*.44,z+d*.44,top+.001],[x-w*.44,z+d*.44,top+.001],'#423e3a');
        });
      }
    }
    const solid=['shed','garage','garages','barn','industrial','warehouse','roof','greenhouse'].includes(kind)||['industrial','farm','utility','tower'].includes(design?.archetype),modern=/modern|international|brutalism/i.test(h.architecture??'')||h.wallMaterial==='glass'||design?.archetype==='office';
    // Mapped entrances always take precedence. An inferred door is only
    // created on one exposed street-facing wall of an otherwise unmarked building.
    const exterior=facades[0],provisional=design?.frontEdge;
    let front=-1,best=-Infinity;
    if(design&&!base&&!h.part&&!h.addressDoors?.length&&!h.shops?.length&&!h.garages?.length&&design.archetype!=='tower'){
      const mapped=entrances.some(entry=>exterior.ring.some((a,i)=>{
        const q=exterior.ring[(i+1)%exterior.ring.length],dx=q[0]-a[0],dz=q[1]-a[1],t=clamp(((entry.p[0]-a[0])*dx+(entry.p[1]-a[1])*dz)/(dx*dx+dz*dz||1),0,1);
        return Math.hypot(entry.p[0]-a[0]-dx*t,entry.p[1]-a[1]-dz*t)<.85;
      }));
      if(!mapped)for(let i=0;i<exterior.ring.length;i++){
        const a=exterior.ring[i],q=exterior.ring[(i+1)%exterior.ring.length],len=Math.hypot(q[0]-a[0],q[1]-a[1]),n=exterior.neighbours[i];
        if(len<2.8||(n?n.pair[n.other]:-Infinity)>floor+.1)continue;
        const score=(i===provisional?10000:0)+len;
        if(score>best){best=score;front=i;}
      }
    }
    const perimeter=facades.reduce((sum,{ring})=>sum+ring.reduce((n,a,i)=>n+Math.hypot(a[0]-ring[(i+1)%ring.length][0],a[1]-ring[(i+1)%ring.length][1]),0),0);
    const facadeBudget=detailBudget;
    for(const {ring,sign,neighbours} of facades){
      for(let i=0;i<ring.length;i++){
        const a=ring[i],q=ring[(i+1)%ring.length],len=Math.hypot(a[0]-q[0],a[1]-q[1]);if(len<.1)continue;
        sideBudget=Math.ceil(facadeBudget*len/Math.max(1,perimeter));
        const neighbour=neighbours[i],hidden=neighbour?neighbour.pair[neighbour.other]:-Infinity;
        if(hidden>=eave&&field.shape==='flat')continue;
        const outward=normal(a,q,sign),foot=xy=>up(xy,base>0?floor:Math.max(Math.min(hidden,eave),Math.min(height(...xy)-.45,high)));
        const edge=shaped?[a,q]:edgePoints(a,q,field),uv=wallUV(a,q,floor,choices.wall,storey);
        const point=(d,y,offset=.045)=>[a[0]+(q[0]-a[0])*d/len+outward[0]*offset,a[1]+(q[1]-a[1])*d/len+outward[1]*offset,y];
        const bays=[],openings=[],windowRects=[];
        const along=v=>Math.hypot(v[0]-a[0],v[1]-a[1]);
        if(ring===h.p&&!base&&hidden<=floor&&h.garages){
          for(const door of h.garages){
            if(door.edge!==i)continue;
            const bay=garageBay(b,point,door,height,eave);
            if(!bay)continue;
            openings.push(bay);bays.push(bay);
            for(const d of [bay.l,bay.r])edge.push(mix(a,q,d/len));
          }
          if(openings.length)edge.sort((v,w)=>along(v)-along(w));
        }
        if(ring===h.p&&!base&&hidden<=floor&&h.shops){
          for(const shop of h.shops){
            if(shop.edge!==i||panels.length>=192)continue;
            const {x,width,door}=shop;
            const ground=d=>height(...point(d,0,.15).slice(0,2));
            const l=ground(x-width/2),r=ground(x+width/2);
            if(Math.abs(l-r)>.85)continue;
            const bottom=Math.min(l,r,ground(x))-.06;
            const tall=Math.min(3.35,eave-bottom-.13,Math.max(2.94,(eave-floor)/levels));
            if(tall+bottom-Math.max(l,r)<2.45)continue;
            const doorU=door==null?undefined:.5-sign*(door-x)/width;
            bays.push({...shop,bottom,top:bottom+tall+.06});panels.push({...shop,doorU,point,sign,bottom,tall});
            if(shop.number&&door!=null&&!shop.windowOnly)plaques.push({point,sign,x:door,y:bottom+tall*.79,
              width:Math.min(.76,Math.max(.26,String(shop.number).length*.12+.15)),number:shop.number});
            if(seatingBudget>0)seatingBudget-=cafeFurniture(b,shop,point,height,grid.clearRoad,seatingBudget);
          }
        }
        const addresses=ring===h.p&&!base&&hidden<=floor?(h.addressDoors??[]).filter(s=>s.edge===i):[];
        const autoDoor=ring===h.p&&i===front&&eave-floor>=2.15;
        if(autoDoor){
          const industrialDoor=['industrial','farm'].includes(design.archetype)&&len>=6&&eave-floor>=3.3;
          const width=industrialDoor?Math.min(3.65,len*.46):design.archetype==='block'?1.45:1.10,
            y=height(...point(len*.5,0,.10).slice(0,2));
          addresses.push({x:len*.5,width:width+.22,inferred:true,industrialDoor,bottom:y,top:y+(industrialDoor?3.1:2.26)});
        }
        bays.push(...addresses);
        const occupied=(d,r)=>bays.some(s=>Math.abs(s.x-d)<s.width/2+r+.06);
        // Use the physical shop rectangle, including its fascia, at every
        // height. A short inferred floor can put the first upper window
        // inside a tall storefront, even when level one is residential.
        const windowBlocked=(d,y,w,tall)=>bays.some(s=>
          Math.abs(s.x-d)<(s.width+w)/2+.09&&y<(s.top??floor+2.35)+.04&&y+tall>(s.bottom??floor));
        const mappedEntrance=choices.facade&&(!h.addressPlanned||ring!==h.p)&&entrances.some(entry=>{
          const dx=q[0]-a[0],dz=q[1]-a[1],t=clamp(((entry.p[0]-a[0])*dx+(entry.p[1]-a[1])*dz)/(len*len),0,1);
          return Math.hypot(entry.p[0]-a[0]-dx*t,entry.p[1]-a[1]-dz*t)<.8;
        });
        const facade=!design&&!bays.length&&!solid&&!modern&&!mappedEntrance&&hidden<=floor&&field.height(a)<.001&&field.height(q)<.001&&edge.every(v=>field.height(v)<.001)?
          facadeBay(choices.facade,levels,len,eave-floor):null;
        if(facade){
          b.quad(foot(a),foot(q),up(q,floor),up(a,floor),wall,choices.wall,uv);
          b.quad(up(a,floor),up(q,floor),up(q,eave),up(a,eave),wall,facade,wallUV(a,q,floor,facade));
          continue;
        }
        for(let j=1;j<edge.length;j++){
          const v=edge[j-1],w=edge[j];
          if(hidden>=eave&&Math.max(field.height(v),field.height(w))<.001)continue;
          let bottom=foot;
          if(openings.length){
            const d=(along(v)+along(w))*.5;
            const bay=openings.find(o=>d>o.l&&d<o.r);
            if(bay)bottom=p=>up(p,bay.lintel);
          }
          const lowerV=bottom(v),lowerW=bottom(w),upperV=top(v),upperW=top(w);
          if(design?.upperWood&&eave-floor>4.5&&lowerV[2]<floor+2.7&&lowerW[2]<floor+2.7){
            const split=floor+(levels>1?storey:Math.min((eave-floor)*.54,3.2));
            if(split<Math.min(upperV[2],upperW[2])){
              b.quad(lowerV,lowerW,up(w,split),up(v,split),wall,choices.wall,uv);
              b.quad(up(v,split),up(w,split),upperW,upperV,'#80674f',choices.upperWall,wallUV(a,q,split,choices.upperWall,storey));
            }else b.quad(lowerV,lowerW,upperW,upperV,wall,choices.wall,uv);
          }else b.quad(lowerV,lowerW,upperW,upperV,wall,choices.wall,uv);
        }
        if(hidden>=eave)continue;
        const panel=(d,y,w,h,c,offset=.045,entry)=>{
          if(y<hidden||openings.some(o=>y<o.lintel+.14&&d+w/2>o.l&&d-w/2<o.r))return;
          b.quad(point(d-w/2,y,offset),point(d+w/2,y,offset),point(d+w/2,y+h,offset),point(d-w/2,y+h,offset),c,entry,PANEL_UVS);
        };
        if(!choices.wall&&['brick','stone','wood'].includes(h.wallMaterial)){
          const row=h.wallMaterial==='wood'?.38:h.wallMaterial==='brick'?.65:1.05;
          const mortar=h.wallMaterial==='wood'?'#664c38':h.wallMaterial==='stone'?'#8f8b81':'#b38b76';
          for(let y=floor+row;y<eave-.15&&y<floor+35;y+=row)panel(len/2,y,len,.025,mortar,.015);
        }
        const exposed=(x,y,w,depth)=>!h.roadClipped&&(!grid.clearRoad||[x-w*.5,x,x+w*.5].every(d=>{
          const p=point(d,y,depth);return grid.clearRoad(p[0],p[1],.13);
        }));
        const freeBand=(y,tall)=>!bays.some(o=>y<(o.top??floor+2.35)+.05&&y+tall>(o.bottom??floor));
        const strip=(y,tall,colour,depth=.03)=>{
          if(y<hidden||y+tall>eave+parapet||!freeBand(y,tall))return;
          decoration(2,()=>panel(len/2,y,len,tall,colour,depth));
        };
        if(design){
          // A plinth, belt course and eaves give different floor proportions.
          if(!base&&!solid&&hidden<=floor)strip(floor+.05,.24,design.trim,.021);
          if(levels>=2&&!modern&&!solid&&design.archetype!=='house')
            strip(floor+storey+.12,.13,design.trim,.030);
          if(!solid&&!modern&&eave-floor>3.6)strip(eave-.19,.13,design.trim,.030);
          if(!solid&&!modern&&(design.historic||design.archetype==='civic'||design.archetype==='block'&&['danish','lowlands','french','british','central'].includes(design.family))&&len>5&&eave-floor>6){
            const y=Math.max(floor+.30,hidden),h=eave-y-.22;
            if(h>1.4)for(const d of [.14,len-.14])if(!windowBlocked(d,y,.19,h))decoration(2,()=>panel(d,y,.19,h,design.trim,.035));
          }
          if(parapet>0&&len>.3){
            // Closed parapet rim, thin and entirely inside the footprint.
            {
              const x=point(0,eave,0),q=point(len,eave,0),u=point(0,eave+parapet,0),v=point(len,eave+parapet,0),
                ui=point(0,eave+parapet,-.12),vi=point(len,eave+parapet,-.12);
              b.quad(x,q,v,u,wall,choices.wall,uv);
              b.quad(u,v,vi,ui,design.trim);
              b.quad(point(0,eave,-.12),ui,vi,point(len,eave,-.12),wall);
            }
          }
          // Eaves follow gable breaks without adding to the roof height.
          const eaveDepth=design.eave;
          if(eaveDepth>0&&field.rise>.12&&ring===h.p&&hidden<=floor&&exposed(len/2,eave,len,eaveDepth)&&
             !field.height(a)&&!field.height(q)&&edge.every(v=>field.height(v)<.003)){
            decoration(4,()=>{
              b.quad(point(0,eave,0),point(len,eave,0),point(len,eave-.035,eaveDepth),point(0,eave-.035,eaveDepth),roof);
              b.quad(point(0,eave-.035,eaveDepth),point(len,eave-.035,eaveDepth),point(len,eave-.14,eaveDepth),point(0,eave-.14,eaveDepth),design.trim);
            });
          }
        }
        const count=solid?(design?.archetype==='utility'||design?.archetype==='tower'?0:Math.floor(len/(design?.bay??9))):Math.max(0,Math.floor(len/(design?.bay??(modern?2.3:3.3))));
        for(let level=0;level<levels;level++){
          if(solid&&level!==0)continue;
          for(let k=0;k<Math.min(35,count);k++){
            const d=(k+.5)*len/count,y=design&&solid?floor+Math.min(eave-floor-1.25,Math.max(1.7,(eave-floor)*.58)):floor+level*storey+(design?.religious?Math.min(1.7,storey*.22):Math.min(.8,storey*.22));
            const shuttered=choices.window?.bakedShutters;
            const [w,tall]=fitOpening(Math.min(len/count*(shuttered?.84:design?.window!=null?.66:.59),(design?.window??(modern?2:1.25))*(shuttered?1.8:1)),Math.min(storey*(design?.windowH!=null?.67:.59),design?.windowH??(modern?2.4:1.48)),choices.window);
            if(y<Math.max(floor,hidden)||y+tall+.14>eave||windowBlocked(d,y,w+.14,tall+.12))continue;
            const windowRect={d,y:y-.05,w:w+.24,h:tall+.15,level,balcony:false};windowRects.push(windowRect);
            // The atlas opening already contains its frame. One quad
            // suffices; colour-only openings retain a separate surround.
            if(!design||!choices.window)panel(d,y,w+.14,tall+.12,design?.trim??(modern?'#aab0ae':'#6c5846'));
            panel(d,y+.06,w,tall,modern?'#537482':'#36454b',.07,choices.window);
            if(!modern&&!solid&&!choices.window)panel(d,y+tall*.48,w,.045,'#b3a896',.09);
            if(design?.religious&&y+tall+w*.42<eave&&!windowBlocked(d,y,w+.14,tall+w*.44))
              decoration(4,()=>{
                const z=y+tall+.06,left=d-w*.5,right=d+w*.5;
                b.tri(point(left-.07,z,.045),point(right+.07,z,.045),point(d,z+w*.44+.07,.045),design.trim);
                b.tri(point(left,z-.02,.071),point(right,z-.02,.071),point(d,z+w*.42,.071),'#36454b');
              });
            if(!design||y<hidden)continue;
            if(design.sill&&!solid&&exposed(d,y,w+.25,.13))decoration(4,()=>{
              b.quad(point(d-w/2-.12,y+.01,.05),point(d+w/2+.12,y+.01,.05),point(d+w/2+.12,y+.01,.13),point(d-w/2-.12,y+.01,.13),design.trim);
              panel(d,y-.04,w+.24,.055,design.trim,.13);
            });
            if(!shuttered&&design.shutters&&w+.72<len/count&&!windowBlocked(d,y,w+.72,tall+.12)){
              decoration(4,()=>{windowRect.w=w+.72;panel(d-w/2-.19,y+.03,.32,tall,design.shutters,.065);panel(d+w/2+.19,y+.03,.32,tall,design.shutters,.065);});
            }
            if(design.awning&&ring===h.p&&level===0&&!base&&exposed(d,y,w+.35,.32)&&!windowBlocked(d,y,w+.35,tall+.36))
              decoration(2,()=>b.quad(point(d-w/2-.17,y+tall+.21,.03),point(d+w/2+.17,y+tall+.21,.03),point(d+w/2+.17,y+tall+.13,.32),point(d-w/2-.17,y+tall+.13,.32),design.trim));
            if(design.balcony&&ring===h.p&&level>0&&level<=3&&k%3===1&&len/count>2.25&&exposed(d,y,w+.8,.65)&&!windowBlocked(d,y-.23,w+.8,tall+.4))
              decoration(8,()=>{
                windowRect.balcony=true;windowRect.w=w+.8;windowRect.y=y-.20;windowRect.h=tall+.34;
                const l=d-w/2-.34,r=d+w/2+.34,z=y-.1;
                b.quad(point(l,z,.02),point(r,z,.02),point(r,z,.65),point(l,z,.65),design.trim);
                b.quad(point(l,z-.10,.65),point(r,z-.10,.65),point(r,z,.65),point(l,z,.65),design.trim);
                b.quad(point(l,z,.65),point(r,z,.65),point(r,z+.77,.65),point(l,z+.77,.65),'#80715f');
                b.quad(point(l,z,.02),point(l,z,.65),point(l,z+.77,.65),point(l,z+.77,.02),'#80715f');
              });
          }
        }
        // Small, anchored decorations share a single cutout mesh per scenery tile.
        // Never paint over a shop, residential window, mapped doorway or garage.
        if(details.groups&&decals<192&&hidden<=floor&&!solid&&!modern&&len>=2.6){
          const detailRects=[];
          const clear=(d,y,w,tall,depth,minY=floor)=>d-w/2>=.09&&d+w/2<=len-.09&&y>=minY-.02&&y+tall<eave-.19&&
            !windowBlocked(d,y,w,tall)&&!intersectsFacade(d,y,w,tall,windowRects,.06)&&!intersectsFacade(d,y,w,tall,detailRects,.04)&&exposed(d,y,w,depth)&&
            !entrances.some(entry=>{const t=point(d,y,0);return y<floor+2.35&&Math.hypot(entry.p[0]-t[0],entry.p[1]-t[1])<w/2+.8;});
          const add=(slot,entry,kind,depth=.12)=>{
            if(!entry||!slot||decals>=192)return false;
            const {d,y,w,h:tall}=slot;
            decor??=batch(root,'Facade details (alpha cutouts)',false,architecture);
            decor.quad(point(d-w/2,y,depth),point(d+w/2,y,depth),point(d+w/2,y+tall,depth),point(d-w/2,y+tall,depth),'#ffffff',entry,PANEL_UVS);
            detailRects.push({d,y,w,h:tall});detailCounts[kind]++;decals++;return true;
          };
          const salt=1000+i*31+(ring===h.p?0:71);
          if(details.laundry&&!decorated.laundry&&!base&&levels>1){
            const entry=facadeDetailEntry(details,'laundry',architecture.byId,salt+5),slot=entry&&laundrySlot(windowRects,entry,len,clear);
            if(add(slot,entry,'laundry',.14))decorated.laundry=true;
          }
          if(details.ivy&&!decorated.ivy){
            const entry=facadeDetailEntry(details,'ivy',architecture.byId,salt+8);
            const root=d=>height(...point(d,0,.11).slice(0,2));
            const groundedClear=(d,y,w,h,depth)=>clear(d,y,w,h,depth,root(d));
            const slot=entry&&ivySlot(len,floor,eave,entry,groundedClear,details.seed+i,root);
            // No upper-floor substitute: if no unobstructed ground-rooted
            // strip is available, this facade simply has no climbing ivy.
            if(slot&&add(slot,entry,'ivy',.11))decorated.ivy=true;
          }
          if(details.flowers&&decorated.flowers<2&&ring===h.p&&choices.window?.id!=='t0282'){
            for(const win of windowRects){
              if(decorated.flowers>=2||decals>=192)break;
              if(win.balcony||win.level>3||detailRandom(details.seed,salt+Math.round(win.d*17)+win.level*73)>.36)continue;
              const d=win.d,y=win.y+.02,w=Math.min(1.12,win.w*.70),entry=facadeDetailEntry(details,'flowers',architecture.byId,salt+91);
              if(!entry||w<.55||y<floor+.22||windowBlocked(d,y-.17,w,.48)||intersectsFacade(d,y-.17,w,.48,detailRects,.06)||!exposed(d,y,w,.34))continue;
              // Closed terracotta container with soil slightly below its rim.
              // Plant roots sit inside the box at its centre depth.
              const l=d-w/2,r=d+w/2,z=y-.13,box=planterBox(b,point,l,r,z);
              for(let j=0;j<3;j++){
                const part=w/3,hh=Math.min(.48,Math.max(.28,part*entry.runtimeSize[1]/entry.runtimeSize[0]));
                add({d:l+part*(j+.5),y:box.soilY,w:part*1.17,h:hh},entry,'flowers',box.centreDepth+(j-1)*.025);
              }
              decorated.flowers++;
            }
          }
        }
        for(const address of addresses){
          const {x}=address,y=height(...point(x,0,.11).slice(0,2)),tall=Math.min(address.industrialDoor?3.05:2.16,eave-y-.12);
          if(tall<1.6)continue;
          if(address.industrialDoor){
            panel(x,y,address.width,tall+.12,design.trim,.065);
            panel(x,y+.04,address.width-.18,tall,'#777e7c',.09);
            for(let n=1;n<5;n++)panel(x,y+n*tall/5,address.width-.21,.035,'#5e6362',.10);
            continue;
          }
          const doorWidth=address.inferred?address.width-.22:1.13;
          panel(x,y,doorWidth+.19,tall+.1,design?.trim??'#968574',.065);
          panel(x,y+.03,doorWidth,tall,'#564638',.09,choices.door);
          if(!choices.door){
            panel(x,y+tall*.62,.76,tall*.24,'#35484b',.105);
            panel(x,y+tall*.30,.82,.025,'#98836a',.109);
          }
          panel(x+.41,y+tall*.48,.055,.15,'#baa17a',.125);
          if(address.number)plaques.push({point,sign,x,y:Math.min(eave-.22,y+tall+.14),
            width:Math.min(.76,Math.max(.26,String(address.number).length*.12+.15)),number:address.number});
        }
        for(const entry of (h.addressPlanned&&ring===h.p?[]:entrances)){
          const dx=q[0]-a[0],dz=q[1]-a[1],d=clamp(((entry.p[0]-a[0])*dx+(entry.p[1]-a[1])*dz)/(len*len),.05,.95);
          if(Math.hypot(entry.p[0]-a[0]-dx*d,entry.p[1]-a[1]-dz*d)<.8&&base<.3&&!occupied(d*len,.6))panel(d*len,height(...entry.p),1.2,2.1,'#594e40',.09,choices.door);
        }
      }
    }
  }
  // Use the existing cutout atlas and batch; a thin sagging rope anchors
  // a few laundry bundles between opposing walls rather than across traffic.
  if(architecture?.manifest.detailGroups?.laundry?.length&&decals<192){
    const lines=streetLaundryLines(prepared,grid,height,Math.min(5,Math.floor((192-decals)/4)));
    for(const line of lines){
      const ids=architecture.manifest.detailGroups.laundry;
      const along=t=>[line.a[0]+(line.b[0]-line.a[0])*t,line.a[1]+(line.b[1]-line.a[1])*t,line.top-4*line.sag*t*(1-t)];
      const rope=[0,.25,.5,.75,1].map(along);
      for(let j=1;j<rope.length;j++)b.beam(rope[j-1],rope[j],.021,.021,'#6c6255');
      decor??=batch(root,'Facade details (alpha cutouts)',false,architecture);
      for(let j=0;j<3;j++){
        const entry=architecture.byId.get(ids[Math.floor(detailRandom(line.seed,503+j)*ids.length)]);
        if(!entry)continue;
        const t=.18+j*.32,w=Math.min(line.span*.27,3.0),tall=Math.min(line.drop,w*entry.runtimeSize[1]/entry.runtimeSize[0]);
        const l=along(t-w/(2*line.span)),r=along(t+w/(2*line.span)),bottom=p=>[p[0],p[1],p[2]-tall];
        decor.quad(bottom(l),bottom(r),r,l,'#ffffff',entry,PANEL_UVS);
        decals++;detailCounts.laundry++;
      }
      detailCounts.streetLaundry=(detailCounts.streetLaundry??0)+1;
    }
  }
  storefrontBatch(root,panels,b,skyUniforms,plaques);
  const mesh=b.finish();mesh.userData.buildingArchetypes=designs;mesh.userData.facadeDetails=detailCounts;
  if(decor){const detailsMesh=decor.finish();detailsMesh.castShadow=false;detailsMesh.userData.shadowCategory='terrain';detailsMesh.userData.facadeCutouts=true;}
  architecture?.record(performance.now()-started);
}
