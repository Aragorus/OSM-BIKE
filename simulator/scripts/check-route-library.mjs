import {createServer} from 'node:http';
import {readFile,mkdtemp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {spawn} from 'node:child_process';
import {resolve,dirname,extname,sep,join} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../public');
const index=(await readFile(resolve(root,'index.html'),'utf8')).replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'').replace('id="app-loading"','id="app-loading" hidden');
const fixture=`<script type="module">

const e=id=>document.getElementById(id),assert=(v,m)=>{if(!v)throw Error(m);};
window.confirm=()=>true;
try{
 const {EarthMenu}=await import('/earth-menu.js');const {Routes}=await import('/routes.js');
 const starts=[],viewed=[];let joined=false;
 const menu=new EarthMenu({joined:()=>joined,start:r=>starts.push(r),position:()=>null,onOpen:()=>{},route:()=>[]});
 menu.open();
 const bounds=menu.map.getBounds();
 assert(bounds.contains([35,-18])&&bounds.contains([70,38])&&menu.map.getZoom()<=5,'default view does not show Europe');
 menu.close(false);
 menu.open=r=>viewed.push(r);
 const routes=new Routes({getState:()=>null,getLocation:()=>({id:'earth'}),isJoined:()=>joined,getToken:()=>'',getAuthor:()=> 'Rider',onOpen:()=>{e('join-panel').hidden=true;},onFollow:()=>true,notify:()=>{},refreshLocal:()=>menu.refreshRouteMenu()});
 routes.api=async()=>({routes:[{id:'shared-01',title:'Another rider',location:'dolomites',author:'Rider',distance:1000,gain:2,duration:100}],nextOffset:null});
 routes.open();await new Promise(r=>setTimeout(r,20));
 assert(!e('preset-mallorca').hidden&&!e('preset-dolomites').hidden,'built-in rows missing');
 const coords=[[55.69,12.56,20],[55.6904,12.5603,23],[55.691,12.561,null]];
 menu.draft.result={coords,title:'Town tour',metres:130};menu.draft.points=coords.map(p=>p.slice(0,2));menu.draft.mode='balanced';e('earth-route-name').value='Town tour';e('earth-save-plan').click();
 const action=(a,name)=>document.querySelector('[aria-label="'+a+' '+name+'"]');
 assert(action('Ride','Town tour'),'planner save not listed');action('Map','Town tour').click();assert(JSON.stringify(viewed[0].coords)===JSON.stringify(coords),'preview has wrong track');action('Ride','Town tour').click();assert(JSON.stringify(starts[0].coords)===JSON.stringify(coords),'replay not exact');
 const transfer=new DataTransfer();transfer.items.add(new File(['<gpx><trk><name>Test GPX</name><trkseg><trkpt lat="55.69" lon="12.56"/><trkpt lat="55.691" lon="12.561"/></trkseg></trk></gpx>'],'test.gpx',{type:'application/gpx+xml'}));e('gpx-file').files=transfer.files;await e('gpx-file').onchange();assert(!e('gpx-review').hidden,'upload review absent: '+e('gpx-result').textContent);e('gpx-save-name').value='Imported tour';e('save-gpx').click();assert(action('Ride','Imported tour'),'GPX not listed');action('Ride','Imported tour').click();assert(starts[1].title==='Imported tour','wrong GPX');
 await routes.saveRide({id:'recording',location:'earth',earthOrigin:[55.69,12.56],points:[[0,0,10,0,0],[1,15,10,15,0]]},'Recorded ride');menu.refreshRouteMenu();assert(action('Ride','Recorded ride'),'recording not listed');action('Ride','Recorded ride').click();assert(starts[2].kind==='recording','recorded route not replayable');
 const card=e('routes-panel').querySelector('.route-card');assert(card.scrollWidth<=card.clientWidth+2,'horizontal route menu overflow: '+card.scrollWidth+' / '+card.clientWidth);
 action('Delete','Town tour').click();assert(!action('Ride','Town tour'),'deleted planner still visible');e('delete-130').click();e('delete-alps').click();assert(e('preset-mallorca').hidden&&e('preset-dolomites').hidden,'built-in deletion failed');menu.refreshRouteMenu();assert(e('preset-mallorca').hidden&&e('preset-dolomites').hidden,'built-in row returned');e('restore-preset-routes').click();assert(!e('preset-mallorca').hidden&&!e('preset-dolomites').hidden,'restore failed');
 document.querySelector('[aria-label="Hide shared route Another rider"]').click();assert(!e('route-list').children.length,'shared hide failed');await routes.list();assert(!e('route-list').children.length,'shared hide not persistent');e('restore-shared-routes').click();await new Promise(r=>setTimeout(r,20));assert(e('route-list').children.length===1,'shared restore failed');
 joined=true;menu.refreshRouteMenu();assert(action('Ride','Imported tour').disabled,'replay while already riding');
 parent.document.getElementById('result').textContent='PASS plan/GPX/recording replay, local deletion, built-in deletion, shared hide, 390px layout';
}catch(err){parent.document.getElementById('result').textContent='FAIL '+err.stack;}
</script>`;
const server=createServer(async(req,res)=>{try{
 const path=new URL(req.url,'http://localhost').pathname;
 if(path==='/test'){res.setHeader('content-type','text/html');res.end('<pre id="result">RUNNING</pre><iframe src="/fixture" width="390" height="844"></iframe>');return;}
 if(path==='/fixture'){res.setHeader('content-type','text/html');res.end(index.replace('</body>',fixture+'</body>'));return;}
 const f=resolve(root,'.'+decodeURIComponent(path));if(!f.startsWith(root+sep)){res.writeHead(403);res.end();return;}
 const mime={'.js':'text/javascript','.json':'application/json','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2'};res.setHeader('content-type',mime[extname(f)]??'application/octet-stream');res.end(await readFile(f));
}catch{res.writeHead(404);res.end();}});await new Promise(r=>server.listen(0,'127.0.0.1',r));
const profile=await mkdtemp(join(tmpdir(),'wowbike-route-test-'));
const executable=process.env.CHROME_PATH||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const child=spawn(executable,['--headless=new','--no-first-run','--disable-extensions','--disable-background-networking','--no-sandbox','--user-data-dir='+profile,'--virtual-time-budget=12000','--enable-logging=stderr','--dump-dom','http://127.0.0.1:'+server.address().port+'/test'],{windowsHide:true});
let stdout='',stderr='';child.stdout.on('data',d=>stdout+=d);child.stderr.on('data',d=>stderr+=d);const timeout=setTimeout(()=>child.kill(),50000);let code;try{code=await new Promise((ok,fail)=>{child.on('close',ok);child.on('error',fail);});}finally{clearTimeout(timeout);server.close();}
const result=stdout.match(/<pre id="result">([^]*?)<\/pre>/)?.[1];if(!result?.startsWith('PASS'))console.error(stderr.slice(-3000));console.log(result??('Chrome exit '+code+' without fixture result. '+stderr.slice(-1300)));if(!result?.startsWith('PASS'))process.exitCode=1;
