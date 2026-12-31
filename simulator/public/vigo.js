import {buildingColours} from './building-colours.js?v=shore-path1';
import {architectureVertexData,wallUV,roofUV,PANEL_UVS} from './architecture.js?v=shore-path1';
import * as T from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {METRES_PER_WORLD_UNIT as M} from './units.js';
import {worldTile} from './tile-window.js';
import {mapCarriageway,mapBank} from './dolomites-textures.js?v=ground-height2';
import {roadIndex,earthwork,width} from './vigo-road.js';

const add=([x,z,y],dx=0,dz=0,dy=0)=>[x+dx,z+dz,y+dy];
const up=(p,h)=>add(p,0,0,h);
const lerp=(p,q,t)=>[0,1,2].map(i=>p[i]+(q[i]-p[i])*t);
const unit=([x,z],[u,v])=>{const d=Math.hypot(u-x,v-z)||1;return [(u-x)/d,(v-z)/d];};
function frame(p,[a,b]){
  return (along,side,h)=>add(p,a*along-b*side,b*along+a*side,h);
}
const ink='#353738',cream='#f3e6bf',metal='#acb6b5',timber='#624234',glass='#364450';
const palette=new Map();
function rgb(c){
  if(!palette.has(c))palette.set(c,new T.Color(c).toArray());
  return palette.get(c);
}
export function batch(root,name,unlit=false,architecture=null){
  const pos=[],col=[],arch=architecture?architectureVertexData():null;
  function tri(a,b,c,color,entry,uv){
    const value=rgb(color);
    for(const p of [a,b,c]){pos.push(p[0],p[2],p[1]);col.push(...value);}
    if(arch)arch.tri(entry,[a,b,c],uv);
  }
  function quad(a,b,c,d,color,entry,uv){
    if(Array.isArray(uv)){tri(a,b,c,color,entry,[uv[0],uv[1],uv[2]]);tri(a,c,d,color,entry,[uv[0],uv[2],uv[3]]);}
    else{tri(a,b,c,color,entry,uv);tri(a,c,d,color,entry,uv);}
  }
  function beam(p,q,w,h,color){
    const [dx,dz]=unit(p,q),a=dx||dz?-dz:1,b=dx;
    const faces=[p,q].map(v=>[[-1,0],[1,0],[1,h],[-1,h]].map(([s,y])=>add(v,a*s*w/2,b*s*w/2,y)));
    const [l,r]=faces;
    for(let i=0;i<4;i++){const j=(i+1)%4;quad(l[i],r[i],r[j],l[j],color);}
    quad(...l,color);quad(...r,color);
  }
  function box(p,w,d,h,c){beam(add(p,-w/2),add(p,w/2),d,h,c);}
  function cone(p,r,h,n,c){
    for(let i=0;i<n;i++){
      const point=j=>add(p,Math.cos(j*2*Math.PI/n)*r,Math.sin(j*2*Math.PI/n)*r);
      tri(point(i),point(i+1),up(p,h),c);
    }
  }
  function finish(){
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    geo.setAttribute('color',new T.Float32BufferAttribute(col,3));
    geo.computeVertexNormals();
    const Mat=unlit?T.MeshBasicMaterial:T.MeshLambertMaterial;
    const mat=new Mat({vertexColors:true,side:T.DoubleSide});
    const mesh=new T.Mesh(geo,mat);
    mesh.name=name;mesh.receiveShadow=!unlit;mesh.castShadow=!unlit;if(arch)architecture.attach(mesh,arch);root.add(mesh);
    return mesh;
  }
  return {tri,quad,beam,box,cone,finish};
}

