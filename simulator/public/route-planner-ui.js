import {drawGradientRoad} from './route-grade-colors.js?v=0.1.0-alpha.3-outland';
import {drawShipStops} from './ship-map.js?v=0.1.0-alpha.3-outland';
import {drawSessionTrace,drawPlayerArrow} from './minimap.js?v=0.1.0-alpha.3-outland';
import {nearestRemovableRoad} from './road-removals.js?v=0.1.0-alpha.3-outland';
import {drawQuestGivers,drawQuestRoute,questMapRoute} from './quest-map.js?v=0.1.0-alpha.3-outland';
import {drawTimeTrials} from './time-trial-map.js?v=0.1.0-alpha.3-outland';
import {recordedLapAt} from './time-trial-routes.js?v=0.1.0-alpha.3-outland';
import {fetchAsset} from './assets.js?v=0.1.0-alpha.3-outland';
import {PlannerArtwork} from './planner-artwork.js?v=ride-balance1';
import {METRES_PER_WORLD_UNIT} from './units.js?v=0.1.0-alpha.3-outland';
import {RoadEditorUI} from './road-editor-ui.js?v=0.1.0-alpha.3-outland';
import {mapStartSelection} from './map-selection.js?v=0.1.0-alpha.3-outland';
import {rideChart} from './ride-summary.js?v=ride-balance1';
import {otherMapPlaces,drawZoneNames} from './map-labels.js?v=0.1.0-alpha.3-outland';
import {populateContinents} from './continents.js?v=0.1.0-alpha.3-outland';
import {loadContinentPack} from './continent-pack.js?v=ride-balance1';
const $=id=>document.getElementById(id);
export class RoutePlannerUI{
  constructor({onOpen,onClose,onUse,onStart,isJoined,getRidePosition,sharedRoads,getPlayerMarker,getQuestRoute,getQuestGivers,getShips,getRiderMarkers,getRideTrace,getTimeTrials,onTimeTrialChanges}){
    Object.assign(this,{onOpen,onClose,onUse,onStart,isJoined,getRidePosition,sharedRoads,getPlayerMarker,getQuestRoute,getQuestGivers,getShips,getRiderMarkers,getRideTrace,getTimeTrials,onTimeTrialChanges});this.loaded=new Map();this.ids=[];this.visible=false;this.generation=0;
    populateContinents($('planner-continent'));
    this.editAvailable=new URLSearchParams(location.search).get('road-editor')==='1';$('planner-edit').hidden=!this.editAvailable;
    this.editor=new RoadEditorUI(this);this.artwork=new PlannerArtwork({onChange:()=>{if(this.visible&&this.view)this.draw();}});
    $('join-planner').onclick=$('routes-planner').onclick=()=>this.open();$('close-planner').onclick=()=>this.close();$('planner-continent').onchange=()=>this.region(Number($('planner-continent').value));
    $('planner-undo-stop').onclick=()=>{this.ids.pop();this.calculate(false);};
    $('planner-clear-stops').onclick=()=>{this.ids=[];this.calculate(false);};
    $('planner-use').onclick=()=>{
      if(!this.graph)return;
      const first=this.graph.settlements.get(this.ids[0]);
      const accepted=this.plan?this.onUse(this.graph.navigation(this.plan)):
        !this.isJoined()&&this.startPoint?this.onStart(this.startPoint):
        first&&!this.isJoined()?this.onStart(mapStartSelection(this.graph,first.point[0],first.point[2])):false;
      if(accepted!==false)this.close(false);
    };
    $('planner-make-route').onclick=()=>this.toggleRecording();
    $('planner-discard-route').onclick=()=>{this.recording=null;this.pendingRoad=null;this.recordingStatus('');this.refreshRecording();};
    $('planner-export-routes').onclick=()=>this.editor.export(message=>this.recordingStatus(message));
    $('planner-select-removal').onclick=()=>this.toggleRemoval();
    $('planner-remove-road').onclick=()=>this.removeRoad();
    $('planner-create-trial').onclick=()=>this.createTimeTrial();
    $('planner-create-lap').onclick=()=>this.createLapTrial();
    $('planner-delete-trial').onclick=()=>this.deleteTimeTrial();
    $('planner-trial-select').onchange=()=>this.updateTimeTrialControls();
    $('planner-panel').addEventListener('keydown',e=>{if(e.code!=='Tab')return;const list=[...$('planner-panel').querySelectorAll('button:not(:disabled),select:not(:disabled),canvas')].filter(n=>n.offsetParent!==null),first=list[0],last=list.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}});
    const canvas=$('planner-map');
    canvas.addEventListener('wheel',e=>{
      e.preventDefault();
      if(e.deltaY)this.zoom(e.deltaY<0?1.25:.8,e);
    },{passive:false});
    canvas.addEventListener('pointerdown',e=>{if(e.button!==0||!this.view)return;canvas.setPointerCapture(e.pointerId);this.drag={x:e.clientX,y:e.clientY,startX:e.clientX,startY:e.clientY,moved:false};});canvas.addEventListener('pointermove',e=>{if(!this.drag||!this.view)return;const d=this.drag;if(!d.moved&&Math.hypot(e.clientX-d.startX,e.clientY-d.startY)<5)return;this.view.cx+=(e.clientX-d.x)/this.view.scale;this.view.cz+=(e.clientY-d.y)/this.view.scale;Object.assign(d,{x:e.clientX,y:e.clientY,moved:true});this.draw();});canvas.addEventListener('pointerup',e=>{const d=this.drag;this.drag=null;if(d&&!d.moved)this.pick(e.clientX,e.clientY);});for(const event of['pointercancel','lostpointercapture'])canvas.addEventListener(event,()=>this.drag=null);
    canvas.addEventListener('keydown',e=>{if(['Equal','Minus','NumpadAdd','NumpadSubtract'].includes(e.code)){e.preventDefault();this.zoom(e.code==='Equal'||e.code==='NumpadAdd'?1.25:.8);}else if(e.code==='Home'){e.preventDefault();this.fit();}else if(e.code==='Enter'&&this.view){e.preventDefault();const r=canvas.getBoundingClientRect();this.pick(r.left+r.width/2,r.top+r.height/2);}else if(this.view&&e.code.startsWith('Arrow')){e.preventDefault();this.view.cx+=(e.code==='ArrowRight'?-80:e.code==='ArrowLeft'?80:0)/this.view.scale;this.view.cz+=(e.code==='ArrowDown'?-80:e.code==='ArrowUp'?80:0)/this.view.scale;this.draw();}});
    $('planner-zoom-in').onclick=()=>this.zoom(1.5);$('planner-zoom-out').onclick=()=>this.zoom(1/1.5);$('planner-fit').onclick=()=>this.fit();this.resize=()=>{if(this.visible)this.draw();};window.addEventListener('resize',this.resize);
  }
  async json(file,{optional=false}={}){
    const url=new URL('./data/'+file,import.meta.url);
    // Road edits can ship independently of the art assets and app version.
    const currentRoadData=/^(?:roads-(?:index|[01])|road-patches)\.json$/.test(file);
    const response=currentRoadData?await fetch(url,{cache:'no-store'}):await fetchAsset(url.href);
    if(optional&&response.status===404)return undefined;
    if(!response.ok)throw Error('Map unavailable. Try again.');
    return response.json();
  }
  async network(mapId){
    if(!this.loadingNetworks)this.loadingNetworks=new Map();
    if(!this.loadingNetworks.has(mapId)){
      const loading=(async()=>{
        this.index??=await this.json('roads-index.json');
        if(!this.loaded.has(mapId)||!this.editor.edits)await this.loadRoadSnapshot(mapId);
        else await this.refreshShared();
        return this.editor.graph(this.loaded.get(mapId));
      })();
      this.loadingNetworks.set(mapId,loading);
      try{return await loading;}finally{
        if(this.loadingNetworks.get(mapId)===loading)this.loadingNetworks.delete(mapId);
      }
    }
    return this.loadingNetworks.get(mapId);
  }
  async loadRoadSnapshot(mapId){
    const snapshot=await this.sharedRoads.network(mapId);
    this.loaded.set(mapId,snapshot.graph);
    this.editor.loadSnapshot(snapshot);
  }
  async refreshShared(){
    if(!this.sharedRoads||!this.editor.edits)return false;
    if(this.sharedRefresh)return this.sharedRefresh;
    const refresh=this.sharedRoads.list().then(({roads,removed})=>{
      const edits=this.editor.edits;
      const changed=JSON.stringify(roads)!==JSON.stringify(edits.shared)||JSON.stringify(removed)!==JSON.stringify(edits.removed);
      if(changed){edits.shared=roads;edits.removed=removed;}
      return changed;
    });
    this.sharedRefresh=refresh;
    try{return await refresh;}finally{this.sharedRefresh=null;}
  }
  async adminChanged(){
    this.updateRemovalControls();this.editor.refresh();
    try{
      if(await this.refreshShared()&&this.graph)this.editor.rebuild();
    }catch(error){this.status(error.message);$('planner-removal-status').textContent=error.message;}
  }
  updateRemovalControls(){
    this.updateTimeTrialControls();
    const controls=$('planner-road-removal');
    if(!controls)return;
    controls.hidden=!this.sharedRoads?.token||!this.graph;
    $('planner-select-removal').disabled=!!this.removingRoad;
    $('planner-select-removal').setAttribute('aria-pressed',String(!!this.selectingRemoval));
    $('planner-remove-road').disabled=!this.selectedRemoval||!!this.removingRoad;
  }
  canCreateTimeTrial(){
    return !!this.sharedRoads?.token&&!this.savingTrial&&!this.editor?.active&&!this.selectingRemoval&&
      this.ids.length===2&&!!this.plan&&!this.plan.unverifiedSections.length&&
      this.plan.offRoadSections.every(([a,b])=>Math.hypot(a[0]-b[0],a[2]-b[2])*METRES_PER_WORLD_UNIT<=75);
  }
  updateTimeTrialControls(){
    const admin=Boolean(this.sharedRoads?.token&&this.graph);
    const button=$('planner-create-trial'),select=$('planner-trial-select'),remove=$('planner-delete-trial');
    button.hidden=$('planner-trial-controls').hidden=!admin;
    button.disabled=!this.canCreateTimeTrial();
    const lap=$('planner-create-lap');
    lap.hidden=!admin;
    lap.disabled=!this.recordedLapSelection();
    const trials=admin?(this.getTimeTrials?.()??[]).filter(route=>route.mapId===this.graph.data.mapId):[];
    const signature=JSON.stringify(trials.map(route=>[route.id,route.name]));
    if(signature!==this.trialOptions){
      this.trialOptions=signature;
      const selected=select.value;
      select.replaceChildren(new Option(trials.length?'Choose a time trial':'No time trials on this map',''));
      for(const route of trials)select.add(new Option(route.name,route.id));
      if(trials.some(route=>route.id===selected))select.value=selected;
    }
    select.disabled=!trials.length||!!this.savingTrial;
    remove.disabled=!admin||!select.value||!!this.savingTrial;
  }
  recordedLapSelection(){
    if(!this.sharedRoads?.token||!this.graph||this.savingTrial||this.editor?.active||this.selectingRemoval||this.ids.length!==1)return null;
    const edits=this.editor.edits,id=this.ids[0],stop=this.graph.settlements.get(id);
    if(!edits||!stop)return null;
    const cache=this.lapSelection;
    if(cache?.graph===this.graph&&cache.id===id&&cache.shared===edits.shared&&cache.removed===edits.removed)return cache.points;
    const points=recordedLapAt(edits.roadsForGraph(this.graph.data),this.graph.data.mapId,stop.point);
    this.lapSelection={graph:this.graph,id,shared:edits.shared,removed:edits.removed,points};
    return points;
  }
  async createLapTrial(){
    const points=this.recordedLapSelection();
    if(!points)return;
    const mapId=this.graph.data.mapId;
    const name=window.prompt('Name this one-lap time trial')?.trim();
    if(!name)return;
    await this.changeTimeTrial(()=>this.sharedRoads.createTimeTrial({name,mapId,points,lap:true}),
      result=>'Lap time trial saved · '+result.route.name);
  }
  async createTimeTrial(){
    if(!this.canCreateTimeTrial())return;
    const plan=this.plan;
    const name=window.prompt('Name this time trial',plan.stops.map(stop=>stop.name).join(' → '))?.trim();
    if(!name)return;
    await this.changeTimeTrial(()=>this.sharedRoads.createTimeTrial({name,mapId:plan.mapId,points:plan.legs[0].roadPoints}),
      result=>'Time trial saved · '+result.route.name);
  }
  async deleteTimeTrial(){
    const id=$('planner-trial-select').value;
    const route=this.getTimeTrials?.().find(trial=>trial.id===id&&trial.mapId===this.graph?.data.mapId);
    if(!route||!this.sharedRoads?.token||this.savingTrial||!window.confirm('Delete “'+route.name+'” for everyone?'))return;
    await this.changeTimeTrial(()=>this.sharedRoads.deleteTimeTrial(id),()=>route.name+' was removed.');
  }
  async changeTimeTrial(save,message){
    this.savingTrial=true;this.updateTimeTrialControls();
    try{
      const result=await save();
      this.onTimeTrialChanges(result.changes);
      this.status(message(result));
    }catch(error){this.status(error.message);}
    finally{this.savingTrial=false;this.updateTimeTrialControls();}
  }
  toggleRemoval(){
    if(this.removingRoad||this.editor.working)return;
    if(this.editor.active)this.editor.toggle();
    this.selectingRemoval=!this.selectingRemoval&&!!this.sharedRoads?.token;
    this.selectedRemoval=null;
    $('planner-removal-status').textContent=this.selectingRemoval?'Click the road segment you want to remove.':'';
    this.renderStops();
    this.draw();
  }
  roadRemovalKey(edge){
    if(edge[4]?.baseRoadKey)return edge[4].baseRoadKey;
    const manual=edge[4]?.manual;
    return manual?'manual:'+manual:null;
  }
  pickRemoval(x,z){
    if(this.removingRoad)return;
    this.selectedRemoval=null;
    try{
      const {index}=nearestRemovableRoad(this.graph.data,x,z,{
        maxDistance:Math.min(65,10/this.view.scale*METRES_PER_WORLD_UNIT),
        keyFor:edge=>this.roadRemovalKey(edge)
      });
      this.selectedRemoval=this.roadRemovalKey(this.graph.data.edges[index]);
      $('planner-removal-status').textContent='Selected road is highlighted in red.';
    }catch{
      $('planner-removal-status').textContent='Zoom in and click closer to a road.';
    }
    this.updateRemovalControls();
    this.draw();
  }
  async removeRoad(){
    const key=this.selectedRemoval,mapId=this.graph?.data.mapId;
    if(!key||!this.sharedRoads?.token||this.removingRoad||!confirm('Remove this road from the shared route network for everyone?'))return;
    this.removingRoad=true;
    this.updateRemovalControls();
    try{
      this.editor.edits.removed=await this.sharedRoads.remove(mapId,key);
      this.loadingNetworks?.clear();
      this.selectedRemoval=null;
      this.selectingRemoval=false;
      if(this.graph?.data.mapId===mapId)this.editor.rebuild();
      $('planner-removal-status').textContent='Road removed from the shared route network.';
    }catch(error){
      $('planner-removal-status').textContent=error.message;
    }finally{
      this.removingRoad=false;
      this.updateRemovalControls();
      this.draw();
    }
  }
  recordingStatus(message){$('planner-recording-status').textContent=message;}
  refreshRecording(){
    const ride=this.getRidePosition?.(), sameMap=ride&&this.graph?.data.mapId===ride.mapId;
    $('planner-recording').hidden=!ride&&!this.pendingRoad;
    $('planner-make-route').disabled=!!this.publishing||!this.sharedRoads?.token||(!this.pendingRoad&&!sameMap);
    $('planner-discard-route').disabled=!!this.publishing;
    $('planner-make-route').textContent=this.pendingRoad?'Retry server save':this.recording?'Save road to server':'Record road on server';
    $('planner-discard-route').hidden=!this.recording;
    $('planner-export-routes').hidden=!this.editor.edits?.roads.length;
  }
  sampleRecording(ride,force=false){
    const record=this.recording;
    if(this.pendingRoad||this.publishing||!ride||!record||record.mapId!==ride.mapId||record.invalid)return;
    const last=record.points.at(-1),point=ride.point;
    const distance=Math.hypot(point[0]-last[0],point[2]-last[2])*METRES_PER_WORLD_UNIT;
    if(!distance||(!force&&distance<1))return;
    if(distance>25||record.points.length>=55000){record.invalid=true;return;}
    const steps=Math.ceil(distance/2);
    for(let i=1;i<=steps;i++)record.points.push(last.map((n,j)=>n+(point[j]-n)*i/steps));
  }
  pauseForTransport(){
    if(!this.recording||this.publishing)return;
    const record=this.recording;this.recording=null;
    if(record.points.length>=3&&!record.invalid)this.pendingRoad={id:'ride-'+crypto.randomUUID(),mapId:record.mapId,points:record.points.map(p=>[...p])};
    this.recordingStatus(this.pendingRoad?'Road recording stopped before boarding. The land section is ready to save to the server.':'Road recording stopped before boarding. Ride farther on land to record a road.');this.refreshRecording();
  }
  async toggleRecording(){
    if(this.publishing)return;
    if(this.pendingRoad){await this.publishRecording(this.pendingRoad);return;}
    if(!this.sharedRoads?.token){this.recordingStatus('Enable admin rights to record and save roads on the server.');return;}
    const ride=this.getRidePosition?.();
    if(this.publishing||!ride||this.graph?.data.mapId!==ride.mapId)return;
    const snap=point=>this.graph.nearestRoad(point[0],point[2],{maxDistance:3,height:point[1],heightTolerance:2}).point;
    try{
      if(!this.recording){
        const start=snap(ride.point);
        this.recording={mapId:ride.mapId,points:[start]};
        this.sampleRecording(ride,true);
        this.recordingStatus('Recording. Reopen the map at your destination to save.');
        this.refreshRecording();
        this.close();
        return;
      }
      this.sampleRecording(ride,true);
      if(this.recording.invalid)throw Error('Recording exceeded its limits or lost position. Discard it and try again.');
      const points=this.recording.points.map(p=>[...p]);
      if(points.length<3)throw Error('Ride farther before saving this connection.');
      try{
        const end=snap(points.at(-1)),last=points.at(-1);
        const steps=Math.ceil(Math.hypot(end[0]-last[0],end[2]-last[2])*METRES_PER_WORLD_UNIT/2);
        for(let i=1;i<=steps;i++)points.push(last.map((n,j)=>n+(end[j]-n)*i/steps));
      }catch{}
      const road=this.pendingRoad??{id:'ride-'+crypto.randomUUID(),mapId:ride.mapId,points};
      this.editor.graphWith(road);
      await this.publishRecording(road);
    }catch(error){this.recordingStatus(error.message);}finally{this.publishing=false;this.refreshRecording();}
  }
  async publishRecording(road){
    if(!this.sharedRoads?.token){this.recordingStatus('Road is not saved yet. Enable admin rights, then retry the server save.');return;}
    this.pendingRoad=road;this.publishing=true;this.refreshRecording();
    try{
      const {road:published}=await this.sharedRoads.publish(road);
      const edits=this.editor.edits;
      edits.shared=[...edits.shared.filter(r=>r.id!==published.id),published];
      this.pendingRoad=null;this.recording=null;
      if(this.graph?.data.mapId===road.mapId)this.editor.rebuild();
      this.recordingStatus('Road saved on the server. Everyone now uses this connection.');
    }catch(error){
      this.recordingStatus('Road is not saved yet. '+error.message+' Retry the server save; the recording is kept in this open page.');
    }finally{this.publishing=false;this.refreshRecording();}
  }
  async open(){this.updateRemovalControls();this.onOpen();this.visible=true;$('planner-panel').hidden=false;$('planner-panel').scrollTop=0;$('close-planner').focus({preventScroll:true});const ride=this.getRidePosition?.(),player=this.getPlayerMarker?.()??ride;if(player)$('planner-continent').value=String(player.mapId);this.refreshRecording();try{if(this.graph&&this.graph.data.mapId===Number($('planner-continent').value)){if(await this.refreshShared()&&this.visible&&this.graph)this.editor.rebuild();if(this.visible)this.beginReroute(ride);return;}this.status('Loading map…');$('planner-continent').disabled=true;this.index??=await this.json('roads-index.json');this.labels??=await this.json('map-labels.json');if(!this.visible)return;await this.region(Number($('planner-continent').value));if(this.visible)this.beginReroute(ride);}catch(error){this.graph=null;this.plan=null;this.loadingNetworks?.clear();$('planner-use').disabled=true;this.updateRemovalControls();this.draw();this.status(error.message);}finally{$('planner-continent').disabled=false;}}
  beginReroute(ride){
    if(ride&&this.graph?.data.mapId===ride.mapId&&!this.editor.active){
      const destinationIds=this.rerouteStart===this.ids[0]?this.ids.slice(1):[];
      try{
        this.rerouteStart=this.graph.addPoint(ride.point[0],ride.point[2],{allowOffRoad:!this.assetPack}).id;
        this.ids=[this.rerouteStart,...destinationIds];
      }catch(error){if(!this.assetPack)throw error;}
    }
    if(this.graph)this.calculate();
    this.refreshRecording();
  }
  close(restoreFocus=true){this.selectingRemoval=false;this.selectedRemoval=null;this.visible=false;this.generation++;this.pointRequest?.abort();$('planner-panel').hidden=true;this.drag=null;this.artwork.suspend();this.editor.cancel();this.onClose?.();if(restoreFocus)$(this.isJoined()?'world':'join-planner').focus({preventScroll:true});}
  status(message){$('planner-status').textContent=message;}
  async region(mapId){
    const generation=++this.generation;this.pointRequest?.abort();this.startPoint=null;this.assetPack=null;this.hitLabels=[];this.view=null;const canvas=$('planner-map');canvas.getContext('2d').clearRect(0,0,canvas.width,canvas.height);this.selectingRemoval=false;this.selectedRemoval=null;$('planner-removal-status').textContent='';this.editor.cancel();$('planner-edit').disabled=true;this.graph=null;this.plan=null;this.ids=[];$('planner-use').disabled=true;this.status('Loading map…');this.refreshRecording();this.renderStops();this.editor.refresh();this.artwork.clearDetails();
    try{
      const pack=await loadContinentPack(mapId);
      if(generation!==this.generation)return;
      await this.loadRoadSnapshot(mapId);
      if(generation!==this.generation)return;
      this.assetPack=pack;void this.artwork.setMap(mapId);this.graph=this.editor.graph(this.loaded.get(mapId));$('planner-edit').disabled=false;this.editor.refresh();this.refreshRecording();this.renderStops();this.calculate();if(this.editAvailable&&!this.editor.active)this.editor.toggle();}catch(error){if(generation===this.generation)this.status(error.message);}
  }
  renderStops(){
    $('planner-stops').replaceChildren();
    $('planner-stop-actions').hidden=!this.ids.length;
    $('planner-undo-stop').disabled=$('planner-clear-stops').disabled=!this.ids.length;
    this.ids.forEach((_,index)=>{
      const item=document.createElement('li');
      item.textContent=index===0?'Start':index===this.ids.length-1?'Destination':'Via '+index;
      $('planner-stops').append(item);
    });
    $('planner-totals').hidden=$('planner-elevation').hidden=!this.plan||this.editor.active;
    $('planner-map').setAttribute('aria-label',this.editor.active?'Road editor. Click to draw a road anywhere.':this.selectingRemoval?
      'Map. Click a road to select it for removal. Drag to pan, scroll to zoom.':'Map. Click to add a route point. Drag to pan, scroll to zoom, Enter adds the centre.');
    this.updateRemovalControls();
  }
  async pick(clientX,clientY){
    if(!this.graph||!this.view)return;const r=$('planner-map').getBoundingClientRect(),px=clientX-r.left,py=clientY-r.top;let x=this.view.cx-(px-r.width/2)/this.view.scale,z=this.view.cz-(py-r.height/2)/this.view.scale;
    this.pointRequest?.abort();
    if(this.assetPack&&!this.assetPack.tileAt(x,z)){this.status('Choose a point on supplied mainland terrain.');return;}
    if(this.editor.active){this.editor.pick(x,z);return;}
    if(this.selectingRemoval&&this.sharedRoads?.token){this.pickRemoval(x,z);return;}
    const label=this.hitLabels?.find(b=>px>=b.x&&px<=b.x+b.w&&py>=b.y&&py<=b.y+b.h);if(label){x=label.point[0];z=label.point[2];}
    try{
      const stop=this.graph.addPoint(x,z,{allowOffRoad:!this.assetPack,fromId:this.ids.at(-1)});
      const ids=[...this.ids,stop.id],plan=ids.length>1?this.graph.plan(ids):null;
      this.startPoint=null;this.ids=ids;
      this.calculate(false,plan);
    }catch(error){
      if(this.assetPack&&!this.ids.length&&!this.isJoined())await this.pickTerrainStart(x,z);
      else this.status(error.message.startsWith('No continuous')?'No connected road to that point.':error.message);
    }
  }
  async pickTerrainStart(x,z){
    const pack=this.assetPack,graph=this.graph,controller=new AbortController();
    this.pointRequest=controller;
    this.status('Reading terrain elevation…');
    try{
      const height=await pack.groundHeight(x,z,controller.signal);
      if(controller.signal.aborted||this.graph!==graph)return;
      if(height===null)throw Error('Choose a point on solid terrain.');
      this.startPoint=mapStartSelection(graph,x,z,height);
      this.calculate(false);
    }catch(error){if(!controller.signal.aborted&&this.graph===graph)this.status(error.message);}
  }
  calculate(fit=true,plan=null){
    if(!this.graph)return;
    this.plan=null;
    $('planner-use').disabled=true;
    $('planner-use').textContent=this.isJoined()?'Follow route':'Start ride';
    if(this.ids.length<2){
      this.status(this.ids.length?'Click another point to choose a destination':this.startPoint?'Start at the selected terrain point.':'Click on the map to begin');
      $('planner-use').disabled=this.isJoined()||(!this.ids.length&&!this.startPoint);
    }else try{
      this.plan=plan??this.graph.plan(this.ids);
      $('planner-distance').textContent=(this.plan.distance/1000).toFixed(2)+' km';
      $('planner-gain').textContent=Math.round(this.plan.gain)+' m';
      rideChart($('planner-profile'),this.plan.profile,{value:p=>p.elevation,axis:p=>p.distance/1000,label:'Elevation profile',unit:'Distance · km',elevation:true});
      $('planner-use').disabled=false;
      this.status('');
    }catch(error){
      this.status(error.message.startsWith('No continuous')?'No connected road between these points.':error.message);
    }
    this.renderStops();fit?this.fit():this.draw();
  }
  fit(){if(!this.graph)return;const canvas=$('planner-map'),r=canvas.getBoundingClientRect();if(r.width<1)return;const quest=questMapRoute(this.getQuestRoute?.(),this.graph.data.mapId);const points=this.plan?.points||(quest?quest.points.map(p=>p.slice(1,4)):null)||this.ids.map(id=>this.graph.settlements.get(id)?.point).filter(Boolean),usable=points.length?points:this.assetPack?[[this.assetPack.bounds.minX,0,this.assetPack.bounds.minZ],[this.assetPack.bounds.maxX,0,this.assetPack.bounds.maxZ]]:this.graph.data.nodes;if(!usable.length)return;const minX=Math.min(...usable.map(p=>p[0])),maxX=Math.max(...usable.map(p=>p[0])),minZ=Math.min(...usable.map(p=>p[2])),maxZ=Math.max(...usable.map(p=>p[2]));this.view={cx:(minX+maxX)/2,cz:(minZ+maxZ)/2,scale:Math.min((r.width-80)/Math.max(150,maxX-minX),(r.height-80)/Math.max(150,maxZ-minZ))};this.draw();}
  zoom(factor,pointer){
    if(!this.view)return;
    const previousScale=this.view.scale;
    const scale=Math.max(.01,Math.min(8,previousScale*factor));
    if(scale===previousScale)return;
    if(pointer){
      const {left,top,width,height}=$('planner-map').getBoundingClientRect();
      const shift=1/scale-1/previousScale;
      this.view.cx+=(pointer.clientX-left-width/2)*shift;
      this.view.cz+=(pointer.clientY-top-height/2)*shift;
    }
    this.view.scale=scale;
    this.draw();
  }
  drawRideTrace(c,w,h){
    const {cx,cz,scale}=this.view,player=this.getPlayerMarker?.();
    c.save();c.translate(w/2,h/2);
    for(const {points,live} of this.getRideTrace?.(this.graph.data.mapId)??[]){
      drawSessionTrace(c,points,cx,cz,scale,{
        radius:Math.hypot(w,h)/(2*scale),
        live:live&&player?.mapId===this.graph.data.mapId,
        livePoint:player?[player.point[0],player.point[2]]:[cx,cz]
      });
    }
    c.restore();
  }
  drawRiders(c,xy,w,h){
    for(const rider of this.getRiderMarkers?.()??[]){
      if(rider.mapId!==this.graph.data.mapId||!Number.isFinite(rider.point?.[0])||!Number.isFinite(rider.point?.[2]))continue;
      const [x,y]=xy(rider.point);
      if(x<8||x>w-8||y<8||y>h-8)continue;
      drawPlayerArrow(c,x,y,rider.color,Math.PI-(rider.heading||0));
      const name=rider.name||'Rider';c.save();c.font='600 11px system-ui';
      c.textBaseline='top';c.textAlign='left';
      const width=c.measureText(name).width,tx=Math.max(4,Math.min(w-width-4,x+10)),ty=y+12>h-16?y-24:y+12;
      c.lineWidth=3;c.strokeStyle='#071613';c.strokeText(name,tx,ty);c.fillStyle=rider.color;c.fillText(name,tx,ty);c.restore();
    }
  }
  draw(){
    if(!this.visible||!this.graph||!this.view)return;this.updateRemovalControls();const canvas=$('planner-map'),r=canvas.getBoundingClientRect(),dpr=Math.min(2,devicePixelRatio||1);canvas.width=Math.round(r.width*dpr);canvas.height=Math.round(r.height*dpr);const c=canvas.getContext('2d');c.setTransform(dpr,0,0,dpr,0,0);const w=r.width,h=r.height,{cx,cz,scale}=this.view,xy=p=>[w/2+(cx-p[0])*scale,h/2+(cz-p[2])*scale];c.fillStyle='#26495b';c.fillRect(0,0,w,h);this.artwork.draw(c,this.view,w,h);const regionLabels=this.assetPack?.labels??this.labels?.regions.find(r=>r.mapId===this.graph.data.mapId);drawZoneNames(c,regionLabels,xy,w,h,scale);
    const drawLine=(points,color,width,dash=[])=>{c.strokeStyle=color;c.lineWidth=width;c.lineJoin='round';c.lineCap='round';c.setLineDash(dash);c.beginPath();points.forEach((p,i)=>{const[x,y]=xy(p);i?c.lineTo(x,y):c.moveTo(x,y);});c.stroke();c.setLineDash([]);};for(const edge of this.graph.data.edges){const points=edge[2];const screen=points.map(xy);if(Math.max(...screen.map(p=>p[0]))<-10||Math.min(...screen.map(p=>p[0]))>w+10||Math.max(...screen.map(p=>p[1]))<-10||Math.min(...screen.map(p=>p[1]))>h+10)continue;drawLine(points,'#112d3899',3);drawLine(points,edge[4]?.needsRideVerification?'#e9b16d':'#a0e7dfd9',edge[4]?.needsRideVerification?1.9:1.3,edge[4]?.needsRideVerification?[6,4]:[]);}
    if(this.plan&&!this.editor.active&&!this.selectingRemoval){
      drawLine(this.plan.points,'#06140c',7);
      for(const leg of this.plan.legs)drawGradientRoad(c,leg.roadPoints,xy,3);
      for(const section of this.plan.unverifiedSections)drawGradientRoad(c,section,xy,3,[6,4]);
      for(const section of this.plan.offRoadSections)drawGradientRoad(c,section,xy,3,[4,5]);
    }
    this.drawRideTrace(c,w,h);
    const labels=[];this.hitLabels=[];for(const s of this.graph.data.settlements){if(s.custom)continue;const point=s.point||s.mapPoint;if(!point)continue;const[x,y]=xy(point);if(x<8||x>w-8||y<8||y>h-8)continue;c.fillStyle=s.unavailable?'#888c86':'#b6c7ac';c.beginPath();c.arc(x,y,3,0,Math.PI*2);c.fill();c.font='11px Georgia';const text=s.name,width=c.measureText(text).width+12,box={x:x+10,y:y-18,w:width,h:20};if(labels.some(b=>box.x<b.x+b.w&&box.x+box.w>b.x&&box.y<b.y+b.h&&box.y+box.h>b.y))continue;labels.push(box);this.hitLabels.push({...box,point,name:s.name,unavailable:!!s.unavailable});c.fillStyle='#090a09e6';c.fillRect(box.x-3,box.y-2,box.w,box.h);c.fillStyle='#d6c598';c.fillText(text,box.x,box.y+12);}
    if(scale>=.22)for(const p of otherMapPlaces(regionLabels,this.graph.data.settlements)){const point=[p.x,0,p.z],[x,y]=xy(point);if(x<10||x>w-10||y<12||y>h-12)continue;c.font='11px Georgia';const width=c.measureText(p.name).width+8,box={x:x+5,y:y-13,w:width,h:16};if(labels.some(b=>box.x<b.x+b.w&&box.x+box.w>b.x&&box.y<b.y+b.h&&box.y+box.h>b.y))continue;labels.push(box);this.hitLabels.push({...box,point,name:p.name,reference:true});c.fillStyle='#090a09ae';c.fillRect(box.x-2,box.y-2,box.w,box.h);c.fillStyle='#cbd0b9';c.fillText(p.name,box.x,box.y+11);c.beginPath();c.arc(x,y,1.7,0,Math.PI*2);c.fill();}
    if(!this.editor.active)this.ids.forEach((id,index)=>{
      const point=this.graph.settlements.get(id)?.point;
      if(!point)return;
      const [x,y]=xy(point),marker=index===0?'S':index===this.ids.length-1?'D':String(index);
      c.beginPath();c.arc(x,y,Math.max(9,4+marker.length*3),0,Math.PI*2);
      c.fillStyle='#ffe08a';c.fill();c.strokeStyle='#0c0b08';c.lineWidth=2;c.stroke();
      c.fillStyle='#0c0b08';c.font='bold 11px system-ui';c.textAlign='center';c.textBaseline='middle';
      c.fillText(marker,x,y);c.textAlign='start';c.textBaseline='alphabetic';
    });
    if(this.startPoint&&!this.editor.active){const [x,y]=xy(this.startPoint.spawn.slice(1,4));c.fillStyle='#ffe08a';c.beginPath();c.arc(x,y,7,0,Math.PI*2);c.fill();}
    this.editor.draw(c,xy);drawShipStops(c,this.graph.data.mapId,xy,{ships:this.getShips?.()});
    const activeQuest=questMapRoute(this.getQuestRoute?.(),this.graph.data.mapId);
    drawQuestRoute(c,activeQuest,xy);
    drawQuestGivers(c,this.getQuestGivers?.(this.graph.data.mapId),xy,w,h);
    drawTimeTrials(c,this.getTimeTrials?.(),this.graph.data.mapId,xy);
    if(this.selectedRemoval)for(const edge of this.graph.data.edges)if(this.roadRemovalKey(edge)===this.selectedRemoval)drawLine(edge[2],'#ff5b50',4);
    const questLabel=$('planner-quest');if(questLabel){questLabel.hidden=!activeQuest;questLabel.textContent=activeQuest?(activeQuest.preview?'Quest offer: ':'Active quest: ')+activeQuest.title+' · '+(activeQuest.objective?.name??'Destination'):'';}
    this.drawRiders(c,xy,w,h);
    const player=this.getPlayerMarker?.();
    if(player?.mapId===this.graph.data.mapId){
      const [x,y]=xy(player.point);
      drawPlayerArrow(c,x,y,player.color,Math.PI-player.heading);
    }
    c.fillStyle='#d0d9bf';c.font='11px system-ui';c.fillText('N ↑',w-38,24);const metres=100/scale*.9144;c.fillText(metres>=1000?(metres/1000).toFixed(1)+' km':Math.round(metres)+' m',16,h-19);c.strokeStyle='#d0d9bf';c.beginPath();c.moveTo(16,h-12);c.lineTo(116,h-12);c.stroke();
  }
  newRide(){this.startPoint=null;this.pointRequest?.abort();if(!this.pendingRoad)this.recording=null;this.recordingStatus(this.pendingRoad?'Road is not saved yet. Retry the server save.':'');this.editor.cancel();this.plan=null;this.ids=[];this.view=null;this.artwork.suspend();if(this.graph){this.renderStops();this.calculate();}}
  dispose(){this.editor.cancel();this.pointRequest?.abort();this.generation++;window.removeEventListener('resize',this.resize);this.loaded.clear();this.artwork.dispose();}
}
