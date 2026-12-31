// ProcThreeTree 2.26.0 src/nature/clipped.js: its rounded shell and leafCarpet
// are adapted to deform along OSM barrier centre lines. Instead of thousands
// of individual leaves on each 2 m hedge module, use the native overlapping
// leaf material at real-world scale. The full opaque shell casts shadows.
import * as T from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {METRES_PER_WORLD_UNIT as M} from './units.js';
import {treegenHedgeAtlas} from './proctree-ground-atlases.js';
const clamp=T.MathUtils.clamp;
const key=p=>Math.round(p[0]*1000)+'/'+Math.round(p[1]*1000);
const wave=(x,z)=>Math.sin(x*1.83+z*.91)*.54+Math.sin(z*1.53-x*.72)*.46;
export function hedgeProfile(meta={},height=0,urban=false){
 meta??={};const tag=String(meta.hedgeType??'').toLowerCase(),species=String(meta.species??'');
 const wild=/wild|natural|untrimmed|bank|hedgerow/.test(tag)||(!/trimmed|clipped|formal|topiary|managed/.test(tag)&&!urban);
 const tall=clamp(height|| (wild?1.8:1.55),.15,12)/M,wide=clamp(meta.width|| (wild?1.5:1.05),.10,8)/M;
 const tone=meta.colour||(/yew|taxus|conifer|thuja|cedar|cypress|needle/i.test(species+' '+meta.leafType)?'#627f45':wild?'#78944e':'#799d51');
 return {wild,tall,wide,tone};
}
// Miter the two neighbouring shell sections on each actual shared vertex.
// A gate or tile end is left open in the centre-line topology and capped.
function endpointNormal(segment,at,joins){
 const p=at===0?segment.a:segment.c,other=joins.get(key(p));
 const base=segment.normal;
 if(other?.length!==2)return {offset:base,cap:true};
 const neighbor=other.find(s=>s!==segment);
 const p0=segment.profile,p1=neighbor?.profile;
 if(!p1||p0.wild!==p1.wild||Math.abs(p0.wide-p1.wide)>.01||Math.abs(p0.tall-p1.tall)>.01)return {offset:base,cap:true};
 const n=neighbor.normal;
 const next=base[0]*n[0]+base[1]*n[1]<0?[-n[0],-n[1]]:n;
 const m=[base[0]+next[0],base[1]+next[1]],l=Math.hypot(...m)||1;m[0]/=l;m[1]/=l;
 const factor=1/Math.max(.5,m[0]*base[0]+m[1]*base[1]);
 return {offset:m.map(x=>x*factor),cap:false};
}
function ring(profile,p,normal,ground){
 const {wide,tall,wild}=profile,half=wide*.5,variation=wave(p[0],p[1]),h=tall*(1+variation*(wild?.075:.013)),w=half*(1+variation*(wild?.08:.012));
 // The native clipped hedge has a rounded crown, with radius 0.055 at
 // height 0.96. Widen it for untrimmed hedgerows. Keep the lower shell buried.
 const radius=Math.min(w*.8,h*(wild?.28:.055/.96)),section=[[-w,-.15/M],[-w,h-radius]];
 for(let i=1;i<=3;i++){const a=Math.PI-i*Math.PI/6;section.push([-w+radius+radius*Math.cos(a),h-radius+radius*Math.sin(a)]);}
 section.push([w-radius,h]);
 for(let i=1;i<=3;i++){const a=Math.PI/2-i*Math.PI/6;section.push([w-radius+radius*Math.cos(a),h-radius+radius*Math.sin(a)]);}
 section.push([w,-.15/M]);
 return section.map(([offset,y])=>{const x=p[0]+normal[0]*offset,z=p[1]+normal[1]*offset;let elevation=p[2]+y;if(y<0){const base=ground(x,z);if(Number.isFinite(base))elevation=Math.min(elevation,base+y);}return [x,elevation,z];});
}
export function buildTreeGenHedges(root,sections,grid,height,urbanAt=()=>false){
 const segments=[],joins=new Map(),found=new Set();
 for(const [,a,c,tag,meta] of sections){
  if(![...a,...c].every(Number.isFinite))continue;
  const dx=c[0]-a[0],dz=c[1]-a[1],len=Math.hypot(dx,dz);if(len<.025)continue;
  const k=[key(a),key(c)].sort().join(';');if(found.has(k))continue;found.add(k);
  const mx=(a[0]+c[0])/2,mz=(a[1]+c[1])/2,profile=hedgeProfile(meta,tag,urbanAt(mx,mz));
  if(grid.clearTunnel&&[a,c,[mx,mz]].some(p=>!grid.clearTunnel(p[0],p[1],profile.wide/2)))continue;
  const s={a,c,profile,normal:[-dz/len,dx/len],dx:dx/len,dz:dz/len};segments.push(s);
  for(const p of [a,c]){const k=key(p),list=joins.get(k)??[];list.push(s);joins.set(k,list);}
 }
 const batches=new Map();
 for(const s of segments){
  const {a,c,profile,dx,dz}=s,ka=endpointNormal(s,0,joins),kc=endpointNormal(s,1,joins);
  const A=ring(profile,a,ka.offset,height),B=ring(profile,c,kc.offset,height),k=profile.wild;
  let batch=batches.get(k);if(!batch)batches.set(k,batch={pos:[],uv:[],col:[],pieces:0});batch.pieces++;
  const tint=new T.Color(profile.tone),val=.94+.06*wave((a[0]+c[0])/2,(a[1]+c[1])/2);tint.multiplyScalar(val);
  const metre=M; // leafCarpet repeats at 1 metre, independent of hedge dimensions.
  const uv=(p,top=false,cap=false)=>[ (cap?p[0]*s.normal[0]+p[2]*s.normal[1]:p[0]*dx+p[2]*dz)*metre,(top?p[0]*s.normal[0]+p[2]*s.normal[1]:p[1])*metre];
  function tri(p,q,r,top=false,cap=false){for(const v of [p,q,r]){batch.pos.push(...v);batch.uv.push(...uv(v,top,cap));batch.col.push(tint.r,tint.g,tint.b);}}
  for(let i=0;i<A.length-1;i++){const top=i>=3&&i<=5;tri(A[i],A[i+1],B[i+1],top);tri(A[i],B[i+1],B[i],top);}
  // The buried underside is also closed, so shadow maps see a solid silhouette.
  tri(A.at(-1),A[0],B[0]);tri(A.at(-1),B[0],B.at(-1));
  if(ka.cap)for(let i=1;i<A.length-1;i++)tri(A[0],A[i+1],A[i],false,true);
  if(kc.cap)for(let i=1;i<B.length-1;i++)tri(B[0],B[i],B[i+1],false,true);
 }
 const result=[];
 for(const [wild,{pos,uv,col,pieces}] of batches){
  if(!pos.length)continue;
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setAttribute('color',new T.Float32BufferAttribute(col,3));g.computeVertexNormals();g.computeBoundingSphere();
  const mat=new T.MeshLambertMaterial({map:treegenHedgeAtlas(wild),vertexColors:true,side:T.DoubleSide});
  const mesh=new T.Mesh(g,mat);mesh.name='TreeGen '+(wild?'natural hedgerow':'clipped hedge');mesh.userData.shadowCategory='object';mesh.userData.treegenHedge=true;mesh.userData.hedgeSections=pieces;mesh.castShadow=mesh.receiveShadow=true;root.add(mesh);result.push(mesh);
 }
 return result;
}
