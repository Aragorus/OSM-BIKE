// Local layout fixture: use the production HTML/CSS with networking and the
// simulator module disabled. Test the same DOM states as joining a ride.
import {createServer} from 'node:http';
import {readFile,mkdtemp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {spawn} from 'node:child_process';
import {resolve,dirname,extname,sep,join} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../public');
const index=(await readFile(resolve(root,'index.html'),'utf8')).replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'');
const cases=[['phone portrait',390,844,'ride'],['phone small',320,640,'ride'],['phone free ride',390,844,'free'],['phone landscape',844,390,'first'],['phone landscape short',568,320,'first'],['desktop',1280,720,'ride'],['phone menu',390,844,'menu'],['desktop menu',1280,720,'menu']];
const testPage=`<!doctype html><meta charset="utf-8"><title>Ride HUD verification</title><style>body{font:15px system-ui}iframe{display:block;border:1px solid #999;margin:10px 0;max-width:none}</style><pre id="result">RUNNING</pre><script type="module">
const out=document.querySelector('#result');const cases=${JSON.stringify(cases)};
function assert(value,message){if(!value)throw Error(message);}
try{
 const results=[];
 for(const [name,w,h,mode] of cases){
  const frame=document.createElement('iframe');frame.width=w;frame.height=h;
  const load=new Promise(resolve=>frame.onload=resolve);frame.src='/__hud_state?mode='+mode;document.body.append(frame);await load;
  const win=frame.contentWindow,d=frame.contentDocument,e=id=>d.getElementById(id);
  const visible=(item)=>{const a=typeof item==='string'?e(item):item;const style=win.getComputedStyle(a);return a.getClientRects().length>0&&style.display!=='none'&&style.visibility!=='hidden';};
  const map=e('minimap'),box=map.getBoundingClientRect();
  const overlaps=(a,b)=>{a=e(a).getBoundingClientRect();b=e(b).getBoundingClientRect();return a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top};
  assert(d.querySelectorAll('#menu-credits').length===1,'Credits missing or duplicated: '+name);
  assert(!d.querySelector('.map-panel a'),'Credit links still on minimap: '+name);
  if(mode==='menu'){
   assert(visible('join-panel')&&visible('join-planner')&&visible('browse-routes'),'Main menu broken: '+name);
   const credit=e('menu-credits');assert(visible(credit),'Credit control hidden: '+name);credit.open=true;
   assert(visible(credit.querySelector('p'))&&credit.innerText.includes('GeoDanmark'),'Credit content missing: '+name);
  }else if(name.startsWith('phone')){
   assert(visible('join-button')&&visible('computer-map')&&visible(map)&&visible('pedal-button'),'Required mobile control hidden: '+name);
   assert(visible('mobile-ride-tour')===(mode!=='free'),'Tour availability wrong: '+name);
   const end=e('join-button').getBoundingClientRect(),tour=e('mobile-ride-tour').getBoundingClientRect(),pedal=e('pedal-button').getBoundingClientRect();
   if(mode!=='free'){
    assert(tour.bottom<=end.top&&Math.abs(tour.left-end.left)<1&&Math.abs(tour.right-end.right)<1&&tour.height>=44,'Tour must be above End Ride: '+name);
    assert(!overlaps('mobile-ride-tour','pedal-button'),'Tour overlaps drag control: '+name);
    e('mobile-ride-tour').textContent='Pause tour';e('mobile-ride-tour').setAttribute('aria-pressed','true');
    assert(!overlaps('mobile-ride-tour','pedal-button'),'Pause tour overlaps drag control: '+name);
   }
   assert(pedal.height>=60&&pedal.width>=180&&pedal.top>box.bottom&&!overlaps('join-button','pedal-button')&&!overlaps('computer-map','pedal-button'),'Drag control area overlaps HUD: '+name+' '+JSON.stringify(pedal.toJSON()));
   assert(d.elementFromPoint(pedal.x+pedal.width/2,pedal.y+pedal.height/2)?.closest('#pedal-button'),'Drag control is covered: '+name+' '+d.elementFromPoint(pedal.x+pedal.width/2,pedal.y+pedal.height/2)?.outerHTML?.slice(0,200));
   assert(Math.abs((box.left+box.right)/2-w/2)<2&&box.top>=0&&box.top<25,'Minimap not top-centred: '+name+' '+JSON.stringify(box.toJSON()));
   for(const id of ['take-screenshot','hud-trainer-mode','open-power','world-chat','online-rider-panel','quest-xp','fps-readout','minimap-daylight','vigo-nav','trial-status'])assert(!visible(id),'Unexpected visible UI: '+name+' '+id);
   assert(!visible(d.querySelector('.ride-instruments'))&&!visible(d.querySelector('.telemetry')),'Unexpected telemetry: '+name);
   assert(!visible('menu-credits'),'Menu credits in ride: '+name);
   assert(e('join-button').getBoundingClientRect().height>=44&&e('computer-map').getBoundingClientRect().height>=44,'Touch targets too small: '+name);
   e('planner-panel').hidden=false;assert(visible('planner-panel'),'Map modal unavailable: '+name);e('planner-panel').hidden=true;
  }else{
   assert(visible('join-button')&&visible('computer-map')&&visible('take-screenshot')&&visible('open-power')&&visible('quest-xp')&&visible(d.querySelector('.ride-instruments')),'Desktop HUD changed: '+name);
   assert(box.right>w-240&&box.top<90&&!visible('mobile-ride-tour'),'Desktop minimap or tour layout changed: '+name);
  }
  results.push(name);frame.remove();
 }
 out.textContent='PASS '+results.join(' | ');
}catch(e){out.textContent='FAIL '+e.stack;}
</script>`;
const server=createServer(async(req,res)=>{try{
 const url=new URL(req.url,'http://localhost'),path=url.pathname;
 if(path==='/__hud_test'){res.setHeader('content-type','text/html');res.end(testPage);return;}
 if(path==='/__hud_state'){
  const mode=url.searchParams.get('mode');let page=index.replace('id="app-loading"','id="app-loading" hidden');
  if(mode!=='menu')page=page.replace('</body>',`<script>document.body.classList.remove('joining');if(${JSON.stringify(mode)}==='first')document.body.classList.add('first-person-view','cycling-computer-active');const e=id=>document.getElementById(id);e('join-panel').hidden=true;e('ride-end-actions').hidden=false;e('ride-end-actions').prepend(e('join-button'));e('join-button').disabled=false;e('join-button').textContent='End Ride';e('pedal-button').disabled=false;e('mobile-ride-tour').hidden=(${JSON.stringify(mode)}==='free');for(const id of ['computer-map','vigo-nav','world-chat','online-rider-panel','trial-status'])e(id).hidden=false;</script></body>`);
  res.setHeader('content-type','text/html');res.end(page);return;
 }
 const f=resolve(root,'.'+decodeURIComponent(path));if(!f.startsWith(root+sep)){res.writeHead(403);res.end();return;}
 const mime={'.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2'};res.setHeader('content-type',mime[extname(f)]??'application/octet-stream');res.end(await readFile(f));
}catch{res.writeHead(404);res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port+'/__hud_test';
if(!process.argv.includes('--headless')){console.log('Open '+url);await new Promise(()=>{});}
const profile=await mkdtemp(join(tmpdir(),'wowbike-hud-smoke-'));
const executable=process.env.CHROME_PATH||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const child=spawn(executable,['--headless=new','--no-first-run','--disable-extensions','--disable-background-networking','--no-sandbox','--user-data-dir='+profile,'--virtual-time-budget=12000','--dump-dom',url],{windowsHide:true});
let stdout='',stderr='';child.stdout.on('data',d=>stdout+=d);child.stderr.on('data',d=>stderr+=d);
const timeout=setTimeout(()=>child.kill(),50000);let code;try{code=await new Promise((ok,fail)=>{child.on('close',ok);child.on('error',fail);});}finally{clearTimeout(timeout);server.close();}
const result=stdout.match(/<pre id="result">([^]*?)<\/pre>/)?.[1];console.log(result??('Chrome exit '+code+' without fixture result. '+stderr.slice(-1300)));if(!result?.startsWith('PASS'))process.exitCode=1;
