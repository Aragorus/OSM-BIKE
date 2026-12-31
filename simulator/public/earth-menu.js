import L from './vendor/leaflet.js';
import {CyclingDraft,MAX_WAYPOINTS,routingProfiles} from './earth-router.js?v=river3';
import {osmTiles} from './earth-navigation.js?v=ortho2';
import {proj4} from './vendor/geo.js';
import {readGPX,validatePoint,distance} from './earth-track.js?v=router1';
import {METRES_PER_WORLD_UNIT as M} from './units.js';
import {SavedCyclingPlans,RouteMenuPreferences,plannedRouteGPX} from './saved-cycling-plans.js?v=route-library1';

const $=id=>document.getElementById(id);
export const EUROPE_MAP_BOUNDS=[[34,-25],[72,50]];
const places=[[39.8473,2.7989],[46.419,11.675]];
const brouterCredit='Routing by <a href="https://brouter.de/" target="_blank" rel="noopener">BRouter</a>';
const coordsText=p=>p.slice(0,2).map(n=>n.toFixed(5)).join(', ');
export function geolocate(map){
  if(map.frame)return Object.assign((x,z)=>map.frame.inverse(x*M,z*M),{project:ll=>map.frame.project(ll)});
  const {projection,easting,northing}=map.source;
  const transform=proj4('EPSG:4326',projection);
  return Object.assign((x,z)=>transform.inverse([easting-x*M,northing+z*M]).reverse(),{
    project:ll=>{const [e,n]=transform.forward([ll[1],ll[0]]);return [easting-e,n-northing];}
  });
}