function buildRoad(root,{path,props},textures){
  const shoulders=batch(root,'Gravel shoulders'),banks=batch(root,'Grass embankments');
  const road=batch(root,'Graded carriageway'),b=batch(root,'Bridge decks and roadside'),lights=batch(root,'Markings and lamps',true);
  const F=path.map((p,i)=>frame(p,unit(path[Math.max(0,i-1)],path[Math.min(path.length-1,i+1)])));
  const arch=[[ -4.7,0],[-4.7,3.8],[-4,5.1],[-2.5,6.1],[0,6.5],[2.5,6.1],[4,5.1],[4.7,3.8],[4.7,0]];
  for(let i=1;i<path.length;i++){
    const f=F[i-1],g=F[i],s=path[i][3],type=path[i][4],bridge=type==='bridge',tunnel=type==='tunnel';
    function strip(x,y,u,v,c,target=b){target.quad(f(0,x,y),g(0,x,y),g(0,u,v),f(0,u,v),c);}
    strip(-width,0,width,0,tunnel?'#313138':'#595a5e',road);
    if(Math.floor(s/4)%2===0||tunnel)strip(-.066,.022,.066,.022,'#e1dbbf',lights);
    for(const sign of [-1,1]){
      const x=sign*width;
      strip(sign*3.23,.024,sign*3.36,.024,'#eee8d8',lights);
      strip(x,0,x+sign*.7,.04,bridge?'#84858a':'#a19a87',bridge?b:shoulders);
      strip(x+sign*.7,.04,x+sign*.7,bridge?-.72:-1.6,'#7b7166');
      if(bridge){
        for(const y of [.44,.88])b.beam(f(0,x,y),g(0,x,y),.16,.14,metal);
        b.box(g(0,x,0),.15,.15,1.05,ink);
        if(Math.floor(s/12)!==Math.floor(path[i-1][3]/12))b.box(g(0,x*.73,-9),1,1,8.5,'#968d7d');
      }else if(!tunnel&&i%13===0){
        const p=g(0,sign*4,-.14);b.box(p,.14,.15,1.06,cream);b.box(up(p,.7),.16,.16,.22,ink);
        lights.box(up(p,.78),.17,.17,.08,sign>0?'#eb6834':cream);
      }
    }
    if(!bridge&&!tunnel){
      for(const sign of [-1,1])strip(sign*4.35,.04,sign*7.7,-1.45,'#8e925d',banks);
    }
    if(bridge)strip(-4.35,-.72,4.35,-.72,'#716f69');
    if(tunnel){
      const portal=path[i-1][4]!=='tunnel'||path[i+1]?.[4]!=='tunnel';
      for(let j=1;j<arch.length;j++){
        const [u,h]=arch[j-1],[v,y]=arch[j];
        strip(u,h,v,y,portal?'#998e80':j===1||j===8?'#766e61':'#474348');
        if(portal){
          for(const P of [f,g])b.quad(P(0,u,h),P(0,v,y),P(0,v*1.35,y*1.24),P(0,u*1.35,h*1.24),'#c4bcb0');
          strip(u*1.35,h*1.24,v*1.35,y*1.24,'#847967');
        }
      }
      for(const sign of [-1,1]){
        strip(sign*4.33,.045,sign*4.72,.045,'#88877c');
        if(portal){
          const P=path[i-1][4]!=='tunnel'?f:g;
          b.quad(P(0,sign*4.7,-2),P(0,sign*6.35,-2),P(0,sign*6.35,.04),P(0,sign*4.7,.04),'#988f7d');
          b.quad(P(0,sign*6.35,-2),P(0,sign*13,-2),P(0,sign*7.1,5.1),P(0,sign*6.35,5.1),'#918879');
        }
        strip(sign*4.65,.86,sign*4.65,1.05,'#e7b052',lights);
        strip(sign*4.69,3.8,sign*8,-2,'#696950');
        if(!portal){
          strip(0,8.5,sign*6.5,7.3,'#798753',banks);
          strip(sign*6.5,7.3,sign*14,-2.4,'#7c8955',banks);
        }
        if(i%5===0)lights.beam(f(0,sign*2,6),g(0,sign*2,6),.26,.08,'#fff6ca');
      }
    }
  }
  for(const [kind,i,side] of props){
    const f=F[i];
    if(kind==='crossing'){
      for(let a=-3.1;a<3.1;a+=.82)lights.quad(f(-1.3,a,.038),f(1.3,a,.038),f(1.3,a+.43,.038),f(-1.3,a+.43,.038),'#dedbcb');
      continue;
    }
    const p=f(0,4.04*side,-.25);
    b.box(p,.09,.09,2.7,metal);
    const color=kind==='bus_stop'?'#2169ac':kind==='traffic_signals'?ink:'#ba3830';
    const badge=(r,n,c,y,offset)=>{for(let j=0;j<n;j++){
      const point=k=>f(offset,side*4.04+Math.sin(k*2*Math.PI/n+Math.PI/8)*r,y+Math.cos(k*2*Math.PI/n+Math.PI/8)*r);
      lights.tri(point(j),point(j+1),f(offset,side*4.04,y),c);
    }};
    if(kind==='traffic_signals'){
      b.box(up(p,2),.36,.36,1.04,ink);
      for(let j=0;j<3;j++)badge(.11,10,['#64e590','#493f2a','#562d25'][j],1.95+j*.31,-.2);
    }else{
      const n=kind==='bus_stop'?4:kind==='give_way'?3:8;
      badge(.48,n,cream,2.18,-.07);badge(.42,n,color,2.18,-.08);
      if(kind==='give_way'||kind==='bus_stop')badge(.29,n,cream,2.18,-.09);
    }
  }
  // Inferred lights along the built-up section. Keep bridge edges and the tunnel clear.
  for(let i=12;i<path.length;i+=22){
    if(path[i][4]!=='road')continue;
    const f=F[i],p=f(0,4.18,-.42);
    b.box(p,.13,.13,6.2,'#4b504c');b.beam(f(0,4.18,5.7),f(0,2.98,6),.11,.12,ink);
    lights.box(f(0,2.98,5.9),.48,.46,.12,'#ffecb9');
  }
  mapCarriageway(road.finish(),path,width,textures);
  mapBank(shoulders.finish(),textures,3);
  mapBank(banks.finish(),textures,0);
  b.finish();
  const paint=lights.finish().material;
  paint.polygonOffset=true;paint.polygonOffsetFactor=-1;paint.polygonOffsetUnits=-3;
}
export function buildings(root,{houses,lift,lines=[],island=false,grid={},architecture=null}){
  const started=performance.now(),b=batch(root,'Vigo village and landmarks',false,architecture),dark='#513e35';
  for(const house of houses){
    const {p,id,h,kind,flat}=house;
    if(p.length<3)continue;
    const church=kind==='church',hotel=kind==='hotel';
    const high=Math.max(...p.map(v=>v[2])),low=Math.min(...p.map(v=>v[2]));
    const level=high+(h||(church?10:hotel?11:kind==='hut'?3:5+id%4));
    const colours=buildingColours(house,grid,island),{wall,roof}=colours;
    const choices=architecture?.select(house,colours,flat)??{};
    const contour=p.map(([x,z])=>new T.Vector2(x,z));
    const sign=T.ShapeUtils.isClockWise(contour)?1:-1;
    const triangles=T.ShapeUtils.triangulateShape(contour,[]);
    if(!triangles.length)continue;
    // The longest facade sets the roof direction only. Keep every mapped wall.
    let length=0,axis;
    for(let i=0;i<p.length;i++){
      const a=p[i],q=p[(i+1)%p.length],d=Math.hypot(q[0]-a[0],q[1]-a[1]);
      if(d>length){length=d;axis=unit(a,q);}
    }
    const cross=([x,z])=>axis[0]*z-axis[1]*x,along=([x,z])=>axis[0]*x+axis[1]*z;
    const offsets=p.map(cross),min=Math.min(...offsets),max=Math.max(...offsets);
    const mid=(min+max)/2,half=Math.max(.01,(max-min)/2);
    const rise=flat?0:['industrial','commercial','garage','garages'].includes(kind)?0:island?Math.min(2.4,half*.29):Math.min(4.6,half*.52);
    const top=([x,z])=>[x,z,level+rise*(1-Math.abs(cross([x,z])-mid)/half)];
    const roofField={cross,along,mid,midA:along(p[0])};
    function split(a,q){
      const u=cross(a)-mid,v=cross(q)-mid;
      return u*v<0?lerp(a,q,u/(u-v)):null;
    }
    // Clip each ear of a concave roof at the ridge. This avoids spanning
    // courtyards or leaving holes where a ridge crosses several wings.
    let largest=0,spire;
    for(const indices of triangles){
      const tri=indices.map(i=>p[i]);
      const [a,c,d]=tri,area=Math.abs((c[0]-a[0])*(d[1]-a[1])-(c[1]-a[1])*(d[0]-a[0]));
      if(church&&area>largest){largest=area;spire=lerp(lerp(a,c,.5),d,1/3);}
      for(const side of [-1,1]){
        const face=[];
        for(let i=0;i<3;i++){
          const a=tri[i],q=tri[(i+1)%3],cut=split(a,q);
          if(side*(cross(a)-mid)>=0)face.push(top(a));
          if(cut)face.push(top(cut));
        }
        for(let i=2;i<face.length;i++){const pts=[face[0],face[i-1],face[i]];b.tri(...pts,roof,choices.roof,roofUV(roofField,pts,choices.roof));}
      }
    }
    for(let i=0;i<p.length;i++){
      const a=p[i],q=p[(i+1)%p.length],cut=split(a,q);
      const atBase=([x,z])=>[x,z,low-1.6];
      const storey=(level-high)/Math.max(1,Math.round((level-high)/3));
      const uv=wallUV(a,q,high,choices.wall,storey);
      b.quad(atBase(a),atBase(q),top(q),top(a),wall,choices.wall,uv);
      if(cut)b.tri(top(a),top(q),top(cut),wall,choices.wall,uv);
      const len=Math.hypot(q[0]-a[0],q[1]-a[1]);
      const n=Math.floor(len/3.6);
      if(!n)continue;
      const frameAt=frame([a[0],a[1],level],unit(a,q));
      for(let y=-storey*.733;y>high-level;y-=storey){
        for(let j=0;j<n;j++){
          const face=(u,v,o=.045)=>frameAt(len*(j+.5)/n+u,sign*o,y+v);
          b.quad(face(-.78,0),face(.78,0),face(.78,1.37),face(-.78,1.37),id%2?'#475e52':timber);
          b.quad(face(-.52,.1,.085),face(.52,.1,.085),face(.52,1.25,.085),face(-.52,1.25,.085),glass,choices.window,PANEL_UVS);
        }
        if(hotel&&len>8)b.beam(frameAt(.4,sign*.42,y-.62),frameAt(len-.4,sign*.42,y-.62),.8,.65,timber);
      }
    }
    if(church&&spire){
      const base=[spire[0],spire[1],level],t=id===61677848?20:12;
      b.box(base,4,4,t,cream);
      const tip=up(base,t);
      b.box(tip,4.7,4.7,.6,dark);b.cone(up(tip,.6),3.7,14,8,'#385451');
      b.box(up(tip,14),.2,.2,2.1,metal);b.box(up(tip,15.3),1.5,.2,.2,metal);
    }
  }
  for(const [type,points] of lines){
    for(let i=1;i<points.length;i++){
      const a=points[i-1],c=points[i];
      if(type==='stream')continue;
      b.box(up(a,-.42),.13,.13,1.42,timber);
      b.beam(up(a,.6),up(c,.6),.14,.24,type==='guard_rail'?metal:timber);
    }
  }
  if(lift){
    const [a,q]=lift;
    b.box(up(a,-2),15,17,12,'#8e8174');b.box(up(a,10),17,19,1,ink);
    for(const s of [-1,1]){
      const p=add(a,s*3,0,13),end=add(q,s*3,0,18);
      let prev=p;
      for(let i=1;i<=40;i++){
        const point=up(lerp(p,end,i/40),-13*Math.sin(i*Math.PI/40));
        b.beam(prev,point,.13,.13,ink);
        if(i===(s===1?4:12)){
          b.box(up(point,-3),.25,.25,3,metal);
          b.box(up(point,-6),4,4,3,'#b53524');b.box(up(point,-5),4.15,4.15,1.6,glass);
        }
        prev=point;
      }
    }
  }
  b.finish();architecture?.record(performance.now()-started);
}

