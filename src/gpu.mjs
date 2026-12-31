import {TILE_SIZE, TILE_BYTES, makeIndices} from './terrain.mjs';
import {cullingShader, terrainShader} from './shaders.mjs';

const META_BYTES=32;
const VIEW_BYTES=64;

export class TerrainGPU {
  static async create(canvas, capacity) {
    if(!navigator.gpu) throw new Error('navigator.gpu is not available');
    const adapter=await navigator.gpu.requestAdapter({powerPreference:'high-performance'});
    if(!adapter) throw new Error('No WebGPU adapter was found');
    const requiredFeatures=adapter.features.has('timestamp-query')?['timestamp-query']:[];
    const device=await adapter.requestDevice({requiredFeatures});
    const engine=new TerrainGPU(canvas,adapter,device,capacity);
    await engine.initialize();
    return engine;
  }
  constructor(canvas,adapter,device,capacity) {
    Object.assign(this,{canvas,adapter,device,capacity});
    this.context=canvas.getContext('webgpu');
    if(!this.context) throw new Error('Could not create WebGPU canvas context');
    this.format=navigator.gpu.getPreferredCanvasFormat();
    this.viewData=new ArrayBuffer(VIEW_BYTES);
    this.viewInts=new Int32Array(this.viewData); this.viewFloats=new Float32Array(this.viewData);
    this.metaData=new ArrayBuffer(META_BYTES);
    this.metaInts=new Int32Array(this.metaData); this.metaFloats=new Float32Array(this.metaData);
    this.frame=0; this.gpuMs=null;
  }
  buffer(label,size,usage){
    return this.device.createBuffer({label,size,usage});
  }
  async initialize() {
    const d=this.device, u=GPUBufferUsage;
    d.pushErrorScope('validation');
    this.context.configure({device:d,format:this.format,alphaMode:'opaque'});
    this.view=this.buffer('Camera uniform',VIEW_BYTES,u.UNIFORM|u.COPY_DST);
    this.metadata=this.buffer('Resident tile metadata',this.capacity*META_BYTES,u.STORAGE|u.COPY_DST);
    this.heights=this.buffer('Persistent heightfield pool',this.capacity*TILE_BYTES,u.STORAGE|u.COPY_DST);
    this.visible=this.buffer('GPU compacted tile IDs',this.capacity*4,u.STORAGE);
    this.indirect=this.buffer('GPU drawIndexedIndirect arguments',20,u.STORAGE|u.INDIRECT|u.COPY_DST);
    const indices=makeIndices();
    this.indexBuffer=this.buffer('Shared terrain grid indices',indices.byteLength,u.INDEX|u.COPY_DST);
    d.queue.writeBuffer(this.indexBuffer,0,indices);
    this.drawReset=new Uint32Array([indices.length,0,0,0,0]);
    const computeModule=d.createShaderModule({label:'Frustum culling WGSL',code:cullingShader});
    const renderModule=d.createShaderModule({label:'Terrain WGSL',code:terrainShader});
    for(const m of [computeModule,renderModule]){
      const info=await m.getCompilationInfo();
      const errors=info.messages.filter(x=>x.type==='error');
      if(errors.length) throw new Error(errors.map(x=>`${x.lineNum}:${x.linePos} ${x.message}`).join('\n'));
    }
    this.compute=await d.createComputePipelineAsync({label:'GPU tile visibility',layout:'auto',compute:{module:computeModule,entryPoint:'cull'}});
    this.render=await d.createRenderPipelineAsync({
      label:'Terrain indexed instances',
      layout:'auto',
      vertex:{module:renderModule,entryPoint:'vs'},
      fragment:{module:renderModule,entryPoint:'fs',targets:[{format:this.format}]},
      primitive:{topology:'triangle-list',cullMode:'none'},
      depthStencil:{format:'depth24plus',depthWriteEnabled:true,depthCompare:'less'}
    });
    this.computeGroup=d.createBindGroup({layout:this.compute.getBindGroupLayout(0),entries:[
      {binding:0,resource:{buffer:this.view}},{binding:1,resource:{buffer:this.metadata}},
      {binding:2,resource:{buffer:this.visible}},{binding:3,resource:{buffer:this.indirect}}
    ]});
    this.renderGroup=d.createBindGroup({layout:this.render.getBindGroupLayout(0),entries:[
      {binding:0,resource:{buffer:this.view}},{binding:1,resource:{buffer:this.metadata}},
      {binding:2,resource:{buffer:this.visible}},{binding:3,resource:{buffer:this.heights}}
    ]});
    if(d.features.has('timestamp-query')){
      this.timestamps=d.createQuerySet({type:'timestamp',count:2});
      this.timestampResolve=this.buffer('Timestamp resolve',256,u.QUERY_RESOLVE|u.COPY_SRC);
      this.timestampReadback=this.buffer('Asynchronous timing readback',16,u.COPY_DST|u.MAP_READ);
      this.timingPending=false;
    }
    const error=await d.popErrorScope();
    if(error) throw new Error(error.message);
    this.allocatedBytes=this.capacity*(META_BYTES+TILE_BYTES+4)+VIEW_BYTES+20+indices.byteLength+(this.timestamps?272:0);
  }
  clearTiles() {
    this.device.queue.writeBuffer(this.metadata,0,new Uint8Array(this.capacity*META_BYTES));
  }
  upload(slot,tile) {
    this.device.queue.writeBuffer(this.heights,slot*TILE_BYTES,tile.heights);
    this.metaInts[0]=tile.tx; this.metaInts[1]=tile.tz;
    this.metaInts[2]=1; this.metaInts[3]=0;
    this.metaFloats[4]=tile.min; this.metaFloats[5]=tile.max;
    this.device.queue.writeBuffer(this.metadata,slot*META_BYTES,this.metaData);
  }
  resize() {
    const max=this.device.limits.maxTextureDimension2D;
    const pixelRatio=Math.min(devicePixelRatio||1,1.5);
    const w=Math.min(max,Math.max(1,Math.round(this.canvas.clientWidth*pixelRatio)));
    const h=Math.min(max,Math.max(1,Math.round(this.canvas.clientHeight*pixelRatio)));
    if(this.depth && this.canvas.width===w && this.canvas.height===h) return;
    this.canvas.width=w; this.canvas.height=h;
    this.depth?.destroy();
    this.depth=this.device.createTexture({label:'Terrain depth',size:[w,h],format:'depth24plus',usage:GPUTextureUsage.RENDER_ATTACHMENT});
    this.depthView=this.depth.createView();
  }
  draw(camera) {
    this.resize();
    const d=this.device;
    const tx=Math.floor(camera.x/TILE_SIZE),tz=Math.floor(camera.z/TILE_SIZE);
    this.viewInts[0]=tx; this.viewInts[1]=tz;
    this.viewFloats.set([
      camera.x-tx*TILE_SIZE,camera.z-tz*TILE_SIZE,
      camera.y,Math.sin(camera.yaw),Math.cos(camera.yaw),Math.sin(camera.pitch),
      Math.cos(camera.pitch),Math.tan(Math.PI/6),this.canvas.width/this.canvas.height,3000,
      .2,TILE_SIZE,0,0
    ],2);
    d.queue.writeBuffer(this.view,0,this.viewData);
    // Reset counter before compute; compute fills the same indirect buffer.
    d.queue.writeBuffer(this.indirect,0,this.drawReset);
    const encoder=d.createCommandEncoder({label:'Frame'});
    const timing=Boolean(this.timestamps&&!this.timingPending&&this.frame%12===0);
    const cp=encoder.beginComputePass(timing?{timestampWrites:{querySet:this.timestamps,beginningOfPassWriteIndex:0}}:{});
    cp.setPipeline(this.compute); cp.setBindGroup(0,this.computeGroup);
    cp.dispatchWorkgroups(Math.ceil(this.capacity/64)); cp.end();
    const renderDesc={
      colorAttachments:[{view:this.context.getCurrentTexture().createView(),
        clearValue:{r:.60,g:.72,b:.78,a:1},loadOp:'clear',storeOp:'store'}],
      depthStencilAttachment:{view:this.depthView,depthClearValue:1,depthLoadOp:'clear',depthStoreOp:'discard'}
    };
    if(timing) renderDesc.timestampWrites={querySet:this.timestamps,endOfPassWriteIndex:1};
    const rp=encoder.beginRenderPass(renderDesc);
    rp.setPipeline(this.render);rp.setBindGroup(0,this.renderGroup);
    rp.setIndexBuffer(this.indexBuffer,'uint16');
    rp.drawIndexedIndirect(this.indirect,0);rp.end();
    if(timing){
      encoder.resolveQuerySet(this.timestamps,0,2,this.timestampResolve,0);
      encoder.copyBufferToBuffer(this.timestampResolve,0,this.timestampReadback,0,16);
    }
    d.queue.submit([encoder.finish()]);
    if(timing){
      // Optional, sampled asynchronous telemetry. Never await inside draw().
      this.timingPending=true;
      this.timestampReadback.mapAsync(GPUMapMode.READ).then(()=>{
        const data=new BigUint64Array(this.timestampReadback.getMappedRange());
        this.gpuMs=data[1]>=data[0]?Number(data[1]-data[0])/1e6:null;
        this.timestampReadback.unmap();
      }).catch(()=>{this.gpuMs=null;}).finally(()=>{this.timingPending=false;});
    }
    this.frame++;
  }
}
