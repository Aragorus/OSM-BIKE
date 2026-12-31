import * as THREE from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {RoadPlanner} from './road-planner.js?v=0.1.0-alpha.3-outland';
import {worldUnits} from './units.js?v=0.1.0-alpha.3-outland';
import {questBudget,questExperience} from './quest-progress.js?v=0.1.0-alpha.3-outland';
import {QuestJourney,QuestRoadPath} from './quest-journey.js?v=0.1.0-alpha.3-outland';
import {nearbyCreatureTiles} from './creature-spawns.js?v=0.1.0-alpha.3-outland';
import {MovingQuestActor} from './quest-actor.js?v=ride-balance1';

export {QUESTS} from './quest-data.js?v=0.1.0-alpha.3-outland';

export function questChain(quests,start){
  if(start.standalone)return [start];
  const chain=[start],visited=new Set([start.giver.id,start.target.id]);
  let current=start;
  while(true){
    const next=current.nextQuestId
      ?quests.find(q=>q.id===current.nextQuestId)
      :quests.find(q=>q.mapId===start.mapId&&q.giver.id===current.target.id&&!visited.has(q.target.id));
    if(!next||next.mapId!==start.mapId||next.giver.id!==current.target.id||visited.has(next.target.id))return chain;
    chain.push(next);visited.add(next.target.id);current=next;
    if(current.standalone)return chain;
  }
}

// Road edits can move an outdoor stop or disconnect a later hand-off. Resolve
// actors consistently on the starting component, without inventing road links.
export function planQuestJourney(network,quests,start){
  if(network.data.mapId!==start.mapId)throw Error('The quest road network is unavailable.');
  const first=network.nearestRoad(start.giver.point[0],start.giver.point[2],{maxDistance:150});
  const reachable=new Set([network.data.edges[first.index][0]]);
  for(const node of reachable)for(const edge of network.adjacency[node])reachable.add(edge.to);
  const actors=new Map(),entries=[];let blocked=null;
  const resolve=actor=>{
    if(actors.has(actor.id))return actors.get(actor.id);
    const locate=options=>{try{return network.nearestRoad(actor.point[0],actor.point[2],options);}catch{throw Error('No connected road currently reaches '+actor.name+'.');}};
    const closest=locate({maxDistance:150,height:actor.point[1],heightTolerance:35});
    if(closest.gap<=1&&!reachable.has(network.data.edges[closest.index][0]))throw Error('This NPC is on a separate road network.');
    const best=locate({maxDistance:150,reachable,height:actor.point[1],heightTolerance:35});
    let point=best.point;
    const edge=network.data.edges[best.index];
    for(const end of [0,1]){
      const node=edge[end];
      if(network.adjacency[node].length!==1||edge[3]<60||Math.hypot(point[0]-network.data.nodes[node][0],point[2]-network.data.nodes[node][2])>worldUnits(28))continue;
      const path=end===0?edge[2]:[...edge[2]].reverse();
      const inward=new QuestRoadPath(path.map((p,i)=>[i,...p])).sample(40).point;
      point=network.nearestRoad(inward[0],inward[2],{maxDistance:1,reachable}).point;break;
    }
    const clear=p=>[...actors.values()].every(other=>Math.abs(other.point[1]-p[1])>worldUnits(1.1)||Math.hypot(other.point[0]-p[0],other.point[2]-p[2])>=worldUnits(3));
    if(!clear(point)){
      const stop=network.nearestRoad(point[0],point[2],{maxDistance:1,reachable}),path=network.data.edges[stop.index][2];
      const a=path[stop.i-1],b=path[stop.i],length=Math.hypot(b[0]-a[0],b[2]-a[2]);
      const t=length?Math.hypot(point[0]-a[0],point[2]-a[2])/length:0;
      const choices=path.filter(p=>Math.hypot(p[0]-point[0],p[2]-point[2])<=worldUnits(20));
      for(const metres of [4,-4,8,-8,12,-12]){const u=t+worldUnits(metres)/(length||1);if(u>=0&&u<=1)choices.push(a.map((v,i)=>v+(b[i]-v)*u));}
      choices.sort((a,b)=>Math.hypot(a[0]-point[0],a[2]-point[2])-Math.hypot(b[0]-point[0],b[2]-point[2]));
      const separate=choices.find(clear);if(!separate)throw Error('No room for another NPC at this road stop.');point=separate;
    }
    if(!nearbyCreatureTiles(start.mapId,point[0],point[2]).includes(actor.tile))throw Error('No nearby native NPC at this road stop.');
    const result={...actor,point};actors.set(actor.id,result);return result;
  };
  for(const original of questChain(quests,start)){
    try{
      const quest={...original,giver:resolve(original.giver),target:resolve(original.target)};
      const route=planQuest(network,quest);
      if(!entries.length)route.approach=questApproach(network,quest,route,reachable);
      entries.push({quest,route});
    }catch(error){
      if(!entries.length)throw Error(original.title+': '+error.message);
      blocked={quest:original,reason:error.message};break;
    }
  }
  if(blocked)entries.at(-1).blockedNext=blocked.quest;
  return {entries,blocked};
}

