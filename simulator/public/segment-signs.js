import {raceMarkerPlacement,RACE_MARKER_FILE} from './race-venue.js?v=0.1.0-alpha.3-outland';
import {prepareSegment} from './segment-tracker.js?v=0.1.0-alpha.3-outland';

export class SegmentSigns{
  constructor(origin){this.origin=origin;this.definitions=[];this.last=-Infinity;this.signature='';}
  setMap(mapId,catalog){
    this.dispose();
    this.definitions=(catalog?.segments||[]).filter(segment=>segment.mapId===mapId&&segment.trial).map(prepareSegment);
    this.last=-Infinity;
  }
  update(now,position,ground,objects){
    const definition=objects?.manifest?.models[RACE_MARKER_FILE];
    if(!definition||now-this.last<1000)return;
    this.last=now;
    this.objects=objects;
    const placements=[];
    for(const segment of this.definitions){
      for(const finish of segment.trial.lap?[false]:[false,true]){
        const [x,y,z]=finish?segment.points.at(-1):segment.points[0];
        const localX=x-this.origin.x,localZ=z-this.origin.z;
        if(Math.hypot(position.x-localX,position.z-localZ)>240)continue;
        const height=ground(localX,localZ,y);
        if(!Number.isFinite(height))continue;
        const [dx,dz]=finish?segment.finishDirection:segment.startDirection;
        const heading=Math.atan2(-dx,-dz);
        const placement=raceMarkerPlacement({finishLine:{x,z,height,heading}},definition);
        placements.push({...placement,id:'trial/'+segment.id+(finish?'/finish':'/start')});
      }
    }
    const signature=JSON.stringify(placements);
    if(signature===this.signature)return;
    this.signature=signature;
    objects.setTrialMarkers(placements);
  }
  dispose(){
    if(this.signature)this.objects?.setTrialMarkers([]);
    this.definitions=[];
    this.signature='';
  }
}
