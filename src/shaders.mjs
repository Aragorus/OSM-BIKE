import {SEGMENTS, SIDE, SAMPLES, STEP} from './terrain.mjs';

const common = /* wgsl */`
struct View {
  origin: vec2<i32>,
  local: vec2<f32>,
  camera: vec4<f32>, // elevation, sin(yaw), cos(yaw), sin(pitch)
  lens: vec4<f32>,   // cos(pitch), tan(fov/2), aspect, far
  config: vec4<f32>, // near, tile size, unused, unused
}
struct Tile {
  coordinate: vec2<i32>,
  isResident: u32,
  pad: u32,
  bounds: vec4<f32>, // minimum elevation, maximum elevation
}
@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var<storage, read> tiles: array<Tile>;

fn tileOffset(t: Tile) -> vec2<f32> {
  return vec2<f32>(t.coordinate - view.origin) * view.config.y - view.local;
}
fn cameraSpace(p: vec3<f32>) -> vec3<f32> {
  let sy=view.camera.y;
  let cy=view.camera.z;
  let sp=view.camera.w;
  let cp=view.lens.x;
  let q=p-vec3<f32>(0.0,view.camera.x,0.0);
  return vec3<f32>(
    dot(q,vec3<f32>(cy,0.0,-sy)),
    dot(q,vec3<f32>(-sy*sp,cp,-cy*sp)),
    dot(q,vec3<f32>(sy*cp,sp,cy*cp))
  );
}
`;

export const cullingShader = common + /* wgsl */`
@group(0) @binding(2) var<storage, read_write> visible: array<u32>;
struct DrawIndexed {
  indexCount: u32,
  instanceCount: atomic<u32>,
  firstIndex: u32,
  baseVertex: i32,
  firstInstance: u32,
}
@group(0) @binding(3) var<storage, read_write> draw: DrawIndexed;

@compute @workgroup_size(64)
fn cull(@builtin(global_invocation_id) id: vec3<u32>) {
  let slot=id.x;
  if (slot>=arrayLength(&tiles)) {return;}
  let t=tiles[slot];
  if(t.isResident==0u){return;}
  let size=view.config.y;
  let center=tileOffset(t)+vec2<f32>(size*0.5);
  let mid=(t.bounds.x+t.bounds.y)*0.5;
  let halfHeight=(t.bounds.y-t.bounds.x)*0.5;
  let r=sqrt(0.5*size*size+halfHeight*halfHeight);
  let p=cameraSpace(vec3<f32>(center.x,mid,center.y));
  // Conservative bounding sphere tests against all six frustum planes.
  let ty=view.lens.y;
  let tx=ty*view.lens.z;
  if (p.z+r < view.config.x || p.z-r > view.lens.w) {return;}
  if (abs(p.x)-p.z*tx > r*sqrt(1.0+tx*tx)) {return;}
  if (abs(p.y)-p.z*ty > r*sqrt(1.0+ty*ty)) {return;}
  let index=atomicAdd(&draw.instanceCount,1u);
  visible[index]=slot;
}
`;

export const terrainShader = common + /* wgsl */`
@group(0) @binding(2) var<storage, read> visible: array<u32>;
@group(0) @binding(3) var<storage, read> heights: array<f32>;
const GRID: u32 = ${SEGMENTS+1}u;
const SIDE: u32 = ${SIDE}u;
const SAMPLES: u32 = ${SAMPLES}u;
const STEP: f32 = ${STEP}.0;

struct VertexOut {
  @builtin(position) clip: vec4<f32>,
  @location(0) normal: vec3<f32>,
  @location(1) world: vec3<f32>,
  @location(2) distance: f32,
}

@vertex
fn vs(@builtin(vertex_index) vertex: u32,@builtin(instance_index) instance: u32) -> VertexOut {
  let slot=visible[instance];
  let t=tiles[slot];
  let grid=vec2<u32>(vertex%GRID,vertex/GRID);
  let index=slot*SAMPLES+(grid.y+1u)*SIDE+grid.x+1u;
  let h=heights[index];
  let local=vec2<f32>(grid)*STEP;
  let delta=tileOffset(t)+local;
  let p=cameraSpace(vec3<f32>(delta.x,h,delta.y));
  let near=view.config.x;
  let far=view.lens.w;
  var out: VertexOut;
  out.clip=vec4<f32>(
    p.x/(view.lens.y*view.lens.z),p.y/view.lens.y,
    far/(far-near)*p.z-far*near/(far-near),p.z
  );
  out.normal=normalize(vec3<f32>(
    heights[index-1u]-heights[index+1u],2.0*STEP,
    heights[index-SIDE]-heights[index+SIDE]
  ));
  // For the placeholder material only. Geometry itself is camera-relative.
  let world=vec2<f32>(t.coordinate)*view.config.y+local;
  out.world=vec3<f32>(world.x,h,world.y);
  out.distance=length(p);
  return out;
}

@fragment
fn fs(input:VertexOut) -> @location(0) vec4<f32> {
  let n=normalize(input.normal);
  let sun=normalize(vec3<f32>(-0.6,0.78,0.28));
  let light=0.46+0.54*max(0.0,dot(n,sun));
  let w=input.world;
  let bands=0.5+0.5*sin(w.x*0.033+w.z*0.018+sin(w.z*0.07));
  let details=0.5+0.5*sin(w.x*0.73)*cos(w.z*0.63);
  let low=vec3<f32>(0.20,0.36,0.17);
  let high=vec3<f32>(0.40,0.51,0.24);
  let grass=mix(low,high,bands*0.65+0.15*details);
  let exposed=mix(grass,vec3<f32>(0.49,0.42,0.31),(1.0-smoothstep(0.62,0.90,n.y)));
  let fog=1.0-exp(-input.distance/840.0);
  let farColor=vec3<f32>(0.60,0.72,0.78);
  return vec4<f32>(mix(exposed*light,farColor,clamp(fog,0.0,1.0)),1.0);
}
`;
