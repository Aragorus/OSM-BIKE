import {classifyObject} from './object-formats.js?v=0.1.0-alpha.3-outland';

// Resolve only a model explicitly declared by the prepared placement catalog.
// One metadata request runs at a time; terrain keeps its existing higher priority.
export class LazyModelCatalog{
  constructor({pending,models,files,fetchBytes,decode,register,now=Date.now}){
    Object.assign(this,{pending,models,files,fetchBytes,decode,register,now});
    this.jobs=new Map();this.failures=new Map();
  }
  request(id,type){
    if(this.models[id])return Promise.resolve(this.models[id]);
    if(this.jobs.has(id))return this.jobs.get(id);
    const entry=this.pending[id];
    if(!entry||entry.type!==type||!Number.isInteger(id)||id<1||id>0xffffffff||
      !['m2','wmo'].includes(type)||this.jobs.size>=1||this.now()<(this.failures.get(id)?.retryAt??0))return null;
    const job=this.resolve(id,entry).catch(error=>{
      this.failures.set(id,{message:error.message,retryAt:this.now()+60000});throw error;
    }).finally(()=>this.jobs.delete(id));
    this.jobs.set(id,job);return job;
  }
  async resolve(id,entry){
    this.register([id]);
    const bytes=await this.fetchBytes(id);
    if(bytes.byteLength>32*1024*1024)throw Error('Scenery model metadata exceeds 32 MiB');
    const info=await this.decode(entry.type==='wmo'?'wmo-info':'m2-info',bytes);
    const files={},allow=(id,kind)=>{
      if(!id)return;
      if(!Number.isInteger(id)||id<1||id>0xffffffff)throw Error('Invalid scenery dependency ID');
      files[id]={kind,maxBytes:kind==='group'||kind==='model'?32*1024*1024:8*1024*1024};
    };
    if(entry.type==='wmo'){
      if(!info.groups?.length)throw Error('Scenery WMO contains no supported groups');
      for(const group of info.groups)allow(group.file,'group');
      for(const material of info.materials)allow(material.texture,'texture');
      info.allGroups=true;
    }else{
      info.skin=info.skins?.[0];if(!info.skin)throw Error('Scenery M2 is missing a skin');
      allow(id,'model');allow(info.skin,'skin');for(const texture of info.textures)allow(texture,'texture');
    }
    const category=classifyObject(entry.name,entry.type);
    const model={...entry,...info,waterfall:Boolean(entry.waterfall)||/waterfall/i.test(entry.name),vegetation:Boolean(entry.groundEffect)||category==='vegetation',scenery:category==='scenery',
      bridge:category==='bridge',city:category==='city',passage:category==='passage'};
    this.register(Object.keys(files).map(Number));
    Object.assign(this.files,files);this.models[id]=model;this.failures.delete(id);
    return model;
  }
}
