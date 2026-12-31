// Complete exactly one submitted frame before advancing the replay pose.
// WebGL fence polling is asynchronous; calling gl.finish() would block the UI.
export function waitForWebGLFrame(gl,{now=()=>performance.now(),schedule=fn=>setTimeout(fn,1),timeout=20000,stopped=()=>false}={}){
  return new Promise((resolve,reject)=>{
    let fence=null,done=false;
    const start=now();
    const finish=error=>{if(done)return;done=true;if(fence!==null){try{gl.deleteSync(fence);}catch{}fence=null;}error?reject(error):resolve();};
    try{
      if(gl.isContextLost())throw Error('WebGL context lost');
      fence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);
      if(!fence)throw Error('WebGL frame fence could not be created');
      gl.flush();
      const poll=()=>{
        try{
          if(stopped())return finish(Error('Benchmark stopped'));
          if(gl.isContextLost())return finish(Error('WebGL context lost'));
          const status=gl.clientWaitSync(fence,0,0);
          if(status===gl.ALREADY_SIGNALED||status===gl.CONDITION_SATISFIED)return finish();
          if(status!==gl.TIMEOUT_EXPIRED)return finish(Error('WebGL frame fence wait failed'));
          if(now()-start>=timeout)return finish(Error('WebGL frame fence timed out'));
          schedule(poll);
        }catch(error){finish(error);}
      };
      // WebGL sync objects may not signal until control returns to the browser.
      schedule(poll);
    }catch(error){finish(error);}
  });
}
export function waitForBenchmarkFrame(renderer,native,stopped){
  return native?renderer.backend.device.queue.onSubmittedWorkDone():waitForWebGLFrame(renderer.getContext(),{stopped});
}
