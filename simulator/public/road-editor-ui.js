import {drawGradientRoad} from './route-grade-colors.js?v=0.1.0-alpha.3-outland';
import {RoadEdits,patchedRoadPlanner,manualRoadPoints,roadDocument} from './road-edits.js?v=0.1.0-alpha.3-outland';
const $=id=>document.getElementById(id);
export class RoadEditorUI{
  constructor(planner){
    this.ui=planner;this.active=false;this.draft=[];this.working=false;
    $('planner-edit').onclick=()=>this.toggle();$('road-finish').onclick=()=>this.finish();$('road-back').onclick=()=>this.back();$('road-cancel').onclick=()=>this.cancel();
    $('road-export').onclick=()=>this.export();$('road-import').onclick=()=>$('road-file').click();
    $('road-file').onchange=async()=>{
      const file=$('road-file').files[0];
      try{
        if(!file||!this.ui.graph)return;
        if(!this.ui.sharedRoads?.token)throw Error('Enable admin rights to import roads on the server.');
        if(file.size>8*1024*1024)throw Error('Road file exceeds 8 MB.');
        this.working=true;this.refresh();
        const result=await this.ui.sharedRoads.importRoads(await file.text());
        this.edits.shared=result.roads;this.edits.removed=result.removed;
        this.rebuild();this.notice('Roads imported on the server for everyone.');
      }catch(error){this.notice(error.message);}finally{this.working=false;this.refresh();$('road-file').value='';}
    };
    $('planner-panel').addEventListener('keydown',e=>{if(!this.active||e.target.matches('input,select,textarea'))return;if(e.code==='Escape'){e.preventDefault();e.stopPropagation();this.cancel();}else if(e.code==='Backspace'){e.preventDefault();this.back();}else if((e.ctrlKey||e.metaKey)&&e.code==='KeyZ'){e.preventDefault();this.back();}});
  }
  loadSnapshot({defaults,roads,removed}){
    this.edits??=new RoadEdits(defaults);
    this.edits.defaults=defaults.roads;
    this.edits.shared=roads;
    this.edits.removed=removed;
  }
  graph(base){return patchedRoadPlanner(base,this.edits.roadsForGraph(base),this.edits.removed);}
  toggle(){if(!this.ui.graph||this.working)return;this.active=!this.active;$('planner-panel').classList.toggle('road-editing',this.active);this.cancel();$('road-editor').hidden=!this.active;$('planner-route-controls').hidden=this.active;$('planner-edit').textContent=this.active?'Done editing':'Edit roads';$('planner-edit').setAttribute('aria-pressed',String(this.active));$('planner-title').textContent=this.active?'Road editor':'Map';this.ui.renderStops();this.refresh();this.ui.draw();}
  notice(message){$('road-status').textContent=message+(this.edits?.warning?' '+this.edits.warning:'');}
  refresh(){if(!this.edits)return;const busy=this.working;$('road-finish').disabled=busy||!this.ui.sharedRoads?.token||this.draft.length<2;$('road-back').disabled=busy||!this.draft.length;$('road-cancel').disabled=busy||!this.draft.length;for(const id of['road-import','road-export'])$(id).disabled=busy||!this.ui.graph;$('planner-continent').disabled=busy;const count=this.ui.graph?this.edits.roadsForGraph(this.ui.graph.data).filter(r=>r.mapId===this.ui.graph.data.mapId).length:0;$('road-count').textContent=count+' saved connection'+(count===1?'':'s');}
  async pick(x,z){if(this.working)return;this.controller?.abort();this.pendingRoad=null;let snap=null;try{snap=this.ui.graph.nearestRoad(x,z,{maxDistance:Math.min(12,16/this.ui.view.scale*.9144)});}catch{}
    const pack=this.ui.assetPack;let point=snap?snap.point:[x,0,z],terrainHeight=false;
    if(!snap&&pack){
      const controller=new AbortController();this.controller=controller;
      try{const height=await pack.groundHeight(x,z,controller.signal);if(controller.signal.aborted||this.ui.assetPack!==pack||this.working)return;if(height===null){this.notice('Choose a point on solid terrain or an existing road.');return;}point=[x,height,z];terrainHeight=true;}
      catch(error){if(!controller.signal.aborted)this.notice(error.message);return;}
    }
    if(this.draft.length&&Math.hypot(point[0]-this.draft.at(-1).point[0],point[2]-this.draft.at(-1).point[2])<.3)return;
    if(this.draft.length>=1000){this.notice('Finish this connection before adding more points.');return;}
    this.draft.push({point:[...point],snapped:!!snap,terrainHeight});this.notice('');this.refresh();this.ui.draw();
  }
  back(){if(this.working)return;this.controller?.abort();this.pendingRoad=null;this.draft.pop();this.notice('');this.refresh();this.ui.draw();}
  cancel(){if(this.working)return;this.pendingRoad=null;this.controller?.abort();this.controller=null;this.working=false;this.draft=[];this.notice('');this.refresh();this.ui.draw();}
  async finish(){
    if(this.working||this.draft.length<2)return;
    if(!this.ui.sharedRoads?.token){this.notice('Enable admin rights to save roads on the server.');return;}
    this.controller?.abort();this.working=true;this.refresh();this.notice('Saving road on the server…');
    try{
      const points=manualRoadPoints(this.draft,{heightAt:(x,z)=>{try{return this.ui.graph.nearestRoad(x,z,{maxDistance:Infinity}).point[1];}catch{return 0;}}});
      const road=this.pendingRoad??={id:'road-'+crypto.randomUUID(),mapId:this.ui.graph.data.mapId,points};
      this.graphWith(road);
      const result=await this.ui.sharedRoads.importRoads(roadDocument([road]));
      this.edits.shared=result.roads;this.edits.removed=result.removed;
      this.draft=[];this.pendingRoad=null;this.rebuild();this.notice('Connection saved on the server for everyone.');
    }catch(error){this.notice('Road is not saved yet. '+error.message+' Retry Add connection.');}
    finally{this.working=false;this.refresh();this.ui.draw();}
  }
  graphWith(road){const base=this.ui.loaded.get(this.ui.graph.data.mapId);return patchedRoadPlanner(base,[...this.edits.roadsForGraph(base),road],this.edits.removed);}
  rebuild(){const ui=this.ui,custom=ui.ids.map(id=>ui.graph.settlements.get(id));ui.graph=this.graph(ui.loaded.get(ui.graph.data.mapId));ui.ids=[];for(const stop of custom){
      if(!stop)break;
      try{
        const id=stop.custom?ui.graph.addPoint(stop.point[0],stop.point[2],{allowOffRoad:!ui.assetPack,fromId:ui.ids.at(-1)}).id:stop.id;
        ui.ids.push(id);
      }catch{break;}
    }ui.loadingNetworks?.clear();ui.renderStops();ui.calculate(false);this.refresh();}
  export(notice=message=>this.notice(message)){if(!this.edits)return;const blob=new Blob([this.edits.export()],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='road-patches.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);notice('Exported a backup of server road repairs to road-patches.json.');}
  draw(c,xy){if(!this.active)return;const line=(points,color,dash=[])=>{c.strokeStyle=color;c.lineWidth=3;c.setLineDash(dash);c.beginPath();points.forEach((p,i)=>{const[x,y]=xy(p);i?c.lineTo(x,y):c.moveTo(x,y);});c.stroke();c.setLineDash([]);};for(const r of this.edits.roadsForGraph(this.ui.graph.data))if(r.mapId===this.ui.graph.data.mapId)line(r.points,'#fb9475');if(this.draft.length){drawGradientRoad(c,this.draft.map(d=>d.point),xy,3,[6,5]);for(const d of this.draft){const[x,y]=xy(d.point);c.beginPath();c.arc(x,y,d.snapped?6:4,0,Math.PI*2);c.fillStyle=d.snapped?'#6fffd0':'#ffbd73';c.fill();c.strokeStyle='#10291f';c.lineWidth=2;c.stroke();}}}
}
