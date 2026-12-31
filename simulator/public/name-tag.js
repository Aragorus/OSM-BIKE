import * as THREE from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
export function makeNameTag(name,{npc=false}={}){
  const canvas=document.createElement('canvas');canvas.width=512;canvas.height=96;const c=canvas.getContext('2d');c.font='600 34px system-ui,sans-serif';const width=Math.min(496,c.measureText(name).width+44),x=(512-width)/2;
  if(npc){
    c.font='400 41px Georgia,serif';c.textAlign='center';c.textBaseline='middle';
    c.shadowColor='#142516';c.shadowBlur=4;c.shadowOffsetY=2;
    c.fillStyle='#49f043';c.fillText(name,256,46,480);
  }else{
    c.fillStyle='rgba(13,29,22,.88)';c.beginPath();c.roundRect(x,10,width,70,18);c.fill();c.strokeStyle='rgba(237,210,159,.65)';c.lineWidth=2;c.stroke();c.fillStyle='#fff2d5';c.textAlign='center';c.textBaseline='middle';c.fillText(name,256,46,460);
  }
  const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;const material=new THREE.SpriteMaterial({map:texture,transparent:true,depthWrite:false,toneMapped:false});const sprite=new THREE.Sprite(material);sprite.name='Rider_Name';sprite.position.set(0,2.02,-.05);sprite.scale.set(2,.375,1);
  return{sprite,dispose(){sprite.removeFromParent();material.dispose();texture.dispose();}};
}