function paint(data,ctx,east,north,weights=false){
  const colors=weights?{forest:'#f00',wood:'#f00',scree:'#0f0',water:'#00f'}:{forest:'#455f40',wood:'#375b42',grass:'#91a762',meadow:'#98a962',residential:'#918966',scree:'#a39d92',water:'#50949a',farmland:'#a8a26b'};
  ctx.save();
  ctx.scale(1/M,1/M);
  function trace(points){
    for(const [i,[x,z]] of points.entries())ctx[i?'lineTo':'moveTo'](east*M-x,north*M-z);
  }
  for(const [kind,...rings] of data.cover){
    if(!colors[kind])continue;
    ctx.beginPath();for(const p of rings){trace(p);ctx.closePath();}
    ctx.fillStyle=colors[kind];ctx.globalAlpha=kind==='residential'?.35:.85;ctx.fill('evenodd');
  }
  ctx.globalAlpha=1;
  for(const [kind,p] of data.lines)if(kind==='stream'){
    ctx.beginPath();trace(p);ctx.lineWidth=3.1;ctx.strokeStyle=weights?'#00f':'#508d9a';ctx.stroke();
  }
  ctx.restore();
}

export async function vigoMap(base,stop='start'){
  const r=await fetch(new URL('./data/dolomites/vigo.json',import.meta.url),{cache:'no-cache'});
  if(!r.ok)throw Error('Missing Vigo preview. Run npm run prepare:vigo.');
  const data=await r.json(),{path,box}=data;
  if(data.revision!==base.index.values().next().value.revision)throw Error('Terrain changed. Rebuild Vigo.');
  const nearest=roadIndex(path);
  const points=path.map(([x,z,h,s],i)=>{
    const a=path[Math.max(0,i-1)],c=path[Math.min(path.length-1,i+1)];
    return [s,x/M,h/M,z/M,Math.atan2(a[0]-c[0],a[1]-c[1])];
  });
  const start=({lift:180,bridge:382,tunnel:455,village:880,church:1460})[stop]||0;
  const spawn=points.find(p=>p[0]>=start)||points[0];
  const route={...base.route,location:'vigo',title:'Vigo di Fassa',points,metres:points.at(-1)[0]};
  const root=new T.Group();
  root.name='Vigo di Fassa';root.scale.setScalar(1/M);root.position.set(-spawn[1],0,-spawn[3]);
  buildRoad(root,data,base.textures);buildings(root,{...data,houses:[]});
  // Keep the continuous engineered road, cable and fences. Assign each
  // building and tree to a single streaming tile, including border houses.
  const lots=new Map();
  function lot(x,z){
    const t=worldTile(x/M,z/M),id=t.x+'/'+t.y;
    if(!lots.has(id))lots.set(id,{trees:[]});
    return lots.get(id);
  }
  for(const tree of data.trees)lot(...tree).trees.push(tree);
  const inside=([x,z])=>x>box[0]&&x<box[2]&&z>box[1]&&z<box[3];
  function scenery(id,houses,trees){
    const local=lots.get(id);
    return {
      houses,
      trees:trees.filter(p=>!inside(p)||p[5]).concat(local?.trees??[])
    };
  }
  // Open the cable car viewpoint near the lower cabin, facing down the valley.
  function vista(camera){
    if(!data.lift)return;
    const [a,b]=data.lift;
    const [x,z,y]=lerp(a,b,.1);
    const target=new T.Vector3((x+3)/M-spawn[1],(y+5)/M,z/M-spawn[3]);
    camera.position.copy(target).add(new T.Vector3(24,12,23));
    camera.up.set(0,1,0);camera.lookAt(target.add(new T.Vector3(0,6,0)));
  }
  function at(x,z){const hit=nearest(x*M,z*M);return hit&&hit.distance<=width+.6?hit:null;}
  function sculpt(grid){
    const x=grid.east*M,z=grid.north*M;
    if(x<box[0]||x-487.68>box[2]||z<box[1]||z-487.68>box[3])return false;
    grid.values.forEach((v,i)=>grid.values[i]=earthwork(nearest(x-(i%65)*7.62,z-Math.floor(i/65)*7.62),v*M)/M);
    return true;
  }
  function dispose(){
    root.removeFromParent();
    for(const mesh of root.children){mesh.dispose?.();mesh.geometry.dispose();mesh.material.dispose();}
  }
  return {...base,route,spawn,distance:route.metres,preview:{vista:stop==='lift'?vista:null,scenery,root,at,sculpt,paint:(...args)=>paint(data,...args),dispose}};
}