function questApproach(network,quest,route,reachable){
  const first=route.points[0],next=route.points.find(p=>Math.hypot(p[1]-first[1],p[3]-first[3])>worldUnits(8));
  if(!next)throw Error('This quest needs a longer road approach.');
  const behind=p=>(p[0]-first[1])*(next[1]-first[1])+(p[2]-first[3])*(next[3]-first[3])<0;
  const candidates=[];
  if(quest.giver.approach)candidates.push(quest.giver.approach);
  for(const edge of network.data.edges){
    if(!reachable.has(edge[0]))continue;
    for(const point of edge[2]){const d=Math.hypot(point[0]-first[1],point[2]-first[3]);if(d>worldUnits(24)&&d<worldUnits(180)&&behind(point))candidates.push(point);}
  }
  candidates.sort((a,b)=>Math.hypot(a[0]-first[1],a[2]-first[3])-Math.hypot(b[0]-first[1],b[2]-first[3]));
  // Nearby samples on one edge produce the same approach. Avoid repeated plans.
  const attempted=new Set(),planner=new RoadPlanner(network.data);
  const from=planner.addPoint(quest.giver.point[0],quest.giver.point[2],{maxDistance:1});
  for(const point of candidates){
    const cell=Math.round(point[0]/worldUnits(8))+':'+Math.round(point[2]/worldUnits(8));
    if(attempted.has(cell))continue;attempted.add(cell);
    try{
      const to=planner.addPoint(point[0],point[2],{maxDistance:1});
      const approach=planner.navigation(planner.plan([from.id,to.id])).points;
      if([12,22].every(m=>behind(questSpawn({approach},worldUnits(m)).slice(1,4))))return approach;
    }catch{}
  }
  throw Error('No suitable road start near this quest giver.');
}

export function planQuest(network,quest,{includeApproach=false}={}){
  if(network.data.mapId!==quest.mapId)throw Error('The quest road network is unavailable.');
  const planner=new RoadPlanner(network.data);
  const add=point=>planner.addPoint(point[0],point[2],{maxDistance:1}).id;
  const stops=[quest.giver,quest.pickup,quest.target].filter(Boolean).map(({point})=>add(point));
  const plan=planner.plan(stops);
  const route={...planner.navigation(plan),title:quest.title,location:quest.location};
  if(quest.pickup)route.pickupIndex=plan.legs[0].points.length-1;
  if(includeApproach){
    const approach=planner.plan([stops[0],add(quest.giver.approach)]);
    route.approach=planner.navigation(approach).points;
  }
  return route;
}

export function questSpawn(route,distance=worldUnits(18)){
  for(let i=1;i<route.approach.length;i++){
    const [,ax,ay,az]=route.approach[i-1], [,bx,by,bz]=route.approach[i];
    const length=Math.hypot(bx-ax,bz-az);
    if(distance<=length&&length>0){
      const t=distance/length;
      return [0,ax+(bx-ax)*t,ay+(by-ay)*t,az+(bz-az)*t,Math.atan2(bx-ax,bz-az)];
    }
    distance-=length;
  }
  throw Error('No suitable road start near this quest giver.');
}

export function withinQuestReach(rider,point){
  return Math.hypot(rider[0]-point[0],rider[1]-point[1],rider[2]-point[2])<=worldUnits(1);
}

