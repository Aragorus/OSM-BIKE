// One scheduler for DB2 and CASC requests. Cache hits never enter this queue.
export function retryDelay(value, now=Date.now(), fallback=60000) {
  if(value!==null && value!==undefined && String(value).trim()!=='') {
    const seconds=Number(value);
    if(Number.isFinite(seconds)&&seconds>=0)return Math.ceil(seconds*1000);
    const date=Date.parse(value);
    if(Number.isFinite(date))return Math.max(0,date-now);
  }
  return fallback;
}

export function createSourceFetcher({fetcher=fetch,now=Date.now,
  sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms)),interval=2500,
  notBefore=0,onCooldown=()=>{},onWait=()=>{},timeoutMs=120000}={}) {
  let nextRequest=notBefore;
  return async (url,consume)=>{
    let rateLimits=0,failures=0;
    for(;;) {
      let delay=nextRequest-now();
      while(delay>0){await sleep(Math.min(delay,60000));delay=nextRequest-now();}
      nextRequest=now()+interval;
      let response;
      try{response=await fetcher(url,{signal:AbortSignal.timeout(timeoutMs)});}
      catch(error){
        if(error.cause?.code==='ENOTFOUND'||++failures>=3)throw error;
        nextRequest=Math.max(nextRequest,now()+failures*5000);continue;
      }
      if(response.status===429) {
        const delay=Math.max(interval,retryDelay(response.headers.get('retry-after'),now(),Math.min(300000,60000*2**rateLimits)));
        await response.body?.cancel();
        nextRequest=Math.max(nextRequest,now()+delay);
        await onCooldown(nextRequest);
        if(++rateLimits>8)throw Error(`Wago remains rate limited after 8 retries: ${url}. Cached downloads were preserved.`);
        onWait(`Wago rate limit: waiting ${Math.ceil(delay/1000)} seconds before retry ${rateLimits}/8.`);
        continue;
      }
      if(response.status>=500 && ++failures<3){await response.body?.cancel();nextRequest=Math.max(nextRequest,now()+failures*5000);continue;}
      if(response.ok&&consume){
        try{return await consume(response);}
        catch(error){
          try{await response.body?.cancel();}catch{}
          if(++failures>=3)throw Error(`Download failed after 3 attempts: ${url}: ${error.message}`,{cause:error});
          onWait(`Download interrupted: ${error.message}. Retrying ${url} (${failures}/3).`);
          nextRequest=Math.max(nextRequest,now()+failures*5000);continue;
        }
      }
      if(consume)throw Error(`HTTP ${response.status}: ${url}`);
      return response;
    }
  };
}
