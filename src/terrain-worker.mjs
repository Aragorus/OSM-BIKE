import {prepareTile,elevation} from './terrain.mjs';
import {sampleDem} from './dem.mjs';
let dem=null;
self.onmessage=({data})=>{
  if(data.type==='source'){dem=data.dem;return;}
  const {tx,tz,id,delay}=data;
  const prepare=()=>{
    try{
      const start=performance.now();
      const tile=prepareTile(tx,tz,dem?(x,z)=>sampleDem(dem,x,z,elevation):elevation);
      self.postMessage({...tile,id,ms:performance.now()-start},[tile.heights.buffer]);
    }catch(error){self.postMessage({id,error:String(error)});}
  };
  if(delay)setTimeout(prepare,delay);else prepare();
};