function makeMarker(name,symbol){
  const canvas=document.createElement('canvas');
  canvas.width=512;
  canvas.height=128;
  const ctx=canvas.getContext('2d');
  ctx.textAlign='center';
  ctx.textBaseline='middle';
  ctx.strokeStyle='#21160a';
  ctx.lineWidth=7;
  ctx.lineJoin='round';
  if(symbol){
    ctx.font='bold 80px Georgia';
    ctx.strokeText(symbol,256,44);
    ctx.fillStyle='#ffdb29';
    ctx.fillText(symbol,256,44);
  }
  ctx.font='bold 33px system-ui';
  ctx.strokeText(name,256,104);
  ctx.fillStyle=symbol?'#ffe9a6':'#d5ffac';
  ctx.fillText(name,256,104);
  const texture=new THREE.CanvasTexture(canvas);
  texture.colorSpace=THREE.SRGBColorSpace;
  const material=new THREE.SpriteMaterial({map:texture,depthWrite:false,toneMapped:false});
  const sprite=new THREE.Sprite(material);
  sprite.scale.set(worldUnits(4),worldUnits(1),1);
  return sprite;
}

function makePickupProp(type){
  const group=new THREE.Group();
  const add=(geometry,color,x,y,z,angle=0)=>{
    const part=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({color,roughness:.9}));
    part.position.set(x,y,z);
    part.rotation.z=angle;
    group.add(part);
  };
  const box=(w,h,d,color,x,y,z)=>add(new THREE.BoxGeometry(w,h,d),color,x,y,z);
  const cylinder=(radius,length,color,y,angle=0)=>add(new THREE.CylinderGeometry(radius,radius,length,12),color,0,y,0,angle);
  switch(type){
    case 'crate':
      box(.66,.49,.53,0x98613a,0,.245,0);
      for(const x of [-.23,.23])box(.085,.51,.56,0x583b28,x,.255,0);
      box(.16,.12,.014,0xe1cea2,0,.31,.272);
      break;
    case 'barrel':
      cylinder(.245,.56,0x825030,.28);
      for(const y of [.10,.46])cylinder(.253,.065,0x45494a,y);
      cylinder(.198,.022,0xb18552,.57);
      break;
    case 'scroll':
      cylinder(.079,.41,0xe1cd9e,.08,Math.PI/2);
      cylinder(.083,.055,0x862f29,.08,Math.PI/2);
      break;
    default:
      box(.39,.28,.23,0x8b572e,0,.14,0);
      box(.4,.13,.045,0xb87f49,0,.218,.11);
      box(.053,.063,.017,0xe1b359,0,.166,.14);
  }
  return group;
}

export class QuestRide{
  constructor(entries,scene,origin,ground,options={}){
    this.options=options;this.elapsed=0;this.lastTime=null;this.failed=false;
    Object.assign(this,{entries,scene,origin,ground});
    this.actors=new Map(entries.flatMap(({quest})=>[quest.giver,quest.target].filter(actor=>actor.id).map(actor=>[actor.id,actor])));
    this.nextIndex=0;
    this.markers=new Map();
    this.current=null;this.offered=null;
    this.item=new THREE.Group();
    this.item.scale.setScalar(worldUnits(1));
    this.props=new Map();
    this.movingActor=null;this.journey=null;this.caught=false;
    this.item.visible=false;
    scene.add(this.item);
  }

  pickupProp(type){
    if(!this.props.has(type)){
      const prop=makePickupProp(type);
      this.props.set(type,prop);
      this.item.add(prop);
    }
    for(const [id,prop] of this.props)prop.visible=id===type;
  }

  marker(actor,symbol){
    const key=actor.id??actor.name;
    const existing=this.markers.get(key);
    if(existing?.symbol===symbol)return existing.sprite;
    if(existing)this.removeMarker(existing.sprite);
    const sprite=makeMarker(actor.name,symbol);
    this.scene.add(sprite);
    this.markers.set(key,{symbol,sprite});
    return sprite;
  }

  follow(routes,route){
    this.navigation=route;
    routes.following=route;
    routes.progress=null;
    routes.render();
  }

