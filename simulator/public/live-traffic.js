import * as T from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {METRES_PER_WORLD_UNIT as M} from './units.js';
import {TILE_SIZE} from './adt.js?v=river3';
import {Cover} from './earth-cover.js?v=ground-parallax-safe1';
import {liquidAt} from './liquids.js?v=river3';

const clamp=T.MathUtils.clamp,rad=Math.PI/180,knot=1852/3600;
const valid=(lat,lon)=>Number.isFinite(lat)&&Number.isFinite(lon)&&Math.abs(lat)<85&&Math.abs(lon)<=180;
const angle=a=>Number.isFinite(a)&&a>=0&&a<360;

export function flights(json,frame,now){
  const out=[],stamp=json?.now>1e12?json.now/1000:json?.now||now;
  for(const a of json?.ac??[]){
    const altitude=a.alt_geom??a.alt_baro;
    if(!a.hex||!valid(a.lat,a.lon)||a.alt_baro==='ground'||!Number.isFinite(altitude)||altitude<70||
       !angle(a.track)||!Number.isFinite(a.gs)||a.gs<25||a.gs>800)continue;
    const time=stamp-(a.seen_pos??a.seen??0);
    if(!Number.isFinite(time)||time<now-60||time>now+15)continue;
    const [x,z]=frame.project([a.lat,a.lon]);
    const length=({A1:10,A2:18,A3:36,A4:46,A5:65})[a.category]??33;
    if(a.category&&/^[BC]|^A[67]/.test(a.category))continue;
    out.push({id:a.hex,kind:'plane',time,x,z,y:altitude*.3048,course:a.track,heading:a.track,
      speed:a.gs*knot,climb:clamp(a.geom_rate??a.baro_rate??0,-5000,5000)*.00508,length,width:length*.96});
  }
  return out;
}

export function vessels(json,frame,now){
  const out=[];
  for(const f of json?.features??[]){
    const p=f.properties??{},[lon,lat]=f.geometry?.coordinates??[];
    if(f.geometry?.type!=='Point'||!p.mmsi||p.cluster||!valid(lat,lon))continue;
    const time=Date.parse(p.lastHeardAt)/1000;
    if(!Number.isFinite(time)||time<now-600||time>now+15)continue;
    const [x,z]=frame.project([lat,lon]);
    const kind=p.vesselType>=70&&p.vesselType<90?'cargo':'boat';
    const length=clamp(Number(p.length)||(kind==='cargo'?120:19),5,400);
    const course=angle(p.course)?p.course:angle(p.heading)?p.heading:0;
    const speed=p.speed>0&&p.speed<80&&angle(p.course)?p.speed*knot:0;
    if(speed>1&&now-time>155)continue;
    out.push({id:p.mmsi,kind,x,z,y:0,time,course,heading:angle(p.heading)?p.heading:course,speed,climb:0,
      length,width:clamp(Number(p.width)||length*.18,2,length*.45)});
  }
  return out;
}

