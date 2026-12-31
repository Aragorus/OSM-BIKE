import {ShapeUtils,Vector2} from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
const area=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
const key=p=>p[0]+'/'+p[1];

// Connect nested outlines for convex tower caps. Preserve the actual eaves,
// including polygonal turrets. Reject concavities and any interior courts.
function cap(h,field,eave){
  const ring=h.p,n=ring.length;
  if(h.holes?.length||n>96)return;
  let winding=0;
  for(let i=0;i<n;i++){
    const a=area(ring[i],ring[(i+1)%n],ring[(i+2)%n]);
    if(Math.abs(a)<1e-6)continue;
    if(winding&&winding!==Math.sign(a))return;
    winding=Math.sign(a);
  }
  if(!winding)return;
  const centre=[0,1].map(k=>ring.reduce((s,p)=>s+p[k],0)/n);
  const profile=field.shape==='onion'?[[1,0],[1.04,.17],[.96,.4],[.72,.59],[.35,.76],[.105,.91],[0,1]]:
    field.shape==='dome'?Array.from({length:9},(_,i)=>[Math.cos(i*Math.PI/16),Math.sin(i*Math.PI/16)]):[[1,0],[0,1]];
  const roof=[];
  const point=([x,z],[scale,t])=>[centre[0]+(x-centre[0])*scale,centre[1]+(z-centre[1])*scale,eave+field.rise*t];
  let prev=ring.map(p=>point(p,profile[0]));
  for(let j=1;j<profile.length;j++){
    const next=ring.map(p=>point(p,profile[j]));
    for(let i=0;i<n;i++){
      const k=(i+1)%n;
      roof.push([prev[i],prev[k],next[i]]);
      if(j<profile.length-1)roof.push([prev[k],next[k],next[i]]);
    }
    prev=next;
  }
  if(winding<0)for(const t of roof)t.reverse();
  return {roof,gables:[]};
}
function mansard(tri,cut){
  // Clip each sloping face at the break in pitch.
  const sides=[[],[]];
  for(let i=0;i<3;i++){
    const a=tri[i],b=tri[(i+1)%3],u=a[2]-cut,v=b[2]-cut;
    if(u<=0)sides[0].push(a);
    if(u>=0)sides[1].push(a);
    if(u*v<0){
      const f=u/(u-v),p=[a[0]+f*(b[0]-a[0]),a[1]+f*(b[1]-a[1]),cut];
      for(const row of sides)row.push(p);
    }
  }
  return sides.flatMap(row=>row.slice(2).map((p,i)=>[row[0],row[i+1],p]));
}
export function structuredRoof(h,field,eave){
  if(!(field.rise>0))return;
  if(['dome','onion','pyramidal'].includes(field.shape)&&!h.holes?.length)return cap(h,field,eave);
  const plan=h.roofPlan;
  if(!plan?.faces?.length)return;
  const {faces,run}=plan,roof=[],gables=[],ends=new Map();
  if(field.shape==='gabled'){
    // A terminal triangular hip becomes a gable by extending the ridge to
    // the eave midpoint. Keep junctions shared by multiple hips intact.
    for(const face of faces){
      if(face.length!==3)continue;
      const high=face.filter(p=>p[2]>.001);
      if(high.length!==1)continue;
      const tip=high[0],a=face[(face.indexOf(tip)+1)%3],b=face[(face.indexOf(tip)+2)%3];
      const id=key(tip);
      ends.set(id,ends.has(id)?null:{face,a,b,tip:[(a[0]+b[0])*.5,(a[1]+b[1])*.5,tip[2]]});
    }
  }
  const position=p=>{
    const v=p[2]/run;
    const factor=field.shape==='mansard'?v<.35?v*2.1:.735+(v-.35)*(.265/.65):v;
    return [p[0],p[1],eave+field.rise*factor];
  };
  const skipped=new Set();
  for(const end of ends.values())if(end){
    skipped.add(end.face);gables.push([end.a,end.b,end.tip].map(position));
  }
  let projected=0,target=0;
  for(const face of faces){
    target+=Math.abs(ShapeUtils.area(face.map(([x,z])=>new Vector2(x,z))));
    if(skipped.has(face))continue;
    const pts=face.map(p=>ends.get(key(p))?.tip??p);
    const indices=ShapeUtils.triangulateShape(pts.map(([x,z])=>new Vector2(x,z)),[]);
    for(const ix of indices){
      const tri=ix.map(i=>pts[i]);
      projected+=Math.abs(area(...tri))*.5;
      for(const t of field.shape==='mansard'?mansard(tri,run*.35):[tri])roof.push(t.map(position));
    }
  }
  if(!roof.length||Math.abs(projected-target)>Math.max(.03,target*.0001))return;
  return {roof,gables};
}