  accept(entry,routes){
    this.movingActor?.dispose();this.movingActor=null;this.journey=null;this.caught=false;
    this.offered=null;this.current=entry;
    this.elapsed=0;this.lastTime=null;this.failed=false;
    this.budget=questBudget(entry.route,this.options.profile?.()??{});
    this.reward=questExperience(entry.quest,this.budget);
    this.pickingUp=Boolean(entry.quest.pickup);
    const {route,quest}=entry;
    if(quest.kind==='catch'||quest.kind==='escort'){
      const pace=this.budget.distance/Math.max(1,(this.budget.seconds-45)/1.3);
      this.journey=new QuestJourney(quest.kind,route,{pace});
      this.movingActor=this.options.createActor?this.options.createActor(quest):new MovingQuestActor(this.scene,quest);
      this.movingActor.ensure?.();
    }
    this.follow(routes,this.pickingUp?{...route,points:route.points.slice(0,route.pickupIndex+1)}:route);
  }

  preview(entry=this.offered){
    if(!entry)return null;
    const budget=questBudget(entry.route,this.options.profile?.()??{});
    return {entry,budget,reward:questExperience(entry.quest,budget)};
  }

  offer(entry,routes){
    if(this.current||this.offered===entry)return;
    if(this.navigation&&routes?.following===this.navigation)this.follow(routes,null);
    this.offered=entry;this.elapsed=0;this.lastTime=null;
    this.emit('offered',this.preview(entry));
  }

  acceptOffered(routes){
    if(!this.offered||this.current||this.failed)return false;
    this.accept(this.offered,routes);this.emit('accepted');return true;
  }

  get mapRoute(){
    const navigation=this.offered?.route??this.navigation;
    if(!navigation)return null;
    const q=this.current?.quest,entry=this.current??this.offered??this.entries[this.nextIndex];
    if(!entry)return null;
    let actor=!q?(this.offered?entry.quest.target:entry.quest.giver):this.pickingUp?q.pickup:q.target;
    if(q&&this.journey&&!this.caught&&!this.journey.arrived)actor={name:q.moving.name,point:this.journey.position.point};
    return {...navigation,preview:!!this.offered,objective:{name:actor.name,point:actor.point,symbol:!q?'!':q.kind==='catch'&&!this.caught?'!':'?'}};
  }

  get objectiveText(){
    const q=this.current?.quest;if(!q)return null;
    if(this.journey&&!this.caught&&!this.journey.arrived){
      if(!this.movingActor?.ready)return (this.movingActor?.error?'Retrying companion assets… ':'Loading companion… ')+q.moving.name;
      if(q.kind==='catch')return 'Catch '+q.moving.name+' · Stay within 3 m briefly'+(this.journey.capture>0?' · '+Math.round(this.journey.capture/.75*100)+'%':'');
      return this.journey.waiting==='rider'?'The courier is waiting · Stay within 30 m, behind the horse.':'Follow '+q.moving.name+' · '+Math.round(this.journey.distance)+' / '+Math.round(this.journey.path.length)+' m';
    }
    return (this.pickingUp?'Collect ':'Deliver to ')+(this.pickingUp?q.pickup.name:q.target.name);
  }

  emit(type,extra={}){this.options.onEvent?.({type,entry:this.current,budget:this.budget,reward:this.reward,...extra},this);}

  suspend(){this.lastTime=null;}

  retry(routes){
    if(!this.failed)return;
    this.movingActor?.dispose();this.movingActor=null;this.journey=null;
    this.failed=false;this.current=null;this.offered=null;this.lastTime=null;this.elapsed=0;
    const entry=this.entries[this.nextIndex];
    this.follow(routes,{...entry.route,points:[...entry.route.points].reverse(),title:'Return to '+entry.quest.giver.name});
    this.emit('retry',{entry});
  }

