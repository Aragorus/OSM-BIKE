/** The 13 existing bake directions form four spherical wedges. Within each
 * wedge, intersect a ray with one of its four triangles and normalize its
 * non-negative barycentric coordinates. Shared edges blend continuously,
 * and every captured direction remains an exact sample.
 * Layer indices include the bark and leaf textures at 0 and 1.
 */
const root2=Math.SQRT2;
export function procImpostorBlend(direction){
  const [dx,dy,dz]=direction;
  let q,x,z;
  if(dx>=0&&dz>=0){q=0;x=dx;z=dz;}
  else if(dx>=0){q=1;x=-dz;z=dx;}
  else if(dz<0){q=2;x=-dx;z=-dz;}
  else{q=3;x=dz;z=-dx;}
  const y=Math.max(0,dy);
  if(x+y+z<1e-10)return {layers:[2,3,10],weights:[1,0,0]};
  const a=2+2*q,b=a+1,c=2+(2*q+2)%8,u=10+q,v=10+(q+1)%4;
  let layers,weights;
  if(z>=x+y){layers=[a,b,u];weights=[z-x-y,root2*x,root2*y];}
  else if(x>=z+y){layers=[b,c,v];weights=[root2*z,x-z-y,root2*y];}
  else if(y>=x+z){layers=[u,v,14];weights=[root2*z,root2*x,y-x-z];}
  else{layers=[b,u,v];weights=[(x+z-y)/root2,(z-x+y)/root2,(x-z+y)/root2];}
  weights=weights.map(w=>Math.max(0,w));const total=weights.reduce((s,w)=>s+w,0);
  return {layers,weights:weights.map(w=>w/total)};
}

export const procBlendVaryings=`
  varying vec3 vProcLayers;
  varying vec3 vProcWeights;
  varying vec2 vProcUV0;
  varying vec2 vProcUV1;
  varying vec2 vProcUV2;
`;

export const procBlendVertex=`
  void procSelectViews(vec3 d,out vec3 layers,out vec3 weights){
    float q,x,z,y=max(0.,d.y);
    if(d.x>=0.&&d.z>=0.) {q=0.;x=d.x;z=d.z;}
    else if(d.x>=0.) {q=1.;x=-d.z;z=d.x;}
    else if(d.z<0.) {q=2.;x=-d.x;z=-d.z;}
    else {q=3.;x=d.z;z=-d.x;}
    if(x+y+z<1e-8){layers=vec3(2.,3.,10.);weights=vec3(1.,0.,0.);return;}
    float a=2.+2.*q,b=a+1.,c=2.+mod(2.*q+2.,8.);
    float u=10.+q,v=10.+mod(q+1.,4.);
    const float r=1.41421356237;
    if(z>=x+y){layers=vec3(a,b,u);weights=vec3(z-x-y,r*x,r*y);}
    else if(x>=z+y){layers=vec3(b,c,v);weights=vec3(r*z,x-z-y,r*y);}
    else if(y>=x+z){layers=vec3(u,v,14.);weights=vec3(r*z,r*x,y-x-z);}
    else {layers=vec3(b,u,v);weights=vec3(x+z-y,z-x+y,x-z+y)/r;}
    weights=max(vec3(0.),weights);
    weights/=max(dot(weights,vec3(1.)),1e-8);
  }

  // Reproject the current camera-facing card onto each capture plane. This
  // is a lightweight plane approximation (the atlas has no depth texture).
  // In particular, the overhead frame stays at its baked orientation.
  vec2 procFrameUV(vec3 offset,float layer){
    float a=layer<10.? (layer-2.)*.785398163397 : layer<14.? (layer-10.)*1.570796326795 : 0.;
    float se=layer<10.?0.:layer<14.?.707106781187:1.;
    float ce=layer<10.?1.:layer<14.?.707106781187:0.;
    float sa=sin(a),ca=cos(a);
    vec3 right=vec3(ca,0.,-sa);
    vec3 up=vec3(-sa*se,ce,-ca*se);
    return vec2(dot(offset,right),dot(offset,up))+.5;
  }
`;

export const procBlendFragment=`
  vec4 procViewSample(vec2 coord,float layer,vec2 dx,vec2 dy){
    vec2 inside=step(vec2(0.),coord)*step(coord,vec2(1.));
    return textureGrad(uProcTex,vec3(clamp(coord,0.004,0.996),floor(layer+.5)),dx,dy)*inside.x*inside.y;
  }
`;

export function procBlendSample(depth=false){
  return `
    // Coverage and RGB are blended together before un-premultiplication.
    // Calculate gradients outside the weight branches for stable mipmaps.
    float procMipScale=exp2(${depth?'-0.75':'0.0'});
    vec2 px0=dFdx(vProcUV0)*procMipScale,py0=dFdy(vProcUV0)*procMipScale;
    vec2 px1=dFdx(vProcUV1)*procMipScale,py1=dFdy(vProcUV1)*procMipScale;
    vec2 px2=dFdx(vProcUV2)*procMipScale,py2=dFdy(vProcUV2)*procMipScale;
    vec4 procTex=vec4(0.);
    if(vProcWeights.x>0.)procTex+=vProcWeights.x*procViewSample(vProcUV0,vProcLayers.x,px0,py0);
    if(vProcWeights.y>0.)procTex+=vProcWeights.y*procViewSample(vProcUV1,vProcLayers.y,px1,py1);
    if(vProcWeights.z>0.)procTex+=vProcWeights.z*procViewSample(vProcUV2,vProcLayers.z,px2,py2);
    procTex.rgb/=max(.20,procTex.a);
    diffuseColor*=procTex;
  `;
}
