import * as THREE from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {drawNetwork,drawPlayerArrow,mapPoint} from './minimap.js?v=0.1.0-alpha.3-outland';
import {visibleTraceBlocks} from './trace-display.js?v=0.1.0-alpha.3-outland';
import {gradientColor} from './gradient-colors.js?v=0.1.0-alpha.3-outland';
import {HEART_ZONES,POWER_ZONES} from './ride-zones.js?v=0.1.0-alpha.3-outland';

const WIDTH=320,HEIGHT=490;
const metric=(value,digits=0)=>Number.isFinite(value)?value.toFixed(digits):'–';

function card(c,x,y,width,height,label,value,{large=false,background='#f8fbff'}={}){
  const ink=background==='#a51d2d'?'#fff':'#13222d';
  c.fillStyle=background;
  c.fillRect(x,y,width,height);
  c.fillStyle=background==='#f8fbff'?'#047873':ink;
  c.fillRect(x+10,y+12,3,18);
  c.textAlign='left';
  c.textBaseline='top';
  c.font='700 18px system-ui';
  c.fillText(label,x+20,y+9,width-26);
  c.fillStyle=ink;
  c.font=`800 ${large?52:39}px system-ui`;
  c.textAlign=large?'center':'left';
  c.fillText(value,large?x+width/2:x+10,y+30,width-20);
}

function drawCourse(c,points,x,z,heading,scale,centerX,centerY){
  if(!points?.length)return;
  const radius=Math.hypot(WIDTH,HEIGHT)/2;
  const blocks=visibleTraceBlocks(points,x,z,radius/scale).map(block=>block.points.map(p=>mapPoint(p[1],p[3],x,z,heading,scale)));
  c.save();
  c.translate(centerX,centerY);
  c.lineCap=c.lineJoin='round';
  c.beginPath();
  for(const block of blocks)block.forEach((p,i)=>c[i?'lineTo':'moveTo'](p.x,p.y));
  c.strokeStyle='#fcf9e8';
  c.lineWidth=13;
  c.stroke();
  c.strokeStyle='#dfb516';
  c.lineWidth=7;
  c.stroke();

  const spacing=22;
  c.beginPath();
  for(const block of blocks){
    let distanceToChevron=spacing/2;
    for(let i=1;i<block.length;i++){
      const a=block[i-1],b=block[i],length=Math.hypot(b.x-a.x,b.y-a.y);
      if(!length)continue;
      const dx=(b.x-a.x)/length,dy=(b.y-a.y)/length;
      const nearest=-(a.x*dx+a.y*dy);
      // Skip directly to the visible span even on very long straight legs.
      const first=distanceToChevron+spacing*Math.max(0,Math.ceil((nearest-radius-distanceToChevron)/spacing));
      for(let d=first;d<=Math.min(length,nearest+radius);d+=spacing){
        const px=a.x+dx*d,py=a.y+dy*d;
        c.moveTo(px-dx*3-dy*6,py-dy*3+dx*6);
        c.lineTo(px+dx*3,py+dy*3);
        c.lineTo(px-dx*3+dy*6,py-dy*3-dx*6);
      }
      distanceToChevron=((distanceToChevron-length)%spacing+spacing)%spacing;
    }
  }
  c.strokeStyle='#151815';
  c.lineJoin='miter';
  c.lineCap='butt';
  c.lineWidth=4;
  c.stroke();
  c.restore();
}

export class CyclingComputer{
  constructor(steering){
    this.page='map';
    const canvas=document.createElement('canvas');
    canvas.width=WIDTH;
    canvas.height=HEIGHT;
    this.context=canvas.getContext('2d',{alpha:false});
    this.texture=new THREE.CanvasTexture(canvas);
    this.texture.colorSpace=THREE.SRGBColorSpace;
    this.texture.minFilter=THREE.LinearMipmapLinearFilter;
    this.texture.anisotropy=4;

    const root=this.root=new THREE.Group();
    root.name='Handlebar cycling computer';
    root.position.set(0,.039,-.195);
    root.rotation.x=-1.24+THREE.MathUtils.degToRad(20);
    root.visible=false;
    steering.add(root);

    const rubber=new THREE.MeshStandardMaterial({color:0x171b1e,roughness:.82});
    const rim=new THREE.MeshStandardMaterial({color:0x575e62,roughness:.32,metalness:.45});
    const bezel=new THREE.MeshStandardMaterial({color:0x21282d,roughness:.38});
    const key=new THREE.MeshStandardMaterial({color:0x303a41,roughness:.76});

    function rounded(width,height,radius,depth,bevel,material,x,y,z){
      const shape=new THREE.Shape(),a=width/2,b=height/2,r=radius;
      shape.moveTo(-a+r,-b);
      shape.lineTo(a-r,-b);shape.quadraticCurveTo(a,-b,a,-b+r);
      shape.lineTo(a,b-r);shape.quadraticCurveTo(a,b,a-r,b);
      shape.lineTo(-a+r,b);shape.quadraticCurveTo(-a,b,-a,b-r);
      shape.lineTo(-a,-b+r);shape.quadraticCurveTo(-a,-b,-a+r,-b);
      const geometry=new THREE.ExtrudeGeometry(shape,{depth,bevelSize:bevel,bevelThickness:bevel,bevelSegments:2,steps:1,curveSegments:5});
      const mesh=new THREE.Mesh(geometry,material);
      mesh.position.set(x,y,z);
      root.add(mesh);
      return mesh;
    }

    rounded(.061,.098,.009,.012,.002,rubber,0,0,-.013);
    rounded(.060,.097,.009,.002,.0016,rim,0,0,0);
    rounded(.057,.094,.008,.001,.001,bezel,0,0,.0025);
    rounded(.025,.079,.004,.009,.001,rubber,0,-.037,-.024);
    const screen=new THREE.Mesh(new THREE.PlaneGeometry(.052,.073),new THREE.MeshBasicMaterial({map:this.texture,toneMapped:false}));
    screen.position.set(0,.005,.0046);
    root.add(screen);
    this.keys=[];
    for(const x of [-.018,0,.018]){
      const button=rounded(.014,.007,.002,.001,.0006,key,x,-.041,.004);
      this.keys.push(button);
      for(const y of [-.0426,-.041,-.0394]){
        const grip=rounded(.009,.00045,.0002,.0002,.00012,bezel,x,y,.0057);
        grip.userData.physicalKey=this.keys.length-1;
      }
    }
    for(const y of [.019,.006])rounded(.003,.009,.001,.002,.0005,key,.030,y,-.007);
    this.draw({elapsed:'0:00'});
  }