  update(rider,npcs,routes,notify,{now=performance.now(),active=true,canOffer=true}={}){
    for(const {sprite} of this.markers.values())sprite.visible=false;
    this.item.visible=false;
    if(!rider||!active){this.lastTime=null;return;}
    const stepSeconds=this.lastTime===null?0:Math.max(0,Math.min(.1,(now-this.lastTime)/1000));
    if(this.current&&!this.failed){
      if(this.lastTime!==null)this.elapsed+=Math.max(0,(now-this.lastTime)/1000);
      this.lastTime=now;
      if(this.current.quest.timed&&this.elapsed>=this.budget.seconds){
        this.failed=true;this.lastTime=null;
        if(routes.following===this.navigation)this.follow(routes,null);
        this.emit('failed');notify('Quest failed · '+this.current.quest.title+' — Return to the giver to try again.',7000);
      }
    }
    if(this.failed)return;
    const position=[rider.x+this.origin.x,rider.y,rider.z+this.origin.z];
    const pointFor=actor=>{
      if(actor.id){
        const npc=npcs?.live.get(actor.id);
        if(!npc?.root.visible)return null;
        const {x,y,z}=npc.motion.position;
        return [x,y,z];
      }
      const [x,height,z]=actor.point;
      const y=this.ground(x-this.origin.x,z-this.origin.z,height);
      return Number.isFinite(y)?[x,y,z]:null;
    };
    const show=(actor,point,symbol,height)=>{
      if(actor.id&&!symbol)return;
      const sprite=this.marker(actor.id?{...actor,name:''}:actor,symbol);
      sprite.position.set(point[0]-this.origin.x,point[1]+worldUnits(height),point[2]-this.origin.z);
      sprite.visible=true;
    };

    if(this.current){
      const {quest,route}=this.current;
      if(this.journey&&!this.caught){
        this.movingActor.ensure?.(now);
        if(!this.movingActor.ready)return;
        const resolve=sample=>{const [x,height,z]=sample.point,y=this.ground(x-this.origin.x,z-this.origin.z,height);return Number.isFinite(y)?{...sample,point:[x,y,z]}:null;};
        this.journey.update(stepSeconds,position,{resolve,canMove:this.options.canMove});
        this.movingActor.update(this.journey.position,this.journey.speed,stepSeconds,this.origin);
        const movingPoint=this.journey.position.point;
        show({name:quest.moving.name},movingPoint,quest.kind==='catch'?'!':'',quest.kind==='catch'?1:3.3);
        if(this.journey.caught){
          this.caught=true;this.movingActor.dispose();this.movingActor=null;
          this.follow(routes,{...route,points:this.journey.path.remaining(this.journey.distance)});
          this.emit('caught');notify('Rabbit caught · Ride to '+quest.target.name+' to complete the quest.',6500);
        }else if(!this.journey.arrived)return;
      }
      const objective=this.pickingUp?quest.pickup:quest.target;
      const point=pointFor(objective);
      if(!point)return;
      if(withinQuestReach(position,point)){
        if(this.pickingUp){
          this.pickingUp=false;
          this.follow(routes,{...route,points:route.points.slice(route.pickupIndex)});
          this.emit('pickup');
          notify('Picked up '+objective.name+' · Ride to '+quest.target.name+'.',6500);
          return;
        }
        this.emit('complete');
        this.movingActor?.dispose();this.movingActor=null;this.journey=null;
        this.current=null;
        const next=this.entries[++this.nextIndex];
        if(next){
          if(routes.following===this.navigation)this.follow(routes,null);
          notify('Quest complete · '+quest.title+' — Stop near the next giver when you are ready.',8500);
        }else{
          if(routes.following===this.navigation)this.follow(routes,null);
          notify('Quest complete · '+quest.title+' — You’ve reached the last stop.',6500);
        }
        return;
      }
      show(objective,point,this.pickingUp?'':'?',objective.id?2.65:.95);
      if(this.pickingUp){
        this.pickupProp(objective.prop);
        this.item.position.set(point[0]-this.origin.x,point[1],point[2]-this.origin.z);
        this.item.visible=true;
      }
      return;
    }

    const entry=this.entries[this.nextIndex];
    if(!entry)return;
    const {quest}=entry,point=pointFor(quest.giver);
    if(!point)return;
    if(canOffer&&Math.hypot(...position.map((v,i)=>v-point[i]))<=worldUnits(6))this.offer(entry,routes);
    show(quest.giver,point,'!',2.65);
  }

  removeMarker(sprite){
    sprite.removeFromParent();
    sprite.material.map.dispose();
    sprite.material.dispose();
  }

  dispose(){
    this.offered=null;
    this.movingActor?.dispose();this.movingActor=null;
    for(const {sprite} of this.markers.values())this.removeMarker(sprite);
    this.markers.clear();
    this.options.onDispose?.();
    this.item.removeFromParent();
    this.item.traverse(part=>{
      if(!part.isMesh)return;
      part.geometry.dispose();
      part.material.dispose();
    });
    this.props.clear();
    this.item.clear();
  }
}
