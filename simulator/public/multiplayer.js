import {sharedWorldTime,validWorldClock} from './world-clock.js?v=real-time-shadows1';
import {RiderLink} from './rider-link.js?v=0.1.0-alpha.3-outland';
import * as THREE from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {RiderTrack,RIDER_TTL,RIDER_UPDATE_INTERVAL,RIDER_INTERPOLATION_DELAY} from './rider-sync.js?v=0.1.0-alpha.3-outland';
import {serverConnection,serverFetch} from './server-connection.js?v=0.1.0-alpha.3-outland';
import {makeNameTag} from './name-tag.js?v=0.1.0-alpha.3-outland';
import {worldUnits,METRES_PER_WORLD_UNIT} from './units.js?v=0.1.0-alpha.3-outland';
import {knownMount} from './mount-catalog.js?v=0.1.0-alpha.3-outland';
import {isFaceRevision,isFaceTexture} from './rider-face-data.js?v=0.1.0-alpha.3-outland';
import {encodeEarthRider,decodeEarthRider} from './earth-multiplayer.js';
export class Multiplayer{
  constructor(scene,bicycle,origin,getLocal,onStatus,mountLibrary=null){this.scene=scene;this.template=bicycle;this.mountLibrary=mountLibrary;this.mountTemplates=new Map();this.origin=origin;this.getLocal=getLocal;this.riderLink=new RiderLink(getLocal);this.onStatus=onStatus;this.token=[...crypto.getRandomValues(new Uint8Array(32))].map(x=>x.toString(16).padStart(2,'0')).join('');this.sequence=0;this.remotes=new Map();this.active=false;this.offset=0;this.inFlight=false;this.endpoint='./multiplayer.php';this.position=new THREE.Vector3();this.name='';this.tag=null;this.suspended=false;this.disposed=false;this.generation=0;}
  serverNow(){return this.lastResponse==null?Date.now():performance.now()+this.offset;}
  worldMinute(){return sharedWorldTime(this.serverNow(),this.worldClock);}
  acceptWorldClock(clock){
    if(!validWorldClock(clock)||clock.setAt<=(this.worldClock?.setAt??-1))return;
    this.worldClock=clock;
    this.onWorldClockChange?.();
  }
  get sharedHosting(){return this.endpoint.endsWith('.php');}
  async join(name){const generation=this.generation;this.name=name;this.suspended=false;try{await this.exchange(true);}catch(error){if(!this.earthFrame)throw error;this.onStatus('Offline - retrying',error.message);}if(generation!==this.generation||this.disposed)return false;this.active=true;this.startPolling();return true;}
  startPolling(){clearInterval(this.timer);this.timer=setInterval(()=>this.poll(),RIDER_UPDATE_INTERVAL);}
  async poll(){if(serverConnection.remaining()||performance.now()<(this.retryAt||0))return;try{await this.exchange();}catch(error){if(this.active&&!this.suspended&&!this.disposed){this.failures=(this.failures||0)+1;this.retryAt=performance.now()+Math.min(30000,1000*2**Math.min(this.failures-1,5));this.onStatus(error.retryAfter?'Server busy · reconnecting…':'Offline · retrying',error.message);}}}
  suspend(reason='Paused · reconnects on return'){if(this.disposed||this.suspended)return;this.suspended=true;this.riderLink.reset();clearInterval(this.timer);this.generation++;this.request?.abort();this.request=null;this.inFlight=false;if(this.active)this.onStatus(reason);}
  async resume(){if(this.disposed)return;this.suspended=false;this.retryAt=0;this.nextUpdate=0;if(!this.active)return;this.onStatus('Connecting…');this.startPolling();await this.poll();}
  solo(name){this.name=name;this.onStatus('Solo ride');}
  facePacket(state){
    const face=state.visible?this.getLocalFace?.():null;
    const knownFaces=Object.fromEntries([...this.remotes].filter(([,remote])=>remote.faceRevision)
      .map(([id,remote])=>[id,remote.faceRevision]));
    return {knownFaces,...(face?{faceRevision:face.revision,
      ...(face.revision!==this.publishedFace?{faceTexture:face.texture}:{})}:{})};
  }
  async exchange(joining=false){if(this.disposed||this.suspended||this.inFlight||!joining&&(!this.active||this.sharedHosting&&performance.now()<(this.nextUpdate||0)))return;const state=this.getLocal();if(!state)return;this.inFlight=true;this.nextUpdate=performance.now()+(this.sharedHosting?1000:RIDER_UPDATE_INTERVAL);
    const rtc=!this.earthFrame&&this.sharedHosting&&this.riderLink.supported;
    const wireState=this.earthFrame?encodeEarthRider(state,this.earthFrame):state;
    const generation=this.generation,controller=new AbortController(),sentAt=performance.now();this.request=controller;let timedOut=false;const timer=setTimeout(()=>{timedOut=true;controller.abort();},15000);
    try{const response=await serverFetch(this.endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token:this.token,name:this.name,sequence:++this.sequence,state:wireState,...this.facePacket(state),...(this.sharedHosting?{chat:true}:{}),...(rtc?{rtc:this.riderLink.outgoing()}: {})}),cache:'no-store',priority:'high',signal:controller.signal});let data;try{data=await response.json();}catch{throw Error(`Multiplayer returned HTTP ${response.status} instead of JSON`);}if(!response.ok)throw Error(data.error||`Multiplayer HTTP ${response.status}`);if(generation!==this.generation||this.disposed)return;if(!Array.isArray(data.riders)||!Number.isFinite(data.serverTime))throw Error('Invalid multiplayer response');
      this.publishedFace=data.faceRevision;
      const receivedAt=performance.now(),estimate=data.serverTime-(sentAt+receivedAt)/2;this.offset=this.lastResponse&&Math.abs(estimate-this.offset)<2000?this.offset*.9+estimate*.1:estimate;this.lastResponse=receivedAt;this.id=data.id||this.id;this.roster=Array.isArray(data.online)?data.online:null;this.failures=0;this.retryAt=0;this.acceptWorldClock(data.worldClock);this.accept(data.riders);
      if(rtc&&Array.isArray(data.rtcPeers)&&Array.isArray(data.rtcSignals))
        this.riderLink.sync(this.id,data.rtcPeers,data.rtcSignals);
      if(Array.isArray(data.messages))this.onChat?.(data.messages,data.serverTime);const count=data.online?.length||data.riders.filter(r=>r.state.visible).length+1;const direct=[...this.remotes.keys()].filter(id=>this.riderLink.sample(id,receivedAt)).length;
      const transport=rtc&&this.remotes.size?` · ${direct?`Direct: ${direct}${direct<this.remotes.size?' + server':''}`:'Via server'}`:'';
      this.onStatus(`Online · ${count} rider${count===1?'':'s'}${transport}`);
    }catch(error){if(timedOut)throw Error('Rider update timed out; retrying when the connection is available');throw error;}finally{clearTimeout(timer);if(this.request===controller){this.request=null;this.inFlight=false;}}
  }
  accept(riders){
    const present=new Set();
    for(let rider of riders){
      if(!rider.state.visible)continue;
      if(this.earthFrame){const state=decodeEarthRider(rider.state,this.earthFrame);if(!state)continue;rider={...rider,state};}
      present.add(rider.id);
      let remote=this.remotes.get(rider.id);
      if(!remote){
        remote={track:new RiderTrack(),bike:null,tag:null,name:rider.name};
        this.remotes.set(rider.id,remote);
      }
      remote.track.push(rider);
      if(remote.name!==rider.name){remote.name=rider.name;remote.tag?.dispose();remote.tag=null;}
      if(remote.faceRevision!==rider.faceRevision){
        const hasFace=isFaceRevision(rider.faceRevision)&&isFaceTexture(rider.faceTexture);
        remote.faceRevision=hasFace?rider.faceRevision:undefined;
        remote.faceTexture=hasFace?rider.faceTexture:undefined;
      }
    }
    for(const[id,remote]of this.remotes)if(!present.has(id)){remote.tag?.dispose();remote.bike?.dispose();this.remotes.delete(id);}
  }
  get bytes(){return((this.tag?1:0)+[...this.remotes.values()].filter(r=>r.tag).length)*512*96*4;}
  get mapRiders(){const now=performance.now();if(!this.active||this.suspended||!this.lastResponse||now-this.lastResponse>RIDER_TTL)return[];return[...this.remotes.entries()].filter(([,r])=>now+this.offset-(r.track.samples.at(-1)?.updated||0)<=RIDER_TTL).map(([id,r])=>({...(this.riderLink.sample(id,now)??r.track.at(now+this.offset-RIDER_INTERPOLATION_DELAY,this.sharedHosting?1.25:.5)),id,name:r.name}));}
  get onlineRiders(){const now=performance.now();if(!this.active||this.suspended||!this.lastResponse||now-this.lastResponse>RIDER_TTL)return[];return this.roster?this.roster.filter(r=>now+this.offset-r.updated<=RIDER_TTL):this.mapRiders;}
  mountTemplate(mountId,now){
    let entry=this.mountTemplates.get(mountId);
    if(!entry||entry.retryAt<=now){
      entry={};
      this.mountTemplates.set(mountId,entry);
      const library=this.mountLibrary||(
        this.mountLibraryPromise??=import('./horse.js?v=ride-balance1').then(({MountLibrary})=>{
          if(this.disposed)return null;
          this.mountLibrary=this.ownedMountLibrary=new MountLibrary(this.scene);
          return this.mountLibrary;
        }).catch(error=>{this.mountLibraryPromise=null;throw error;})
      );
      Promise.resolve(library).then(mounts=>mounts?.load(mountId)).then(template=>{
        if(!this.disposed)entry.template=template;
      }).catch(error=>{
        entry.retryAt=performance.now()+10000;
        if(error.name!=='AbortError')console.error('Remote mount could not load',error);
      });
    }
    return entry.template;
  }

  update(dt,camera,chase){
    const now=performance.now(),renderTime=now+this.offset-RIDER_INTERPOLATION_DELAY,nearbyLights=[];
    for(const[id,remote]of this.remotes){if(now+this.offset-(remote.track.samples.at(-1)?.updated||0)>RIDER_TTL){remote.tag?.dispose();remote.bike?.dispose();this.remotes.delete(id);continue;}
      const state=this.riderLink.sample(id,now)??remote.track.at(renderTime,this.sharedHosting?1.25:.5);if(!state)continue;remote.state=state;const mountId=knownMount(state.mount)?state.mount:null;
      this.position.set(state.x-this.origin.x,state.y,state.z-this.origin.z);const distance=this.position.distanceTo(camera.position),visible=distance<1200;
      if(remote.bike&&remote.mountId!==mountId){remote.tag?.dispose();remote.tag=null;remote.bike.dispose();remote.bike=null;}
      if(!remote.bike){
        remote.mountId=mountId;
        const template=mountId?(visible?this.mountTemplate(mountId,now):null):this.template.frontWheel?this.template:null;
        if(template)remote.bike=template.createReplica();
      }
      if(!remote.bike)continue;if(!mountId&&!remote.bike.cyclist&&this.template.cyclist)remote.bike.copyCyclist(this.template);
      if(!mountId){
        remote.bike.setPaint(state.paint);
        remote.bike.cyclist?.face?.set(remote.faceTexture);
        const lights=remote.bike.lights,enabled=visible&&state.bikeLights===true;
        lights?.setEnabled(enabled,false);
        // Keep every active lens visible while limiting extra lights in the scene.
        if(lights&&enabled&&distance<worldUnits(40))nearbyLights.push({distance,lights});
      }
      if(!remote.tag){remote.tag=makeNameTag(remote.name);remote.bike.root.add(remote.tag.sprite);if(mountId)remote.tag.sprite.position.y=remote.bike.restSeatPosition.y+1.2;}
      if(!mountId)remote.bike.aero=Number.isFinite(state.aero)?THREE.MathUtils.clamp(state.aero,0,150)/100:0;
      remote.bike.setDistance?.(distance*METRES_PER_WORLD_UNIT);
      remote.bike.update(this.position,state.heading,state.incline,state.steering,state.speed,dt,visible,0,state.pedalling,true,state.cadence??null,false,null,state.bikeLean===true);remote.tag.sprite.visible=distance<180;
    }
    nearbyLights.sort((a,b)=>a.distance-b.distance);
    for(const {lights} of nearbyLights.slice(0,3))lights.setEnabled(true);
  }
  leave(){if(this.disposed)return;this.suspend();if(this.active&&!serverConnection.remaining()){const body=JSON.stringify({token:this.token,leave:true});navigator.sendBeacon?.(this.endpoint,new Blob([body],{type:'application/json'}));}this.active=false;this.tag?.dispose();this.tag=null;for(const remote of this.remotes.values()){remote.tag?.dispose();remote.bike?.dispose();}this.remotes.clear();this.lastResponse=null;this.suspended=false;this.onStatus('Not connected');}
  dispose(){if(this.disposed)return;this.suspend();this.disposed=true;if(this.active&&!serverConnection.remaining()){const body=JSON.stringify({token:this.token,leave:true});navigator.sendBeacon?.(this.endpoint,new Blob([body],{type:'application/json'}));}this.active=false;this.tag?.dispose();for(const remote of this.remotes.values()){remote.tag?.dispose();remote.bike?.dispose();}this.remotes.clear();this.mountTemplates.clear();this.ownedMountLibrary?.dispose();}
}
