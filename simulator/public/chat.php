<?php
declare(strict_types=1);
header('Cache-Control: no-store');
header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');
function chat_reply(int $status,array $body): void {http_response_code($status);echo json_encode($body,JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES);exit;}
$method=$_SERVER['REQUEST_METHOD']??'GET';
if(!in_array($method,['GET','POST'],true))chat_reply(405,['error'=>'GET or POST required']);
if(isset($_SERVER['HTTP_ORIGIN'])){
    $o=parse_url($_SERVER['HTTP_ORIGIN']);$host=($o['host']??'').(isset($o['port'])?':'.$o['port']:'');
    if(strtolower($host)!==strtolower($_SERVER['HTTP_HOST']??''))chat_reply(403,['error'=>'Same-origin request required']);
}
$packet=null;$session=null;
if($method==='POST'){
    $body=file_get_contents('php://input',false,null,0,4097);
    if($body===false||strlen($body)>4096)chat_reply(413,['error'=>'Message too large']);
    $packet=json_decode($body,true);
    if(!is_array($packet)||!is_string($packet['token']??null)||!preg_match('/^[a-f0-9]{64}$/D',$packet['token']))chat_reply(400,['error'=>'Invalid rider session']);
    if(!is_string($packet['clientId']??null)||!preg_match('/^[a-f0-9]{32}$/D',$packet['clientId']))chat_reply(400,['error'=>'Invalid message ID']);
    $name=is_string($packet['name']??null)?trim(preg_replace('/\s+/u',' ',$packet['name'])??''):'';
    $length=preg_match_all('/./us',$name);
    if($name===''||$length===false||$length>24||preg_match('/[<>\p{Cc}\p{Cf}]/u',$name))chat_reply(400,['error'=>'Use a rider name of 1–24 printable characters']);
    $message=is_string($packet['message']??null)?trim($packet['message']):'';$length=preg_match_all('/./us',$message);
    if($message===''||$length===false||$length>280||preg_match('/[\p{Cc}\p{Cf}]/u',$message))chat_reply(400,['error'=>'Write a message of 1–280 printable characters']);
    $session=substr(hash('sha256',$packet['token']),0,24);
}
$dir=__DIR__.DIRECTORY_SEPARATOR.'.wowbike-data';$mask=umask(0077);$created=is_dir($dir)||@mkdir($dir,0700,true);umask($mask);
if(!$created)chat_reply(503,['error'=>'Make the .wowbike-data folder writable by PHP for world chat']);
$guard="<?php http_response_code(404); exit; ?>\n";
$mask=umask(0077);$stream=@fopen($dir.DIRECTORY_SEPARATOR.'chat.php','c+');umask($mask);
if(!$stream)chat_reply(503,['error'=>'Make the .wowbike-data folder writable by PHP for world chat']);
try{
    if(!flock($stream,LOCK_EX))throw new RuntimeException('lock');
    $raw=stream_get_contents($stream,524288);
    if($raw!==''&&!str_starts_with($raw,$guard))throw new RuntimeException('storage');
    $data=$raw!==''?json_decode(substr($raw,strlen($guard)),true):null;
    if(!is_array($data))$data=['next'=>1,'messages'=>[],'limits'=>[]];
    $now=(int)round(microtime(true)*1000);$cutoff=$now-120000;$status=200;$accepted=null;
    $data['messages']=array_values(array_filter($data['messages'],static fn($m)=>$m['created']>$cutoff));
    $data['limits']=array_filter($data['limits'],static fn($t)=>$t>$cutoff);
    if($packet!==null){
        foreach($data['messages'] as $m)if($m['session']===$session&&$m['clientId']===$packet['clientId']){$accepted=$m;break;}
        if($accepted===null){
            if(($data['limits'][$session]??0)>$now-1000)$status=429;
            else{$accepted=['id'=>$data['next']++,'session'=>$session,'clientId'=>$packet['clientId'],'name'=>$name,'message'=>$message,'created'=>$now];$data['messages'][]=$accepted;$data['limits'][$session]=$now;}
        }
    }
    $data['messages']=array_slice($data['messages'],-100);
    $json=$guard.json_encode($data,JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR);
    rewind($stream);if(!ftruncate($stream,0)||fwrite($stream,$json)!==strlen($json))throw new RuntimeException('write');
    fflush($stream);flock($stream,LOCK_UN);fclose($stream);
    $public=static fn($m)=>array_intersect_key($m,array_flip(['id','name','message','created']));
    if($status===429){header('Retry-After: 1');chat_reply(429,['error'=>'Please wait a second before sending another message.']);}
    if($packet!==null)chat_reply(201,['serverTime'=>$now,'message'=>$public($accepted)]);
    chat_reply(200,['serverTime'=>$now,'messages'=>array_map($public,$data['messages'])]);
}catch(Throwable $e){if(is_resource($stream)){flock($stream,LOCK_UN);fclose($stream);}chat_reply(503,['error'=>'World chat is temporarily unavailable. Try again shortly.']);}
