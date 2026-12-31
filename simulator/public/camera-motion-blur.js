import * as THREE from './vendor/three.module.js?v=0.1.0-alpha.3-outland';

// Current clip -> last rendered clip, without storing a previous colour frame.
// A fixed 1/60 s exposure at 50% keeps the streak length consistent across 25/30/60 FPS.
export class CameraMotionBlur{
  constructor(){
    this.previousWorld=new THREE.Matrix4();
    this.previousProjection=new THREE.Matrix4();
    this.relative=new THREE.Matrix4();
    this.position=new THREE.Vector3();
    this.lastPosition=new THREE.Vector3();
    this.uniforms={
      motionExposure:{value:0},
      motionReprojection:{value:new THREE.Matrix4()},
      motionSkyReprojection:{value:new THREE.Matrix4()},
      motionResolution:{value:new THREE.Vector2(1,1)}
    };
    this.reset();
  }
  reset(){this.lastTime=null;this.uniforms.motionExposure.value=0;}
  update(camera,now,intensity,width,height,cutKey=null){
    const u=this.uniforms;
    u.motionExposure.value=0;
    if(!(intensity>0)){this.reset();return;}
    this.position.setFromMatrixPosition(camera.matrixWorld);
    const dt=(now-this.lastTime)/1000;
    const valid=this.lastTime!==null&&dt>=.004&&dt<=.2&&cutKey===this.cutKey&&
      this.position.distanceToSquared(this.lastPosition)<625&&
      width===u.motionResolution.value.x&&height===u.motionResolution.value.y&&
      camera.projectionMatrix.equals(this.previousProjection);
    if(valid&&!camera.matrixWorld.equals(this.previousWorld)){
      this.relative.copy(this.previousWorld).invert().multiply(camera.matrixWorld);
      u.motionReprojection.value.copy(this.previousProjection).multiply(this.relative).multiply(camera.projectionMatrixInverse);
      // Sky is infinitely far: translation must not make it streak.
      this.relative.setPosition(0,0,0);
      u.motionSkyReprojection.value.copy(this.previousProjection).multiply(this.relative).multiply(camera.projectionMatrixInverse);
      u.motionExposure.value=Math.min(2,Math.max(0,Math.min(100,intensity))/100/30/dt);
    }
    u.motionResolution.value.set(width,height);
    this.lastTime=now;this.cutKey=cutKey;
    this.previousWorld.copy(camera.matrixWorld);this.previousProjection.copy(camera.projectionMatrix);
    this.lastPosition.copy(this.position);
  }
}

// Runs in the atmosphere's existing final composite. Every visible world pixel
// can blur, except the camera-relative local rider and equipment.
export const CAMERA_MOTION_BLUR_GLSL=`
  uniform sampler2D motionDepth;
  uniform mat4 motionReprojection;
  uniform mat4 motionSkyReprojection;
  uniform vec2 motionResolution;
  uniform float motionExposure;
  uniform bool motionHasExclusion;
  uniform sampler2D motionExclusionMask;
  bool motionProtected(vec2 uv){return motionHasExclusion&&texture2D(motionExclusionMask,uv).r>0.001;}
  vec3 cameraMotionColor(vec2 uv){
    vec3 center=sceneColor(uv);
    if(motionExposure<=0.0||motionProtected(uv))return center;
    float depth=texture2D(motionDepth,uv).r;
    vec4 clip=vec4(uv*2.0-1.0,depth*2.0-1.0,1.0);
    vec4 previous=depth>=1.0?motionSkyReprojection*clip:motionReprojection*clip;
    if(previous.w<=0.00001)return center;
    vec2 delta=(uv-(previous.xy/previous.w*0.5+0.5))*motionExposure;
    vec2 travel=delta*motionResolution;
    float pixels=length(travel);
    // Avoid oversmearing after sudden mouse movement; normalized by screen height.
    float maxPixels=max(2.0,motionResolution.y*0.065);
    if(pixels<0.7)return center;
    delta*=min(1.0,maxPixels/pixels);
    float count=min(4.0,ceil(min(pixels,maxPixels)*0.5));
    vec3 sum=center;
    float weight=1.0;
    for(int i=1;i<=4;i++){
      if(float(i)>count)break;
      float t=float(i)/count*0.5;
      float w=1.0-0.8*t;
      vec2 margin=0.5/motionResolution;
      vec2 a=clamp(uv+delta*t,margin,1.0-margin),b=clamp(uv-delta*t,margin,1.0-margin);
      // Do not drag rider colours into nearby background pixels.
      if(!motionProtected(a)){sum+=sceneColor(a)*w;weight+=w;}
      if(!motionProtected(b)){sum+=sceneColor(b)*w;weight+=w;}
    }
    return sum/weight;
  }
`;
