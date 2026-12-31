import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,dirname,extname,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../public');
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.json':'application/json','.webp':'image/webp'};
const server=createServer(async(req,res)=>{
 try{
  const path=decodeURIComponent(new URL(req.url,'http://127.0.0.1').pathname);
  const target=resolve(root,'.'+(path==='/'?'/proctree-preview.html':path));
  if(!target.startsWith(root+sep)||path.split('/').some(s=>s.startsWith('.'))||extname(target)==='.php'){res.writeHead(403);return res.end();}
  const body=await readFile(target);res.writeHead(200,{'Content-Type':mime[extname(target)]??'application/octet-stream','Cache-Control':'no-cache'});res.end(body);
 }catch{res.writeHead(404);res.end('Not found');}
});
server.listen(Number(process.env.PROCTREE_PREVIEW_PORT||4189),'127.0.0.1',()=>console.log('ProcThreeTree preview: http://127.0.0.1:'+server.address().port+'/'));