export class EarthMenu{
  constructor(options){
    this.options=options;this.draft=new CyclingDraft(options.router);this.saved=new SavedCyclingPlans();this.menuPreferences=new RouteMenuPreferences();this.planning=false;
    const upload=$('gpx-file'),review=$('gpx-review'),result=$('gpx-result'),choice=$('track-choice');
    $('join-planner').onclick=$('routes-planner').onclick=()=>this.open();
    $('close-planner').onclick=()=>this.close();
    $('ride-alps').onclick=()=>this.start({preset:'dolomites'});
    $('view-130').onclick=$('ride-130').onclick=async e=>{
      const button=e.currentTarget;
      button.disabled=true;
      try{
        const r=await fetch('./data/mallorca/130.gpx');
        if(!r.ok)throw Error('Missing local track');
        const [track]=readGPX(await r.text(),'Mallorca 130.gpx');
        if($('routes-panel').hidden)return;
        if(button.id==='view-130')this.open(track);
        else this.start(track);
      }catch{result.textContent='Unable to open the Mallorca 130 track.';}
      finally{button.disabled=false;}
    };
    $('delete-130').onclick=()=>this.removePreset('mallorca','Mallorca 130');
    $('delete-alps').onclick=()=>this.removePreset('dolomites','Great Dolomites Road');
    $('restore-preset-routes').onclick=()=>{try{this.menuPreferences.restore('preset:');this.refreshRouteMenu();}catch(e){this.catalogMessage(e.message);}};
    this.storageChanged=e=>{if(e.key==='wowbike-saved-cycling-plans-v1'||e.key==='wowbike-route-menu-v1'||e.key===null){this.refreshRouteMenu();if(this.visible)this.refreshSaved();}};
    window.addEventListener('storage',this.storageChanged);
    $('choose-gpx').onclick=()=>upload.click();
    upload.onchange=async()=>{
      const file=upload.files[0];if(!file)return;
      upload.value='';review.hidden=true;result.textContent='';
      try{
        if(file.size>32*1024*1024)throw Error('Choose a GPX file smaller than 32 MB.');
        const tracks=readGPX(await file.text(),file.name);
        choice.replaceChildren(...tracks.map((t,i)=>new Option(t.title+' · '+(t.metres/1000).toFixed(2)+' km',String(i))));
        const current=()=>tracks[+choice.value];
        $('review-gpx').onclick=()=>this.open(current());
        $('ride-gpx').onclick=()=>this.start(current());
        $('gpx-save-name').value=current().title;
        choice.onchange=()=>$('gpx-save-name').value=current().title;
        $('save-gpx').onclick=()=>{
          try{const entry=this.saved.saveTrack(current(),$('gpx-save-name').value||current().title);result.textContent='Saved "'+entry.title+'" in Routes.';this.refreshRouteMenu();}
          catch(error){result.textContent=error.message;}
        };

        review.hidden=false;choice.focus();
      }catch(e){result.textContent=e.message;}
    };
    $('earth-mallorca').onclick=()=>this.move(places[0],13);
    $('earth-dolomites').onclick=()=>this.move(places[1],13);
    $('earth-search').onsubmit=e=>{
      e.preventDefault();
      try{
        const a=$('earth-coords').value.trim().split(/[,;\s]+/);
        if(a.length!==2||a.some(s=>!s))throw Error('Enter latitude and longitude, for example 39.8473, 2.7989.');
        const ll=validatePoint(...a.map(Number));
        this.move(ll,16);this.pick(ll);
      }catch(error){$('earth-message').textContent=error.message;}
    };
    $('earth-start').onclick=()=>{
      if(this.planning){
        const result=this.draft.result;
        if(!result)return;
        if(this.options.joined()){
          try{
            const p=this.options.position();
            if(!p||distance(p,result.coords[0])>125)throw Error('You have moved away from the planned start. Clear the route and plan from your current position.');
            if(this.options.follow?.(result)!==false)this.close(false);
          }catch(error){this.routeMessage(error.message);}
        }else this.start(result);
      }else if(this.selection)this.start(this.selection);
    };
    $('earth-plan').onclick=()=>this.planMode(!this.planning);
    $('earth-preference').onchange=e=>{this.draft.preference(e.target.value);this.renderPlan();};
    $('earth-undo').onclick=()=>{if(this.draft.points.length>(this.options.joined()?1:0)){this.draft.undo();this.renderPlan();}};
    $('earth-clear').onclick=()=>{this.draft.reset(this.options.joined()?this.options.position():null);this.renderPlan();};
    $('earth-calculate').onclick=()=>this.calculateRoute();
    $('earth-save-plan').onclick=()=>this.savePlan();
    $('earth-export-plan').onclick=()=>this.exportPlan();
    $('earth-load-plan').onclick=()=>this.loadPlan();
    $('earth-delete-plan').onclick=()=>this.deletePlan();
    $('earth-saved-plans').onchange=()=>this.savedButtons();
    $('planner-panel').addEventListener('keydown',e=>{
      if(e.key!=='Tab')return;
      const list=[...$('planner-panel').querySelectorAll('button:enabled,input:enabled,select:enabled,a[href],[tabindex="0"]')].filter(n=>n.offsetParent);
      const first=list[0],last=list.at(-1);
      if(e.shiftKey&&e.target===first){e.preventDefault();last.focus();}
      if(!e.shiftKey&&e.target===last){e.preventDefault();first.focus();}
    });
  }
  catalogMessage(text){$('saved-routes-status').textContent=text;}
  removePreset(key,title){
    if(!confirm('Remove "'+title+'" from your Routes menu? You can restore the built-in tours later.'))return;
    try{this.menuPreferences.hide('preset:'+key);this.refreshRouteMenu();this.catalogMessage('Removed '+title+' from this device.');}
    catch(error){this.catalogMessage('Could not update your Routes menu: '+error.message);}
  }
  refreshRouteMenu(){
    try{
      const hidden=this.menuPreferences.hidden(),entries=this.saved.list(),list=$('saved-route-list');
      $('preset-mallorca').hidden=hidden.has('preset:mallorca');
      $('preset-dolomites').hidden=hidden.has('preset:dolomites');
      $('restore-preset-routes').hidden=!([...hidden].some(id=>id.startsWith('preset:')));
      const riding=this.options.joined();
      $('ride-130').disabled=$('ride-alps').disabled=$('ride-gpx').disabled=riding;
      list.replaceChildren();
      if(!entries.length){const empty=document.createElement('p');empty.textContent='No saved routes yet. Plan a ride or save an uploaded GPX.';list.append(empty);return;}
      for(const saved of entries){
        const row=document.createElement('div'),info=document.createElement('div'),name=document.createElement('h3'),description=document.createElement('span'),actions=document.createElement('div');
        row.className='ride-option';actions.className='route-choices';name.textContent=saved.title;
        description.textContent=Number.isFinite(saved.metres)?(saved.metres/1000).toFixed(2)+' km · '+({gpx:'GPX track',recording:'Recorded ride',legacy:'Recorded ride'}[saved.kind]??'Planned route'):'Saved route';
        info.append(name,description);
        const button=(label,handler,disabled=false)=>{
          const b=document.createElement('button');b.type='button';b.textContent=label;b.disabled=disabled;b.setAttribute('aria-label',label+' '+saved.title);b.onclick=()=>{
            try{const result=handler();if(result?.catch)result.catch(e=>this.catalogMessage(e.message));}catch(e){this.catalogMessage(e.message);}
          };actions.append(b);return b;
        };
        if(saved.kind!=='legacy')button('Map',()=>this.open(this.saved.load(saved.id)));
        const ride=button('Ride',()=>{const route=this.saved.load(saved.id);if(route.kind==='legacy')return this.options.playLegacy?.(route);this.start(route);},riding);
        if(riding)ride.title='End your current ride first.';
        if(saved.kind==='legacy'&&this.options.shareLegacy)button('Share',async()=>{if(!confirm('Share "'+saved.title+'" with other riders on the server?'))return;await this.options.shareLegacy(this.saved.load(saved.id));this.catalogMessage('Shared '+saved.title+'.');});
        button('Delete',()=>{if(!confirm('Delete "'+saved.title+'" from this device?'))return;this.saved.remove(saved.id);this.refreshRouteMenu();this.refreshSaved();this.catalogMessage('Deleted '+saved.title+'.');});
        row.append(info,actions);list.append(row);
      }
    }catch(error){this.catalogMessage('Saved routes unavailable: '+error.message);}
  }
  start(request){
    if(this.options.joined())return;
    if(this.visible)this.close(false);
    this.options.start(request);
  }
  planMode(enable,restoreLine=true){
    this.planning=enable;
    $('earth-route-name').value='';
    $('earth-plan').setAttribute('aria-pressed',String(enable));
    $('earth-plan').textContent=enable?'Exit route planner':'Plan route';
    $('earth-plan-tools').hidden=!enable;
    this.map.invalidateSize();
    if(enable){
      const start=this.options.joined()?this.options.position():this.selection?.coords?.[0];
      this.marker?.remove();this.selection=null;
      this.draft.reset(start);
      this.line?.remove();
      this.credit(false);this.renderPlan();
    }else{
      this.draft.reset();this.waypointLayer?.clearLayers();this.plannedLine?.remove();
      this.credit(restoreLine&&this.options.routingProvider?.()==='BRouter');
      $('earth-start').hidden=this.options.joined();
      $('earth-start').disabled=true;$('earth-start').textContent='Start ride';
      $('earth-place').textContent=this.options.joined()?'Current ride':'Choose your start';
      $('earth-message').textContent=this.options.joined()?'Plan a route from your current position.':'Click a road or enter coordinates.';
      if(restoreLine&&this.options.joined()){
        const route=this.options.route();
        if(route?.length){this.line?.remove();this.line=L.polyline(route,{weight:4,color:'#aa321c'}).addTo(this.map);}
      }
    }
  }
  credit(enable){
    if(Boolean(this.routeCredit)===Boolean(enable))return;
    this.routeCredit=Boolean(enable);
    if(enable)this.map.attributionControl.addAttribution(brouterCredit);
    else this.map.attributionControl.removeAttribution(brouterCredit);
  }
  routeMessage(text){$('earth-message').textContent=text;}
  renderPlan(message){
    if(!this.planning)return;
    const {points,result,mode,controller}=this.draft,riding=this.options.joined();
    this.waypointLayer??=L.layerGroup().addTo(this.map);this.waypointLayer.clearLayers();
    points.forEach((p,i)=>{
      const marker=L.marker(p,{title:'Waypoint '+(i+1),keyboard:false,interactive:false,icon:L.divIcon({
        className:'earth-waypoint',html:String(i+1),iconSize:[25,25],iconAnchor:[12,12]})});
      this.waypointLayer.addLayer(marker);
    });
    this.plannedLine?.remove();this.plannedLine=null;
    if(result){
      this.plannedLine=L.polyline(result.coords.map(p=>p.slice(0,2)),{weight:5,color:'#206fb4',opacity:.93}).addTo(this.map);
      this.credit(true);
    }else this.credit(false);
    $('earth-undo').disabled=points.length<=(riding?1:0);
    $('earth-clear').disabled=points.length<=(riding?1:0);
    $('earth-calculate').disabled=!!controller||points.length<2;
    $('earth-calculate').textContent=controller?'Calculating...':'Calculate route';
    $('earth-plan-save-tools').hidden=!result||!!controller;
    $('earth-start').hidden=false;$('earth-start').disabled=!result||!!controller;
    $('earth-start').textContent=riding?'Follow route':'Ride route';
    $('earth-place').textContent=result?(result.metres/1000).toFixed(2)+' km | '+routingProfiles[mode].label:
      points.length+' / '+MAX_WAYPOINTS+' waypoints';
    this.routeMessage(message??(controller?'Calculating a cycling route...':result?'Route ready. Save it, export GPX, or start riding.':
      points.length<2?'Click the map to add '+(points.length?'another waypoint.':'your start.'):'Add more waypoints or calculate the route. Coordinates are sent to BRouter when calculating.'));
  }
  savedButtons(){
    const available=!!$('earth-saved-plans').value;
    $('earth-load-plan').disabled=!available;$('earth-delete-plan').disabled=!available;
  }
  refreshSaved(selected=$('earth-saved-plans').value){
    const select=$('earth-saved-plans');
    try{
      const plans=this.saved.list().filter(p=>!p.kind||p.kind==='planned');
      select.replaceChildren(new Option(plans.length?'Choose saved route':'No saved routes',''),...plans.map(p=>new Option(p.title+' — '+(p.metres/1000).toFixed(2)+' km',p.id)));
      if(plans.some(p=>p.id===selected))select.value=selected;
    }catch{select.replaceChildren(new Option('Saved routes unavailable',''));}
    this.savedButtons();
  }
  savePlan(){
    if(!this.draft.result)return;
    try{
      const saved=this.saved.save(this.draft.result,this.draft.points,this.draft.mode,$('earth-route-name').value||this.draft.result.title);
      $('earth-route-name').value=saved.title;this.draft.result={...this.draft.result,title:saved.title};
      this.refreshSaved(saved.id);this.refreshRouteMenu();this.routeMessage('Saved “'+saved.title+'” on this device. You can ride it again from the Routes menu.');
    }catch(e){this.routeMessage(e.message);}
  }
  loadPlan(){
    try{
      const plan=this.saved.load($('earth-saved-plans').value);
      if(!this.planning)this.planMode(true);
      this.draft.restore(plan);$('earth-preference').value=plan.preference;$('earth-route-name').value=plan.title;
      this.renderPlan('Loaded “'+plan.title+'”. No new routing request is needed.');
      this.map.fitBounds(this.plannedLine.getBounds(),{padding:[38,38],maxZoom:17,animate:false});
    }catch(e){this.routeMessage(e.message);}
  }
  deletePlan(){
    try{
      const plan=this.saved.load($('earth-saved-plans').value);
      if(!confirm('Delete the saved route “'+plan.title+'” from this device?'))return;
      this.saved.remove(plan.id);this.refreshSaved();this.refreshRouteMenu();this.routeMessage('Saved route deleted.');
    }catch(e){this.routeMessage(e.message);}
  }
  exportPlan(){
    if(!this.draft.result)return;
    try{
      const title=$('earth-route-name').value.trim()||this.draft.result.title;
      const blob=new Blob([plannedRouteGPX(this.draft.result,title)],{type:'application/gpx+xml'});
      const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;
      a.download=(title.replace(/[<>:"/\\|?*\x00-\x1f]/g,'-').slice(0,70)||'planned-ride')+'.gpx';
      a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
      this.routeMessage('GPX exported. Open it again with the existing GPX import.');
    }catch(e){this.routeMessage(e.message);}
  }
  async calculateRoute(){
    if(!this.planning||this.draft.controller||this.draft.points.length<2)return;
    const revision=this.draft.revision;
    try{
      const pending=this.draft.calculate();this.renderPlan();
      const result=await pending;
      if(this.visible&&this.planning&&revision===this.draft.revision){
        this.renderPlan();
        if(result)this.map.fitBounds(this.plannedLine.getBounds(),{padding:[38,38],maxZoom:17,animate:false});
      }
    }catch(error){if(this.visible&&this.planning&&revision===this.draft.revision)this.renderPlan(error.message);}
  }
  move(ll,zoom){
    if(ll)this.map.setView(ll,zoom,{animate:false});
    else this.map.fitBounds(EUROPE_MAP_BOUNDS,{padding:[16,16],maxZoom:5,animate:false});
    if(this.planning)return;
    this.marker?.remove();this.selection=null;
    $('earth-coords').value='';$('earth-start').disabled=true;
    $('earth-place').textContent='Choose your start';
    $('earth-message').textContent='Click a road or enter coordinates. Starts snap to nearby mapped roads within 125 m.';
  }
  pick(ll){
    if(this.planning){
      try{this.draft.add(ll);$('earth-coords').value=coordsText(ll);this.renderPlan();}
      catch(error){this.routeMessage(error.message);}
      return;
    }
    if(this.options.joined())return;
    if(Math.abs(ll[0])>85){$('earth-message').textContent='Select a point between 85° south and 85° north.';return;}
    if(this.preview){
      let index=0,best=Infinity;
      const {coords}=this.preview;
      for(let i=0;i<coords.length-1;i++){
        const d=distance(coords[i],ll);
        if(d<best){best=d;index=i;}
      }
      ll=coords[index];this.selection={...this.preview,index};
    }else this.selection={title:'Free ride',coords:[ll]};
    this.marker?.remove();
    this.marker=L.marker(ll.slice(0,2),{title:'Selected start',icon:L.divIcon({className:'',html:'<span class="earth-pin"></span>',iconSize:[23,23],iconAnchor:[11,27]})}).addTo(this.map);
    $('earth-coords').value=coordsText(ll);
    $('earth-place').textContent=this.preview?.title||coordsText(ll);
    $('earth-message').textContent=this.preview?'Click along the track to move your starting point.':'Start on the nearest mapped road within 125 m, otherwise at the pin.';
    $('earth-start').disabled=false;
  }
  open(track=null){
    if(this.visible)return;
    this.previous=document.activeElement;this.fromRoutes=!$('routes-panel').hidden;
    this.options.onOpen();this.visible=true;this.preview=track;
    $('planner-panel').hidden=false;
    if(!this.map){
      this.map=L.map('earth-map',{minZoom:2,maxZoom:19,worldCopyJump:true,attributionControl:true});
      this.map.attributionControl.setPrefix(false);
      L.tileLayer(osmTiles,{
        maxZoom:19,crossOrigin:'anonymous',referrerPolicy:'strict-origin-when-cross-origin',
        attribution:'© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>'
      }).addTo(this.map);
      this.map.on('click',e=>{const p=e.latlng.wrap();this.pick([p.lat,p.lng]);});
      L.control.scale({imperial:false}).addTo(this.map);
    }
    this.map.invalidateSize();
    this.planMode(false,false);this.refreshSaved();
    this.line?.remove();this.rider?.remove();this.move(null);
    const riding=this.options.joined();
    $('earth-search').hidden=!!track||riding;
    $('earth-router').hidden=!!track||(riding&&!this.options.position());
    $('earth-start').textContent='Start ride';
    $('earth-start').hidden=riding;
    this.map.invalidateSize();
    if(track){
      this.credit(track.routingProvider==='BRouter');
      this.line=L.polyline(track.coords.map(p=>p.slice(0,2)),{weight:4,color:'#a02b18'}).addTo(this.map);
      this.map.fitBounds(this.line.getBounds(),{padding:[32,32],maxZoom:17,animate:false});
      this.pick(track.coords[0]);
    }else if(riding){
      const p=this.options.position(),route=this.options.route();
      if(route?.length)this.line=L.polyline(route,{weight:4,color:'#aa321c'}).addTo(this.map);
      this.credit(this.options.routingProvider?.()==='BRouter');
      if(p){
        this.map.setView(p,15,{animate:false});
        this.rider=L.circleMarker(p,{radius:8,color:'white',fillColor:'#195079',fillOpacity:1}).addTo(this.map);
      }
      $('earth-place').textContent='Current ride';
      $('earth-message').textContent='Plan a cycling route from your current position.';
    }
    $('close-planner').focus();
  }
  draw(){
    if(!this.visible||!this.rider||!this.options.joined())return;
    const p=this.options.position();if(p)this.rider.setLatLng(p);
  }
  close(restore=true){
    if(this.map)this.planMode(false,false);
    this.visible=false;$('planner-panel').hidden=true;
    this.preview=this.selection=null;
    if(restore&&this.fromRoutes){$('routes-panel').hidden=false;this.refreshRouteMenu();}
    if(restore)this.previous?.focus();
  }
  dispose(){window.removeEventListener('storage',this.storageChanged);this.draft.reset();this.map?.remove();}
}