// Local +Z points forward. Use a single static mesh and one instance buffer
// per class. Dimensions come from AIS, or from the ADS-B aircraft category.
export function trafficGeometry(kind){
  const pos=[],rgb=[];
  function tri(a,b,c,hex){
    pos.push(...a,...b,...c);
    const col=new T.Color(hex);
    for(let i=0;i<3;i++)rgb.push(col.r,col.g,col.b);
  }
  function quad(a,b,c,d,hex){tri(a,b,c,hex);tri(a,c,d,hex);}
  function box(x,y,z,w,h,d,hex){
    const p=(a,b,c)=>[x+a*w/2,y+b*h,z+c*d/2];
    for(const s of [-1,1]){
      quad(p(s,0,-1),p(s,1,-1),p(s,1,1),p(s,0,1),hex);
      quad(p(-1,0,s),p(1,0,s),p(1,1,s),p(-1,1,s),hex);
    }
    quad(p(-1,1,-1),p(1,1,-1),p(1,1,1),p(-1,1,1),hex);
  }
  const white=0xe6e5dc,navy=0x203950,steel=0x97a4ad,red=0xb84830;
  if(kind==='plane'){
    const rings=[[-.5,.008],[-.31,.048],[.37,.05],[.46,.036],[.5,.005]];
    const p=(i,j)=>[Math.cos(j*Math.PI/4)*rings[i][1],Math.sin(j*Math.PI/4)*rings[i][1],rings[i][0]];
    for(let i=0;i<4;i++)for(let j=0;j<8;j++)quad(p(i,j),p(i,j+1),p(i+1,j+1),p(i+1,j),j>4?steel:white);
    for(const s of [-1,1]){
      quad([0,0,.14],[s*.5,.035,-.106],[s*.5,.04,-.15],[0,0,-.12],white);
      quad([0,.02,-.31],[s*.18,.04,-.44],[s*.18,.04,-.49],[0,.02,-.45],steel);
      box(.19*s,-.067,.03,.055,.057,.121,steel);
    }
    quad([0,0,-.27],[0,.18,-.44],[0,.18,-.5],[0,0,-.47],red);
  }else{
    const cargo=kind==='cargo';
    for(const s of [-1,1]){
      quad([s*.4,-.04,-.5],[s*.5,.08,-.5],[s*.5,.08,.33],[s*.4,-.04,.33],navy);
      quad([s*.4,-.04,.33],[s*.5,.08,.33],[0,.10,.5],[0,-.04,.47],navy);
    }
    quad([-.5,.08,-.5],[.5,.08,-.5],[.5,.08,.33],[-.5,.08,.33],steel);
    quad([-.4,-.04,-.5],[.4,-.04,-.5],[.5,.08,-.5],[-.5,.08,-.5],navy);
    tri([-.5,.08,.33],[.5,.08,.33],[0,.10,.5],steel);
    const z=cargo?-.34:.03;
    box(0,.08,z,.78,.11,.21,white);box(0,.19,z,.70,.033,.18,navy);
    box(0,.223,z,.78,.012,.22,white);box(0,.23,z,.028,.091,.012,steel);
    if(cargo)for(let i=0;i<5;i++)box(0,.08,-.16+i*.106,.87,.084,.093,i%2?red:steel);
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  g.setAttribute('color',new T.Float32BufferAttribute(rgb,3));g.computeVertexNormals();
  return g;
}

function waterLevel(x,z,tiles,sea){
  const tile=tiles.get(Math.floor(32-x/(M*TILE_SIZE))+'/'+Math.floor(32-z/(M*TILE_SIZE)))?.data;
  if(!tile?.grid?.cover)return sea.offshore?.(x,z,x,z)?0:null;
  const g=tile.grid,i=Math.floor((g.east-x/M)*256/TILE_SIZE),j=Math.floor((g.north-z/M)*256/TILE_SIZE);
  if(g.cover[j*256+i]===Cover.ocean)return 0;
  const surface=liquidAt(tile.liquids??[],x/M,z/M);
  return surface?surface.height*M:null;
}

export function liveTraffic(root,frame,tiles,sea,status){
  const meshes=new Map(),obj=new T.Object3D(),material=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
  const feeds=[{name:'Planes',interval:45},{name:'Ships',interval:75}];
  let controller=new AbortController(),closed=false,last=0;
  const report=()=>status(feeds.map(f=>f.name+' '+(f.state??'…')).join(' · '));
  async function poll(feed,x,z,now){
    feed.next=now+feed.interval;
    const session=controller.signal;
    const signal=AbortSignal.any([session,AbortSignal.timeout(8500)]);
    const read=async url=>{
      const response=await fetch(url,{signal,credentials:'omit',referrerPolicy:'no-referrer'});
      if(!response.ok){
        if(response.status===429)feed.next=now+Math.max(300,Number(response.headers.get('Retry-After'))||1800);
        throw Error('Traffic unavailable');
      }
      return response.json();
    };
    try{
      let records;
      if(feed===feeds[0]){
        const [lat,lon]=frame.inverse(x,z).map(v=>v.toFixed(1));
        let data;
        if(!feed.useRelay){
          try{data=await read('https://api.adsb.lol/v2/point/'+lat+'/'+lon+'/15');}
          catch(error){
            if(signal.aborted||!(error instanceof TypeError))throw error;
            feed.useRelay=true;
          }
        }
        if(feed.useRelay)data=await read('./flight-snapshot.php?lat='+lat+'&lon='+lon);
        records=flights(data,frame,now);
      }else{
        const grid=frame.tiles(10),[a,b]=grid.at(x+6000,z+6000),[c,d]=grid.at(x-6000,z-6000),jobs=[];
        for(let i=Math.floor(a);i<=Math.floor(c)&&jobs.length<9;i++)
          for(let j=Math.floor(b);j<=Math.floor(d)&&jobs.length<9;j++){
            const url='https://openaprs.ai/api/tiles/vessels/10/'+((i+1024)%1024)+'/'+j+'.json?hours=1&limit=1000';
            jobs.push(read(url).then(data=>vessels(data,frame,now)));
          }
        const ok=(await Promise.allSettled(jobs)).filter(r=>r.status==='fulfilled');
        if(!ok.length)throw Error('No vessel coverage');
        records=ok.flatMap(r=>r.value);
      }
      signal.throwIfAborted();
      const dist=r=>(r.x-x)**2+(r.z-z)**2;
      feed.rows=[...new Map(records.map(r=>[r.id,r])).values()].sort((a,b)=>dist(a)-dist(b)).slice(0,64);
      feed.state=feed.rows.length;
    }catch{
      if(session.aborted||closed)return;
      feed.state='offline';feed.next=Math.max(feed.next,now+120);
    }
    report();
  }
  function update(x,z,enabled,now=Date.now()/1000){
    if(closed)return;
    if(!enabled){
      if(!controller.signal.aborted){
        controller.abort();
        for(const m of meshes.values())m.visible=false;
        for(const f of feeds){f.rows=[];f.state=null;f.next=0;}
        status('');
      }
      return;
    }
    if(now-last<.05)return;
    if(controller.signal.aborted)controller=new AbortController();
    last=now;
    for(const m of meshes.values())m.count=0;
    for(const f of feeds){
      if(!f.next||now>=f.next)void poll(f,x,z,now);
      for(const row of f.rows??[]){
        const plane=row.kind==='plane',dt=Math.max(0,now-row.time);
        if(dt>(plane?76:row.speed>1?160:600))continue;
        const distance=row.speed*Math.min(plane?76:90,dt),course=row.course*rad;
        const px=row.x-Math.sin(course)*distance,pz=row.z+Math.cos(course)*distance;
        if(Math.hypot(px-x,pz-z)>(plane?16500:6000))continue;
        const y=plane?row.y+dt*row.climb:waterLevel(px,pz,tiles,sea);
        if(y===null||plane&&y<18)continue;
        let mesh=meshes.get(row.kind);
        if(!mesh){
          mesh=new T.InstancedMesh(trafficGeometry(row.kind),material,64);
          mesh.count=0;mesh.name='Live '+row.kind;mesh.frustumCulled=false;mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
          root.add(mesh);meshes.set(row.kind,mesh);
        }
        obj.position.set(px,y,pz);obj.rotation.y=-row.heading*rad;
        obj.scale.set(row.width,plane?row.length:Math.min(110,row.length),row.length);
        obj.updateMatrix();mesh.setMatrixAt(mesh.count++,obj.matrix);
      }
    }
    const planeCount=meshes.get('plane')?.count??0;
    const shipCount=(meshes.get('cargo')?.count??0)+(meshes.get('boat')?.count??0);
    if(feeds.some((f,i)=>typeof f.state==='number'&&f.state!==(i?shipCount:planeCount))){
      for(const [i,f] of feeds.entries())if(typeof f.state==='number')f.state=i?shipCount:planeCount;
      report();
    }
    for(const mesh of meshes.values()){
      mesh.visible=mesh.count>0;
      if(mesh.visible)mesh.instanceMatrix.needsUpdate=true;
    }
  }
  return {update,dispose(){
    closed=true;controller.abort();status('');
    for(const mesh of meshes.values()){mesh.removeFromParent();mesh.geometry.dispose();mesh.dispose();}
    material.dispose();
  }};
}


