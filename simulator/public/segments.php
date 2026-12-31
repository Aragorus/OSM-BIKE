<?php
declare(strict_types=1);
require_once __DIR__.'/segment-validation.php';
require_once __DIR__.'/shared-time-trials.php';
header('Cache-Control: no-store');header('Content-Type: application/json; charset=utf-8');header('X-Content-Type-Options: nosniff');
function segment_reply(array $data,int $status=200):void{http_response_code($status);echo json_encode($data,JSON_UNESCAPED_SLASHES|JSON_UNESCAPED_UNICODE);exit;}
$method=$_SERVER['REQUEST_METHOD']??'GET';if(!in_array($method,['GET','POST'],true))segment_reply(['error'=>'GET or POST required'],405);
if($method==='POST'&&isset($_SERVER['HTTP_ORIGIN'])){$o=parse_url($_SERVER['HTTP_ORIGIN']);$scheme=($_SERVER['HTTPS']??'')==='on'?'https':'http';if(($o['host']??'').(isset($o['port'])?':'.$o['port']:'')!==($_SERVER['HTTP_HOST']??'')||($o['scheme']??'')!==$scheme)segment_reply(['error'=>'Same-origin request required'],403);}
try{
    $catalog=json_decode(file_get_contents(__DIR__.'/data/segments.json'),true,512,JSON_THROW_ON_ERROR);
    $shared=__DIR__.'/.wowbike-data/shared-roads.json';
    if(is_file($shared)){
        $state=json_decode(file_get_contents($shared),true,512,JSON_THROW_ON_ERROR);
        $catalog['segments']=tt_catalog($catalog['segments'],$state['timeTrials']??[]);
    }
    if(!in_array('sqlite',PDO::getAvailableDrivers(),true))segment_reply(['error'=>'Enable PHP PDO_SQLite to use segment records'],503);
    $folder=getenv('WOWBIKE_DATA_DIR')?:__DIR__.'/.wowbike-data';if(!is_dir($folder)&&!mkdir($folder,0775,true)&&!is_dir($folder))throw new RuntimeException();
    $db=new PDO('sqlite:'.$folder.'/segments.sqlite',null,null,[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC]);$db->exec('PRAGMA busy_timeout=5000');
    $db->exec('CREATE TABLE IF NOT EXISTS segment_efforts (id TEXT PRIMARY KEY,segment_id TEXT NOT NULL,owner TEXT NOT NULL,player TEXT NOT NULL,rider_weight REAL NOT NULL,duration REAL NOT NULL,speed REAL NOT NULL,average_gradient REAL NOT NULL,average_power REAL,average_heart_rate REAL,created INTEGER NOT NULL)');
    $db->exec('CREATE INDEX IF NOT EXISTS segment_efforts_segment_time ON segment_efforts(segment_id,duration,created)');$db->exec('CREATE INDEX IF NOT EXISTS segment_efforts_owner_created ON segment_efforts(owner,created)');
    if($method==='GET'&&isset($_GET['segment'])){
        $id=$_GET['segment'];$found=false;
        foreach($catalog['segments'] as $s)if($s['id']===$id){$found=true;break;}
        if(!$found)segment_reply(['error'=>'Unknown segment'],404);
        $q=$db->prepare('SELECT player,rider_weight,duration,average_power,average_heart_rate,created FROM segment_efforts WHERE segment_id=? ORDER BY duration,created,id LIMIT 10');
        $q->execute([$id]);segment_reply(['segmentId'=>$id,'results'=>$q->fetchAll()]);
    }
    if($method==='GET'){$leaders=[];$q=$db->prepare('SELECT player,rider_weight,duration,speed,average_power,average_heart_rate,created FROM segment_efforts WHERE segment_id=? ORDER BY duration,created,id LIMIT 1');foreach($catalog['segments'] as $s){$q->execute([$s['id']]);$winner=$q->fetch()?:null;$leaders[]=['segmentId'=>$s['id'],'winner'=>$winner];}segment_reply(['leaders'=>$leaders]);}
    $stream=fopen('php://input','rb');$raw=stream_get_contents($stream,2097153);fclose($stream);if(strlen($raw)>2097152)segment_reply(['error'=>'Segment recording is too large'],413);
    try{
        $input=json_decode($raw,true,512,JSON_THROW_ON_ERROR);
        if(!is_array($input)||!is_string($input['token']??null)||!preg_match('/^[a-f0-9]{64}$/D',$input['token'])||!is_string($input['id']??null)||!preg_match('/^[a-f0-9]{32}$/D',$input['id']))throw new RuntimeException('Invalid segment session');
        $player=$input['player']??null;if(!is_string($player)||trim($player)===''||preg_match('//u',$player)!==1||preg_match_all('/./us',trim($player))>24||preg_match('/[<>\p{Cc}\p{Cf}]/u',$player)===1)throw new RuntimeException('Invalid player name');
        $weight=$input['riderWeight']??null;if(!sg_number($weight)||$weight<20||$weight>300)throw new RuntimeException('Enter your weight in kg');$weight=round($weight,1);
        $segment=null;foreach($catalog['segments'] as $s)if($s['id']===($input['segmentId']??null)){$segment=$s;break;}if($segment===null)throw new RuntimeException('Unknown segment');
        $effort=sg_analyze($segment,$input['samples']??null);
    }catch(Throwable $e){segment_reply(['error'=>$e->getMessage()],400);}
    $owner=hash('sha256',$input['token']);$now=(int)floor(microtime(true)*1000);$db->exec('BEGIN IMMEDIATE');$q=$db->prepare('SELECT owner FROM segment_efforts WHERE id=?');$q->execute([$input['id']]);$old=$q->fetch();
    if($old){$db->exec('COMMIT');if($old['owner']!==$owner)segment_reply(['error'=>'Segment result already exists'],409);segment_reply(['effort'=>$effort],201);}
    $q=$db->prepare('SELECT COUNT(*) AS n FROM segment_efforts WHERE owner=? AND created>?');$q->execute([$owner,$now-3600000]);if($q->fetch()['n']>=60){$db->exec('ROLLBACK');segment_reply(['error'=>'Too many segment results; try again later'],409);}
    $q=$db->prepare('INSERT INTO segment_efforts (id,segment_id,owner,player,rider_weight,duration,speed,average_gradient,average_power,average_heart_rate,created) VALUES (?,?,?,?,?,?,?,?,?,?,?)');$q->execute([$input['id'],$segment['id'],$owner,trim($player),$weight,$effort['duration'],$effort['speed'],$effort['average_gradient'],$effort['average_power'],$effort['average_heart_rate'],$now]);$db->exec('COMMIT');segment_reply(['effort'=>$effort],201);
}catch(Throwable){segment_reply(['error'=>'Segment storage is unavailable; check PHP PDO_SQLite and the writable data folder'],503);}
