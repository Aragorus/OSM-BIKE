export function createZwiftUnlockApi({endpoint='./zwift-unlock.php',fetcher=(...args)=>globalThis.fetch(...args)}={}){
 return async(action,body)=>{
  const url=endpoint.endsWith('.php')?endpoint+'?action='+encodeURIComponent(action):endpoint+'/'+action;
  const response=await fetcher(url,{method:body===undefined?'GET':'POST',credentials:'same-origin',cache:'no-store',...(body===undefined?{}:{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})});
  let data;try{data=await response.json();}catch{throw Error('Controller sign-in is unavailable on this server.');}
  if(!response.ok)throw Error(data.error||'Controller authorization failed.');return data;
 };
}
