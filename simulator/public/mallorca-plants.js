import * as T from './vendor/three.module.js?v=0.1.0-alpha.3-outland';

// Temporary cover for olives and vines while streaming.
// Coordinates here are in multiples of the nominal plant height.
export function orchardModel(vine=false){
 const positions=[],colors=[];
 function part(geometry,p,scale,colour,tilt=0){
  const g=geometry.index?geometry.toNonIndexed():geometry;
  g.scale(...scale);g.rotateZ(tilt);g.translate(...p);
  const v=g.attributes.position;
  for(let i=0;i<v.count;i++){
   positions.push(v.getX(i),v.getY(i),v.getZ(i));
   const shade=.72+.3*v.getY(i)+.08*Math.sin(i*12.23);
   colors.push(...colour.map(c=>c*shade));
  }
  g.dispose();if(g!==geometry)geometry.dispose();
 }
 const stem=[.16,.101,.056];
 if(vine){
  for(const x of [-1.6,0,1.6])part(new T.BoxGeometry(),[x,.4,0],[.057,1.13,.061],stem);
  for(const h of [.4,.74])part(new T.BoxGeometry(),[0,h,0],[3.3,.032,.03],stem);
  for(let i=-3;i<=3;i++)part(new T.IcosahedronGeometry(),[i*.47,.65,0],[.46,.36,.25],[.16,.26,.046]);
 }else{
  part(new T.CylinderGeometry(.036,.073,.53,7),[0,.175,0],[1,1,1],stem,.16);
  for(const s of [-1,1])part(new T.CylinderGeometry(.019,.046,.4,6),[s*.1,.43,0],[1,1,1],stem,-s*.81);
  for(let i=0;i<6;i++){
   const a=i*Math.PI*2/6;
   part(new T.DodecahedronGeometry(),[.254*Math.cos(a),.62+.07*Math.sin(a*3.5),.227*Math.sin(a)],[.24,.226,.229],[.127,.211,.098],a);
  }
  part(new T.DodecahedronGeometry(),[.04,.78,-.03],[.32,.235,.31],[.186,.26,.125]);
 }
 const geo=new T.BufferGeometry();
 for(const [name,arr] of [['position',positions],['color',colors]])geo.setAttribute(name,new T.Float32BufferAttribute(arr,3));
 geo.computeVertexNormals();geo.computeBoundingBox();geo.scale(1,1/geo.boundingBox.max.y,1);
 return geo;
}

// Broken, rounded canopy of a Mediterranean pine. One reusable silhouette
// per cluster, with overlapping whorls on a high, leaning trunk.
export function umbrellaPine(){
 const pos=[],rgb=[];
 function part(geometry,x,y,z,w,h,d,angle,leaf){
  const g=geometry.index?geometry.toNonIndexed():geometry;
  g.scale(w,h,d);g.rotateZ(angle);g.translate(x,y,z);
  const a=g.attributes.position;
  for(let i=0;i<a.count;i++){
   const X=a.getX(i),Y=a.getY(i),Z=a.getZ(i);
   const v=.9+.1*Math.sin(X*21+Z*15)+.09*Math.cos(Y*48+Z*7);
   const brightness=(.42+1.9*Math.max(0,Y-.5))*v;
   pos.push(X,Y,Z);
   rgb.push(...(leaf?[.068*brightness,.148*brightness,.032*brightness]:[.075,.046,.026]));
  }
  g.dispose();if(g!==geometry)geometry.dispose();
 }
 part(new T.CylinderGeometry(.014,.023,1,5,1,true),0,.25,0,1,.88,1,.073,false);
 for(let i=0;i<5;i++){
  const t=i*2.4,x=.218*Math.cos(t),z=.214*Math.sin(t),y=.68+.067*Math.sin(i*9.1);
  const branch=new T.CylinderGeometry(.006,.011,1,4,1,true);
  branch.scale(1,.38,1);branch.rotateZ(-.62);branch.rotateY(-t);
  part(branch,x*.5,.515,z*.5,1,1,1,0,false);
  part(new T.IcosahedronGeometry(),x,y,z,.30,.23,.293,x*.76,true);
 }
 part(new T.IcosahedronGeometry(1,1),-.038,.78,.024,.357,.236,.34,.07,true);
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
 g.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
 g.computeVertexNormals();
 return g;
}
