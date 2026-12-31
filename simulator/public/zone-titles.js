export function parentZone(areaId,areas){
  let zone=areas?.[areaId];
  let id=Number(areaId);
  if(!zone)return null;
  for(let i=0;i<8;i++){
    const parent=areas[zone.parent];
    if(!parent||parent.map!==zone.map||parent===zone)break;
    id=Number(zone.parent);zone=parent;
  }
  return zone.id===undefined?{...zone,id}:zone;
}

export class ZoneTitles{
  constructor(){this.reset();}
  reset(){this.current=null;this.pending=null;this.changedAt=0;this.until=0;this.title='';this.lastShown=new Map();}
  update(now,zone){
    if(!zone)this.pending=null;
    if(zone&&(!this.pending||zone.id!==this.pending.id)){
      this.pending=zone;
      this.changedAt=now;
    }
    if(zone&&this.pending.id!==this.current?.id&&now-this.changedAt>=700){
      this.current=this.pending;
      if(now-(this.lastShown.get(zone.id)??-Infinity)>=20000){
        this.lastShown.set(zone.id,now);
        this.until=now+3800;
        this.title=zone.name;
      }
    }
    return now<this.until?this.title:'';
  }
}
