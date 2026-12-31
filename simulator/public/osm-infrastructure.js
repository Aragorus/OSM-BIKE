import {batch} from './vigo.js?v=ground-parallax-safe1';
import {METRES_PER_WORLD_UNIT as M} from './units.js';
import {TILE_SIZE} from './adt.js?v=river3';
import {metres,owns,hiddenRail} from './osm-detail.js?v=building-gen1';
import {assetFadeClock} from './asset-fade.js?v=0.1.0-alpha.3-outland';
const dark='#444b4c',steel='#858f92',stone='#aaa497',white='#e5e5d9',wood='#806047',red='#a44537',yellow='#d6b64e';
const up=(p,h)=>[p[0],p[1],p[2]+h],lerp=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const section=(p,q,side,h)=>{const dx=q[0]-p[0],dz=q[1]-p[1],l=Math.hypot(dx,dz)||1;return [p[0]-dz/l*side,p[1]+dx/l*side,p[2]+h];};
const length=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
function strip(b,a,q,l,r,h,c){b.quad(section(a,q,l,h),section(a,q,r,h),section(q,a,-r,h),section(q,a,-l,h),c);}
function column(b,p,r,h,c,n=10){
  for(let i=0;i<n;i++){const pt=(j,y)=>[p[0]+Math.cos(j*2*Math.PI/n)*r,p[1]+Math.sin(j*2*Math.PI/n)*r,p[2]+y];b.quad(pt(i,0),pt(i+1,0),pt(i+1,h),pt(i,h),c);b.tri(up(p,h),pt(i,h),pt(i+1,h),c);}
}
function empty(root,b){const mesh=b.finish();if(!mesh.geometry.attributes.position.count){root.remove(mesh);mesh.geometry.dispose();mesh.material.dispose();return null;}return mesh;}
function ticks(start,len,step,fn){for(let d=(step-(start??0)%step)%step;d<len;d+=step)fn(d/len,d);}
function sides(v){return v==='both'||v==='yes'||v==='lane'||v==='track'||v==='shared_lane'||v==='opposite_lane'||v==='separate';}
export function roadInfrastructure(root,grid,rows,height){
  const b=batch(root,'Mapped road shoulders and sidewalks'),paint=batch(root,'Cycle lanes and highway details',true);
  const east=grid.east*M,north=grid.north*M,span=TILE_SIZE*M;
  for(const row of rows){
    if(!row.attrs||row.tunnel||row.junction||row.roadClass==='path'||row.subclass==='cycleway')continue;
    const [x,z,u,v,w,,s,h,y]=row,r=w*M/2,attrs=row.attrs;
    const a=[east-x*M,north-z*M,h],q=[east-u*M,north-v*M,y],len=length(a,q);if(len<.08||!owns(lerp(a,q,.5),east,north,span))continue;
    const shoulder=attrs.shoulderWidth??1.15,cycleWidth=attrs.cycleWidth??1.6;
    for(const side of [-1,1]){
      const suffix=side===1?'Left':'Right',walk=attrs['sidewalk'+suffix],cycle=attrs['cycle'+suffix];
      const sideWalk=sides(walk)||(side===1&&walk==='left')||(side===-1&&walk==='right');
      const hasShoulder=attrs.shoulder==='both'||attrs.shoulder==='yes'||attrs.shoulder===(side===1?'left':'right')||attrs.shoulderWidth>0;
      if(hasShoulder&&!row.bridge){const k=side*r,d=side*(r+shoulder);strip(b,a,q,Math.min(k,d),Math.max(k,d),.045,'#938c7d');}
      if(!grid.streets&&sideWalk&&walk!=='separate'&&!row.bridge){
        const o=r+(hasShoulder?shoulder:0),width=1.65;
        strip(b,a,q,side*o,side*(o+width),.16,'#a8a39b');
        b.beam(section(a,q,side*o,.04),section(q,a,-side*o,.04),.13,.14,'#b7b2a7');
      }
      if(['lane','opposite_lane','shared_lane'].includes(cycle)){
        const o=side*Math.max(.45,r-cycleWidth);
        strip(paint,a,q,o-.055,o+.055,.07,white);
        if(cycle==='lane'&&Math.floor(s/22)!==Math.floor((s+len)/22)){
          const p=lerp(a,q,.5),outer=side*(r-cycleWidth*.5),c=section(p,q,outer,.075);
          const f=section(p,q,outer-.33,.075),g=section(p,q,outer+.33,.075);
          paint.tri(f,g,lerp(c,q,Math.min(.4,1.1/len)),white);
        }
      }else if(!grid.streets&&cycle==='track'&&!row.bridge){
        const o=side*(r+(hasShoulder?shoulder:0)+(sideWalk?1.65:0)+.35);
        strip(b,a,q,o,o+side*cycleWidth,.09,'#82635b');
        strip(paint,a,q,o+side*.12,o+side*.19,.103,white);
      }
    }
    if(['roundabout','circular'].includes(attrs.junction)&&Math.floor(s/18)!==Math.floor((s+len)/18)){
      const p=lerp(a,q,.5),left=section(p,q,-.55,.07),right=section(p,q,.55,.07);paint.tri(left,right,up(lerp(p,q,.65),.075),white);
    }
    if(attrs.calming&&Math.floor(s/70)!==Math.floor((s+len)/70))strip(b,a,q,-r,r,.085,attrs.calming==='table'?'#ad9b81':'#b09a6b');
    if(attrs.cutting){for(const side of [-1,1]){const p=section(a,q,side*(r+3),-.05),v=section(q,a,-side*(r+3),-.05),g=height(p[0],p[1]);if(g>p[2]+.3)b.quad(p,v,up(v,Math.min(4,Math.max(.4,height(v[0],v[1])-v[2]))),up(p,Math.min(4,g-p[2])),stone);}}
  }
  empty(root,b);empty(root,paint);
}
export function infrastructure(root,objects,height,grid){
  const structure=batch(root,'OSM infrastructure'),ground=batch(root,'Natural and railway structures'),paint=batch(root,'Mapped signs and markings',true),water=batch(root,'Mapped waterfall surfaces');
  const at=q=>[q[0],q[1],height(q[0],q[1])];
  for(const f of objects??[]){
    const {kind,p,t}=f;if(!p.length)continue;
    if(kind.startsWith('rail_')&&hiddenRail(t,kind.slice(5)))continue;
    const a=at(p[0]),q=p.length>1?at(p[1]):null,len=q?length(a,q):0,h=metres(t.height),width=metres(t.width);
    if(q&&len>.03){
      if(kind.startsWith('rail_')&&!['abandoned','disused','razed'].includes(kind.slice(5))){
        if(f.grade){
          a[2]=f.grade[0];q[2]=f.grade[1];
          if(f.crossing){a[2]=height(...p[0]);q[2]=height(...p[1]);}
        }
        if(f.bridge){
          structure.beam(up(a,-.84),up(q,-.84),3.7,.84,stone);
          if(!f.noPier)ticks(f.station,len,28,k=>{
            const top=lerp(a,q,k),base=height(top[0],top[1])-.5;
            if(top[2]-base>1)structure.box([top[0],top[1],base],1.6,1.6,top[2]-base-.4,stone);
          });
        }
        const gauge=clamp(Number(t.gauge)/1000||1.435,.6,1.7),d=gauge/2;
        if(!f.crossing)strip(ground,a,q,-d-.65,d+.65,.08,'#8e887e');
        const lift=f.crossing ? -.07 : .11;
        for(const v of [-d,d])structure.beam(section(a,q,v,lift),section(q,a,-v,lift),.072,.09,steel);
        if(!f.crossing)ticks(f.station,len,.78,k=>{const p=lerp(a,q,k);structure.beam(section(p,q,-d-.34,.075),section(p,q,d+.34,.075),.17,.09,wood);});
      }else if(kind.startsWith('aerial_')){
        const tall=h??14,A=up(a,tall),Q=up(q,tall),count=Math.max(1,Math.ceil(len/9));let prev=A;
        for(let i=1;i<=count;i++){const k=i/count,p=up(lerp(A,Q,k),-Math.min(12,len*.035)*Math.sin(Math.PI*k));structure.beam(prev,p,.095,.095,dark);prev=p;}
        ticks(f.station,len,115,k=>{const p=lerp(a,q,k);structure.box(p,.65,.65,tall,dark);structure.beam(section(p,q,-2,tall-.4),section(p,q,2,tall-.4),.35,.35,steel);});
        ticks(f.station,len,67,k=>{const p=up(lerp(a,q,k),tall-Math.min(12,len*.035)*Math.sin(k*Math.PI)-3.4);structure.box(p,2,2.1,2.2,red);structure.box(up(p,.7),2.02,2.12,1,'#789299');structure.box(up(p,2),1.9,1.9,.26,dark);structure.box(up(p,2.2),.12,.12,1.2,steel);});
      }else if(kind==='cliff'){
        const step=Math.max(1,Math.ceil(len/3.5));for(let i=0;i<step;i++){const p=lerp(a,q,i/step),u=lerp(a,q,(i+1)/step),d=clamp(h??Math.abs(height(p[0]+2,p[1])-height(p[0]-2,p[1]))+2,1.1,14);
          const a0=section(p,q,.45,-.35),b0=section(u,q,.45,-.35);ground.quad(a0,b0,section(u,q,-.6,d*.3),section(p,q,-.75,d*.42),i%2?'#96918a':'#aba49a');
        }
      }else if(['breakwater','water_dam','water_weir','dam','weir'].includes(kind)){
        const d=clamp(width??(kind==='breakwater'?4:2.6),.5,35),rise=clamp(h??(kind==='water_weir'?1.1:kind==='breakwater'?1.8:5),.3,50);
        structure.beam(up(a,-.5),up(q,-.5),d,rise,stone);structure.beam(up(a,rise-.5),up(q,rise-.5),d+.4,.25,'#b7b3a5');
      }else if(kind==='ruins'||kind==='castle'){structure.beam(up(a,-.35),up(q,-.35),width??.8,h??2.3,stone);}
      continue;
    }
    if(kind==='peak'||kind==='volcano')continue;  // mapped elevations are terrain data, not invented props.
    if(kind==='wind_turbine'||kind==='windmill'){
      const tower=clamp(h??75,12,190),hub=up(a,tower);column(structure,a,Math.max(.7,tower*.017),tower,white,12);
      structure.box(hub,tower*.055,tower*.035,tower*.028,'#e0e0d9');
      const r=tower*.36;
      for(let j=0;j<3;j++){const v=j*2*Math.PI/3,p=[hub[0]+Math.cos(v)*r,hub[1]-.6,hub[2]+Math.sin(v)*r];structure.beam(hub,p,Math.max(.45,r*.034),.35,white);}
    }else if(kind==='lighthouse'){
      const tall=clamp(h??22,5,85);column(structure,a,2.2,tall,white);
      column(structure,up(a,tall*.34),2.23,tall*.12,red);column(structure,up(a,tall*.7),2.23,tall*.12,red);
      column(structure,up(a,tall),2.65,.45,dark);column(structure,up(a,tall+.45),1.7,2.2,'#8caaa8');structure.cone(up(a,tall+2.65),2.05,1.4,12,red);
    }else if(['water_tower','tower','mast','silo','storage_tank','generator'].includes(kind)){
      const tall=clamp(h??(kind==='mast'?24:kind==='storage_tank'?6:12),2,120),r=clamp(width??3,.4,14);
      if(kind==='mast'){structure.box(a,.24,.24,tall,steel);for(let z=4;z<tall;z+=5)structure.beam(up(a,z),[a[0]+2,a[1],a[2]+z],.15,.15,dark);}
      else{column(structure,a,r*.5,tall,kind==='storage_tank'?steel:stone);if(kind==='water_tower')column(structure,up(a,tall*.72),r*1.04,tall*.28,'#b0b3ac');}
    }else if(kind==='cave_entrance'){
      const r=clamp(width??3,1,7);structure.cone(a,r*1.25,r*1.35,8,stone);structure.box([a[0],a[1]-.15,a[2]],r*.95,.18,r*.55,'#252628');
    }else if(kind==='spring'){column(ground,up(a,-.08),.65,.13,'#478a9a');}
    else if(kind==='waterfall'){
      const drop=clamp(h??6,1,45),w=clamp(width??2,1,12),dirs=[[1,0],[-1,0],[0,1],[0,-1]];
      const [dx,dz]=dirs.sort((u,v)=>height(a[0]+u[0]*2,a[1]+u[1]*2)-height(a[0]+v[0]*2,a[1]+v[1]*2))[0];
      const top=up(a,.25),bottom=[a[0]+dx*1.1,a[1]+dz*1.1,a[2]-drop];water.quad(section(top,bottom,-w/2,0),section(top,bottom,w/2,0),section(bottom,top,-w/2,0),section(bottom,top,w/2,0),'#86bbc4');
    }else if(kind==='level_crossing'){
      structure.box(a,.16,.16,2.7,dark);structure.beam(up(a,2.35),[a[0]+.7,a[1],a[2]+3.15],.12,.16,white);structure.beam(up(a,3.15),[a[0]+.7,a[1],a[2]+2.35],.12,.16,red);
    }else if(kind==='calming'){
      const angle=f.angle??0,q=[a[0]+Math.cos(angle),a[1]+Math.sin(angle),a[2]];
      strip(ground,a,q,-2.2,2.2,.09,t.traffic_calming==='table'?'#938e85':'#bdb19a');
    }else if(kind==='traffic_sign'){
      structure.box(a,.07,.07,2.3,steel);structure.box(up(a,1.9),.61,.12,.58,white);paint.box(up(a,2.03),.44,.14,.3,red);
    }else if(kind==='shelter'||kind==='aerialway_station'){
      for(const x of [-1.4,1.4])for(const z of [-1,1])structure.box([a[0]+x,a[1]+z,a[2]],.14,.14,2.65,steel);structure.box(up(a,2.6),3.3,2.5,.19,'#7f7970');
    }else if(kind==='bicycle_parking'){
      for(let i=0;i<3;i++){const p=[a[0]+i*.65,a[1],a[2]];structure.box(p,.08,.08,.84,steel);structure.box([p[0],p[1]+.65,p[2]],.08,.08,.84,steel);structure.beam(up(p,.81),[p[0],p[1]+.65,p[2]+.81],.08,.08,steel);}
    }else if(['monument','memorial','wayside_cross','ruins','castle'].includes(kind)){
      structure.box(a,1.6,1.4,.42,stone);structure.box(up(a,.42),.66,.66,h??1.8,stone);
      if(kind==='wayside_cross'){structure.box(up(a,1.7),.12,.12,1.45,dark);structure.beam([a[0]-.55,a[1],a[2]+2.65],[a[0]+.55,a[1],a[2]+2.65],.12,.12,dark);}
    }
  }
  empty(root,structure);empty(root,ground);empty(root,paint);
  const mesh=empty(root,water);
  if(mesh){
    mesh.material.transparent=true;mesh.material.opacity=.8;mesh.material.depthWrite=false;mesh.castShadow=false;mesh.receiveShadow=false;
    mesh.material.onBeforeCompile=s=>{s.uniforms.osmFlowClock=assetFadeClock;s.vertexShader='varying vec3 osmFall;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nosmFall=position;');s.fragmentShader='varying vec3 osmFall;uniform float osmFlowClock;\n'+s.fragmentShader.replace('#include <color_fragment>','#include <color_fragment>\nfloat streak=.75+.25*sin(osmFall.x*18.+osmFall.z*14.+sin(osmFall.y*2.+osmFlowClock*7.));diffuseColor.rgb*=streak;');};mesh.material.customProgramCacheKey=()=> 'osm-waterfall-flow1';
  }
}
