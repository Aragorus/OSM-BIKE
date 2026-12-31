<?php
declare(strict_types=1);
require_once __DIR__.'/continents.php';
header('Cache-Control: no-store');
header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');
function respond(array $data, int $status=200): void { http_response_code($status); echo json_encode($data, JSON_UNESCAPED_SLASHES); exit; }
function clean_text(mixed $value, int $max): bool { return is_string($value) && trim($value)!=='' && preg_match('//u',$value)===1 && preg_match('/[<>\p{Cc}\p{Cf}]/u',$value)!==1 && preg_match_all('/./us',trim($value))<=$max; }
function list_array(mixed $value): bool { return is_array($value) && ($value===[] || array_keys($value)===range(0,count($value)-1)); }
$locations=['orc','human','elf','tauren','dwarf','undead','stormwind-crit','mirage-raceway','crossroad-barrens','crossroad-goldshire','crossroad-brill','crossroad-kharanos','crossroad-razor-hill','crossroad-thelsamar','orgrimmar','ironforge','undercity','thunder-bluff','darnassus'];
foreach (bike_continents() as $id=>$continent) $locations[]='road-map-'.$id;
// Trusted shipped catalog; no user-controlled filesystem path.
$roadIndex=json_decode(file_get_contents(__DIR__.'/data/roads-index.json'),true);
$locations=array_merge($locations,$roadIndex['legacyLocations']??[]);
foreach (($roadIndex['regions']??[]) as $region) foreach (($region['settlements']??[]) as $stop) if (!($stop['unavailable']??true)) $locations[]=$stop['id'];
$method=$_SERVER['REQUEST_METHOD']??'GET';
if (!in_array($method,['GET','POST'],true)) respond(['error'=>'GET or POST required'],405);
if ($method==='POST' && isset($_SERVER['HTTP_ORIGIN'])) {
    $origin=parse_url($_SERVER['HTTP_ORIGIN']);
    $expected=($_SERVER['HTTPS']??'')==='on'?'https':'http';
    if (($origin['host']??'').(isset($origin['port'])?':'.$origin['port']:'')!==($_SERVER['HTTP_HOST']??'') || ($origin['scheme']??'')!==$expected) respond(['error'=>'Same-origin request required'],403);
}
try {
    if (!in_array('sqlite',PDO::getAvailableDrivers(),true)) respond(['error'=>'Enable PHP PDO_SQLite to use shared routes'],503);
    $folder=getenv('WOWBIKE_DATA_DIR')?:__DIR__.'/.wowbike-data';
    if (!is_dir($folder) && !mkdir($folder,0775,true) && !is_dir($folder)) throw new RuntimeException('Route storage unavailable');
    $db=new PDO('sqlite:'.$folder.'/routes.sqlite',null,null,[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC]);
    $db->exec('PRAGMA busy_timeout=5000');
    $db->exec('CREATE TABLE IF NOT EXISTS saved_routes (id TEXT PRIMARY KEY,title TEXT NOT NULL,author TEXT NOT NULL,owner TEXT NOT NULL,location TEXT NOT NULL,created INTEGER NOT NULL,duration INTEGER NOT NULL,distance REAL NOT NULL,gain REAL NOT NULL,sample_count INTEGER NOT NULL,points TEXT NOT NULL)');
    $db->exec('CREATE INDEX IF NOT EXISTS saved_routes_location_created ON saved_routes(location,created)');
    $db->exec('CREATE INDEX IF NOT EXISTS saved_routes_owner_created ON saved_routes(owner,created)');
    $columns='id,title,author,location,created,duration,distance,gain,sample_count';
    $get=function(string $id) use($db,$columns): array|false { $q=$db->prepare('SELECT '.$columns.',points FROM saved_routes WHERE id=?');$q->execute([$id]);$row=$q->fetch();if($row)$row['points']=json_decode($row['points'],true,512,JSON_THROW_ON_ERROR);return $row; };
    if ($method==='GET') {
        if(isset($_GET['id'])){if(!is_string($_GET['id'])||!preg_match('/^[a-f0-9]{32}$/D',$_GET['id']))respond(['error'=>'Invalid route'],400);$route=$get($_GET['id']);if(!$route)respond(['error'=>'Route not found'],404);respond(['route'=>$route]);}
        $location=$_GET['location']??null;$offset=filter_var($_GET['offset']??0,FILTER_VALIDATE_INT);
        if(($location!==null&&!in_array($location,$locations,true))||$offset===false||$offset<0||$offset>10000)respond(['error'=>'Invalid route filter'],400);
        $q=$db->prepare('SELECT '.$columns.' FROM saved_routes'.($location?' WHERE location=?':'').' ORDER BY created DESC,id LIMIT 50 OFFSET ?');$i=1;if($location)$q->bindValue($i++,$location,PDO::PARAM_STR);$q->bindValue($i,$offset,PDO::PARAM_INT);$q->execute();$rows=$q->fetchAll();respond(['routes'=>$rows,'nextOffset'=>count($rows)===50?$offset+50:null]);
    }
    $handle=fopen('php://input','rb');$raw=stream_get_contents($handle,2097153);fclose($handle);if(strlen($raw)>2097152)respond(['error'=>'Route recording is too large'],413);
    try{$input=json_decode($raw,true,512,JSON_THROW_ON_ERROR);}catch(Throwable){respond(['error'=>'Invalid route JSON'],400);}
    if(!is_array($input)||!is_string($input['token']??null)||!preg_match('/^[a-f0-9]{64}$/D',$input['token'])||!is_string($input['id']??null)||!preg_match('/^[a-f0-9]{32}$/D',$input['id']))respond(['error'=>'Invalid recording session'],400);
    if(!clean_text($input['title']??null,64)||!clean_text($input['author']??null,24)||!in_array($input['location']??null,$locations,true))respond(['error'=>'Invalid route name, author or location'],400);
    $points=$input['points']??null;if(!is_array($points)||!list_array($points)||count($points)<2||count($points)>21601)respond(['error'=>'Record at least two samples, up to six hours'],400);
    $routeMap=preg_match('/^road-map-(\d+)$/D',$input['location'],$m)?(int)$m[1]:null;
    $distance=0.0;$gain=0.0;
    foreach($points as $i=>$p){if(!is_array($p)||!list_array($p)||count($p)!==5)respond(['error'=>'Invalid route sample'],400);foreach($p as $n)if((!is_int($n)&&!is_float($n))||!is_finite((float)$n))respond(['error'=>'Invalid route sample'],400);if(floor($p[0])!==floatval($p[0])||$p[0]<0||$p[0]>21600||abs($p[1])>18000||$p[2]<-5000||$p[2]>10000||abs($p[3])>18000||abs($p[4])>1e9||($i===0&&$p[0]!=0))respond(['error'=>'Invalid route sample'],400);if($routeMap!==null&&!bike_packed_point($routeMap,(float)$p[1],(float)$p[3]))respond(['error'=>'Route sample is outside supplied mainland terrain'],400);if($i){$a=$points[$i-1];$dt=$p[0]-$a[0];$length=sqrt(($p[1]-$a[1])**2+($p[2]-$a[2])**2+($p[3]-$a[3])**2);if($dt<1||$length/$dt>80)respond(['error'=>'Recording contains a reset or invalid timestamps'],400);$distance+=$length*.9144;$gain+=max(0,$p[2]-$a[2])*.9144;}}
    $owner=hash('sha256',$input['token']);$now=(int)floor(microtime(true)*1000);
    $db->exec('BEGIN IMMEDIATE');
    $q=$db->prepare('SELECT owner FROM saved_routes WHERE id=?');$q->execute([$input['id']]);$old=$q->fetch();if($old){$db->exec('COMMIT');if($old['owner']!==$owner)respond(['error'=>'Route identifier is already in use'],409);respond(['route'=>$get($input['id'])],201);}
    $q=$db->prepare('SELECT COUNT(*) AS n,MAX(created) AS latest FROM saved_routes WHERE owner=?');$q->execute([$owner]);$recent=$q->fetch();if($recent['n']>=50||($recent['latest']&&$now-$recent['latest']<10000)){$db->exec('ROLLBACK');respond(['error'=>'Please wait before saving another route (50 routes per session)'],409);}
    $q=$db->prepare('INSERT INTO saved_routes (id,title,author,owner,location,created,duration,distance,gain,sample_count,points) VALUES (?,?,?,?,?,?,?,?,?,?,?)');$q->execute([$input['id'],trim($input['title']),trim($input['author']),$owner,$input['location'],$now,$points[count($points)-1][0],$distance,$gain,count($points),json_encode($points,JSON_THROW_ON_ERROR)]);$db->exec('COMMIT');respond(['route'=>$get($input['id'])],201);
} catch(Throwable $error) { respond(['error'=>'Shared route storage is unavailable; check PHP PDO_SQLite and the writable data folder'],503); }