  keyAt(raycaster){
    const hit=raycaster.intersectObject(this.root,true)[0]?.object;
    return hit?.userData.physicalKey??this.keys.indexOf(hit);
  }

  toggle(){
    this.page=this.page==='map'?'data':'map';
  }

  draw({speed,power,heartRate,cadence,grade,gain,distance,elapsed,map,ftp,maxHeartRate}){
    const c=this.context,speedText=metric(speed,1);
    const powerColor=Number.isFinite(power)&&ftp>0?POWER_ZONES.find(zone=>power/ftp<=zone.upper)?.color:undefined;
    const heartColor=Number.isFinite(heartRate)&&maxHeartRate>0?HEART_ZONES.findLast(zone=>heartRate/maxHeartRate>=zone.lower)?.color:undefined;
    c.fillStyle='#162833';
    c.fillRect(0,0,WIDTH,HEIGHT);
    c.font='700 16px system-ui';
    c.textAlign='left';
    c.textBaseline='middle';
    c.fillStyle='#e0f5f4';
    c.fillText(this.page==='map'?'NAVIGATION':'RIDE DATA',12,15);
    if(this.page==='map'){
      card(c,6,30,152,90,'SPEED  ·  KM/H',speedText,{large:true});
      card(c,162,30,152,90,'POWER  ·  W',metric(power),{large:true,background:powerColor});
      if(map)this.drawMap(map);
    }else{
      card(c,6,30,308,90,'SPEED  ·  KM/H',speedText,{large:true});
      card(c,6,124,308,90,'POWER  ·  W',metric(power),{large:true,background:powerColor});
      card(c,6,218,152,82,'HEART  ·  BPM',metric(heartRate),{background:heartColor});
      card(c,162,218,152,82,'CADENCE  ·  RPM',metric(cadence));
      card(c,6,304,152,82,'GRADE  ·  %',metric(grade,1),{background:gradientColor(grade)});
      card(c,162,304,152,82,'ASCENT  ·  M',metric(gain));
      card(c,6,390,152,82,'DISTANCE  ·  KM',metric(distance,2));
      card(c,162,390,152,82,'ELAPSED',elapsed??'–');
    }
    this.texture.needsUpdate=true;
  }

  drawMap({x,z,heading,scale,tiles,navigation,network,points,peers=[]}){
    const c=this.context,left=6,top=124,width=308,height=360,cx=160,cy=316;
    c.save();
    c.beginPath();
    c.rect(left,top,width,height);
    c.clip();
    c.fillStyle='#c9d8c8';
    c.fillRect(left,top,width,height);
    c.save();
    c.translate(cx,cy);
    c.rotate(heading-Math.PI);
    if(navigation){
      navigation.draw(c,x,z,scale,Math.hypot(width/2,cy-top));
    }else{
      c.globalAlpha=.82;
      for(const tile of tiles)if(tile.image)c.drawImage(tile.image,tile.x,tile.y,tile.size+.2,tile.size+.2);
      c.globalAlpha=1;
      drawNetwork(c,network,x,z,scale,{radius:260,width:2,nodes:false});
    }
    c.restore();
    drawCourse(c,points,x,z,heading,scale,cx,cy);
    for(const rider of peers){const p=mapPoint(rider.x,rider.z,x,z,heading,scale);c.fillStyle=rider.color||'#007aaa';c.strokeStyle='#071613';c.lineWidth=1.5;c.beginPath();c.arc(cx+p.x,cy+p.y,4,0,Math.PI*2);c.fill();c.stroke();}
    c.save();
    c.translate(cx,cy);
    c.scale(2,2);
    drawPlayerArrow(c,0,0,navigation?'#007aaa':'#e9fff9');
    c.restore();
    c.restore();
  }
}
