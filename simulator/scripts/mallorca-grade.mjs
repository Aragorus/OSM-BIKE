// Connect the mapped ascent in travel order so road cuts, cliffs and the two
// levels at Nus de sa Corbata don't introduce steps at OSM way boundaries.
const climb=[24286447,453466723,823833114,823833115,667742889,667742888,884667778,884667779,25073138,453466724,25073139,1306219884,155825296,155825310,155821902];
export function gradeClimb(roads,elevation,local,M){
 const byId=new Map(roads.map(r=>[r.id,r]));
 const chain=[];
 for(const id of climb){
  const road=byId.get(id);
  if(!road)throw Error('Missing Sa Calobra way '+id);
  const pts=road.points;
  const last=chain.at(-1)?.p;
  const gap=p=>Math.hypot(p[0]-last[0],p[1]-last[1]);
  if(last&&gap(pts.at(-1))<gap(pts[0]))pts.reverse();
  if(last&&gap(pts[0])>.1)throw Error('Disconnected climb '+id);
  road.stations=[];
  for(const p of pts){
   const prev=chain.at(-1);
   const length=prev?Math.hypot(p[0]-prev.p[0],p[1]-prev.p[1]):0;
   if(!prev||length>.001)chain.push({p,h:elevation.sample(...p),s:(prev?.s??0)+length});
   road.stations.push(chain.at(-1));
  }
 }
 const bridge=byId.get(25073139).stations;
 const mid=(bridge[0].s+bridge.at(-1).s)/2;
 const along=(x,a,b)=>Math.max(0,Math.min(1,(x-a)/(b-a)));
 // Use the surveyed saddle elevation as a local anchor for the DEM ridge.
 const pass=byId.get(155825296).stations.filter(q=>q.s<10400).reduce((a,q)=>a.h>q.h?a:q);
 for(const q of chain){
  let sum=0,w=0;
  for(const r of chain){
   const d=Math.abs(q.s-r.s);
   if(d>105)continue;
   const f=Math.exp(-.5*(d/32)**2);
   sum+=f*r.h;w+=f;
  }
  const fade=Math.min(along(q.s,0,320),along(chain.at(-1).s-q.s,0,260));
  const correction=(pass.h-682)*Math.min(along(q.s,0,pass.s),along(chain.at(-1).s-q.s,0,chain.at(-1).s-pass.s));
  q.correction=correction;
  q.y=q.h+(sum/w-q.h)*fade-correction;
 }
 const pivot=bridge[0].y;
 for(const q of chain){
  const d=q.s-mid;
  const blend=Math.min(along(d,-330,-180),along(d,130,38));
  q.y+=blend*(pivot+3+d*.057-q.y);
 }
 for(const list of [chain,[...chain].reverse()]){
  for(let i=1;i<list.length;i++){
   const q=list[i],a=list[i-1],limit=Math.abs(q.s-a.s)*.16;
   q.y=Math.max(a.y-limit,Math.min(a.y+limit,q.y));
  }
 }
 const deck=chain.filter(q=>Math.abs(q.s-mid)<41).map(q=>{
  const [u,v]=local(q.p);
  return [-u*M,-v*M,q.y,q.s-mid];
 });
 for(const id of climb){
  const road=byId.get(id);
  road.profile=road.stations.map(q=>q.y);
  road.chainage=road.stations.map(q=>q.s);
 }
 // Carry the local height correction onto neighbouring slopes.
 const bins=new Map(),key=(x,y)=>Math.floor(x/200)*100000+Math.floor(y/200);
 for(const q of chain.filter((_,i)=>i%5===0)){
  const [x,y]=q.p;
  for(let i=-4;i<=4;i++)for(let j=-4;j<=4;j++){
   const k=key(x+i*200,y+j*200);
   if(!bins.has(k))bins.set(k,[]);
   bins.get(k).push(q);
  }
 }
 const correct=(x,y,h)=>{
  const candidates=bins.get(key(x,y));
  if(!candidates)return h;
  let weighted=0,total=0,nearest=Infinity;
  for(const q of candidates){
   const d=(q.p[0]-x)**2+(q.p[1]-y)**2;
   if(d>640000)continue;
   const w=1/(2500+d)**2;
   nearest=Math.min(nearest,d);weighted+=w*q.correction;total+=w;
  }
  const t=along(800-Math.sqrt(nearest),0,650);
  return total?h-weighted/total*t*t*(3-2*t):h;
 };
 return {deck,correct};
}
