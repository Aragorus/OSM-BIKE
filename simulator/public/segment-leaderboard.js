import {durationText} from './ride-session.js?v=0.1.0-alpha.3-outland';
const metric=(value,unit,digits=0)=>Number.isFinite(value)?value.toFixed(digits)+unit:'—';
export function leaderboardCells(effort,rank){
 const time=Number.isFinite(effort.duration)?durationText(effort.duration):'—';
 const rider=effort.player+(Number.isFinite(effort.rider_weight)?' ('+metric(effort.rider_weight,' kg',Number.isInteger(effort.rider_weight)?0:1)+')':'');
 return [String(rank),rider,time,metric(effort.average_power,' W'),metric(effort.average_heart_rate,' bpm')];
}
export function completionDescription(result){
 return metric(result.distance/1000,' km',2)+' · Avg. gradient '+metric(result.averageGradient,'%',1);
}
export function renderSegmentLeaderboard(result,rows=[],status=''){
 const panel=document.getElementById('segment-leaderboard');if(!panel)return;
 panel.hidden=false;
 document.getElementById('segment-leaderboard-name').textContent=result.name;
 document.getElementById('segment-leaderboard-details').textContent=completionDescription(result);
 document.getElementById('segment-leaderboard-status').textContent=status;
 const body=document.getElementById('segment-leaderboard-rows');body.replaceChildren();
 rows.slice(0,10).forEach((effort,index)=>{
  const row=document.createElement('tr');for(const value of leaderboardCells(effort,index+1)){const cell=document.createElement('td');cell.textContent=value;row.append(cell);}body.append(row);
 });
}
