<?php
declare(strict_types=1);
require_once __DIR__.'/continents.php';
require_once __DIR__.'/shared-time-trials.php';
header('Cache-Control: no-store');
header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');
function road_reply(array $body, int $status=200): never {
    http_response_code($status);
    echo json_encode($body, JSON_INVALID_UTF8_SUBSTITUTE);
    exit;
}
$method=$_SERVER['REQUEST_METHOD']??'GET';
if(!in_array($method,['GET','POST'],true))road_reply(['error'=>'Use GET or POST.'],405);
$packet=null;
if($method==='POST'){
    if(isset($_SERVER['HTTP_ORIGIN'])){
        $origin=parse_url($_SERVER['HTTP_ORIGIN']);
        $host=($origin['host']??'').(isset($origin['port'])?':'.$origin['port']:'');
        if(strtolower($host)!==strtolower($_SERVER['HTTP_HOST']??''))road_reply(['error'=>'Same-origin request required.'],403);
    }
    $raw=file_get_contents('php://input',false,null,0,8388609);
    if($raw===false||strlen($raw)>8388608)road_reply(['error'=>'Road exceeds 8 MB.'],413);
    $packet=json_decode($raw,true);
    if(!is_array($packet))road_reply(['error'=>'Invalid request.'],400);
}
umask(0077);
$dir=__DIR__.'/.wowbike-data';
if(!is_dir($dir)&&!@mkdir($dir,0700,true))road_reply(['error'=>'Shared road storage unavailable.'],503);
$lock=@fopen($dir.'/shared-roads.lock','c');
if(!$lock||!flock($lock,$method==='GET'?LOCK_SH:LOCK_EX))road_reply(['error'=>'Shared road storage unavailable.'],503);
$file=$dir.'/shared-roads.json';
$state=is_file($file)?json_decode((string)file_get_contents($file),true):['roads'=>[],'sessions'=>[],'attempts'=>[]];
if(!is_array($state))road_reply(['error'=>'Shared road storage unavailable.'],503);
function road_save(string $file,array $state): void {
    $tmp=$file.'.tmp';
    $data=json_encode($state);
    if($data===false||file_put_contents($tmp,$data)!==strlen($data)||!rename($tmp,$file))road_reply(['error'=>'Shared road storage unavailable.'],503);
}
$build='1.60.1.70862';
$state['removed']??=[];
$state['timeTrials']??=[];
function active_shared_roads(array $state): array {
    return array_values(array_filter($state['roads'],fn($road)=>
        !isset($state['removed'][$road['mapId'].':manual:'.$road['id']])));
}
function road_base(array &$state,int $map): array {
    $base=$state['network']['maps'][$map]??null;
    if(is_array($base))return $base;
    if (!empty(bike_continents()[$map]['pack'])) {
        return ['version'=>1,'build'=>'1.60.1.70862','mapId'=>$map,'nodes'=>[],'edges'=>[],'settlements'=>[]];
    }
    $base=json_decode((string)@file_get_contents(__DIR__.'/data/roads-'.$map.'.json'),true);
    if(!is_array($base)||!isset($base['edges'],$base['nodes']))road_reply(['error'=>'Road network unavailable.'],503);
    return $state['network']['maps'][$map]=$base;
}
function road_defaults(array &$state): array {
    $document=$state['network']['defaults']??null;
    if(is_array($document))return $document;
    $document=json_decode((string)@file_get_contents(__DIR__.'/data/road-patches.json'),true);
    return $state['network']['defaults']=is_array($document)?$document:['version'=>1,'build'=>'1.60.1.70862','roads'=>[]];
}
if($method==='GET'&&isset($_GET['network'])){
    $map=filter_var($_GET['network'],FILTER_VALIDATE_INT);
    if(!bike_continent($map))road_reply(['error'=>'Choose a continent.'],400);
    if(bike_pack_tiles($map)===[])road_reply(['error'=>'This continent requires a compatible mainland dataset.'],503);
    // Reading a network must never seed or overwrite an existing road snapshot.
    $graph=road_base($state,$map);$defaults=road_defaults($state);
    road_reply(['version'=>1,'build'=>$build,'roads'=>active_shared_roads($state),
        'removed'=>array_values($state['removed']),'graph'=>$graph,'defaults'=>$defaults]);
}
if($method==='GET'&&isset($_GET['timeTrials']))road_reply(['changes'=>tt_changes($state)]);
if($method==='GET')road_reply(['version'=>1,'build'=>$build,'roads'=>active_shared_roads($state),'removed'=>array_values($state['removed'])]);
function base_road_key(array $points): string {
    $coordinates=[];
    foreach($points as $point)foreach($point as $value)$coordinates[]=(int)floor($value*1000+.5);
    return 'base:'.hash('fnv1a32',implode(',',$coordinates)).':'.count($points);
}
$action=$packet['action']??'';
$now=time();
if($action==='admin on'){
    $secret=getenv('ROAD_EDITOR_PASSWORD');
    if($secret===false||$secret==='')road_reply(['error'=>'The editor password has not been configured.'],503);
    $password=$packet['password']??null;
    if(!is_string($password)||strlen($password)>256)road_reply(['error'=>'Invalid password.'],403);
    $state['attempts']=array_filter($state['attempts'],fn($a)=>$a['until']>$now);
    $ip=$_SERVER['REMOTE_ADDR']??'local';
    $attempt=$state['attempts'][$ip]??['count'=>0,'until'=>$now+60];
    if($attempt['count']>=5)road_reply(['error'=>'Too many attempts. Try again in a minute.'],429);
    $attempt['count']++;
    $state['attempts'][$ip]=$attempt;
    if(!hash_equals(hash('sha256',$secret),hash('sha256',$password))){
        road_save($file,$state);
        road_reply(['error'=>'Incorrect editor password.'],403);
    }
    unset($state['attempts'][$ip]);
    $state['sessions']=array_filter($state['sessions'],fn($expiry)=>$expiry>$now);
    $token=bin2hex(random_bytes(36));
    $state['sessions'][hash('sha256',$token)]=$now+28800;
    road_save($file,$state);
    road_reply(['token'=>$token]);
}
$auth=$_SERVER['HTTP_AUTHORIZATION']??$_SERVER['REDIRECT_HTTP_AUTHORIZATION']??'';
if(!preg_match('/^Bearer ([a-f0-9]{72})$/D',$auth,$matches))road_reply(['error'=>'Editor access required.'],403);
$key=hash('sha256',$matches[1]);
if($action==='admin off'){
    unset($state['sessions'][$key]);
    road_save($file,$state);
    road_reply(['ok'=>true]);
}
if(($state['sessions'][$key]??0)<=$now)road_reply(['error'=>'Editor access expired. Use admin on again.'],403);
if($action==='create-time-trial'){
    try{$trial=tt_create($packet['route']??null);}
    catch(InvalidArgumentException $e){road_reply(['error'=>$e->getMessage()],400);}
    $active=array_filter($state['timeTrials']);
    $samples=array_sum(array_map(fn($route)=>count($route['points']),$active));
    if(count($active)>=100||$samples+count($trial['points'])>100000)road_reply(['error'=>'Time trial capacity reached.'],409);
    $state['timeTrials'][$trial['id']]=$trial;
    road_save($file,$state);
    road_reply(['route'=>$trial,'changes'=>tt_changes($state)],201);
}
if($action==='delete-time-trial'){
    $id=$packet['id']??null;
    if(!is_string($id))road_reply(['error'=>'Time trial not found.'],404);
    if(array_key_exists($id,$state['timeTrials'])){
        if($state['timeTrials'][$id]!==null)unset($state['timeTrials'][$id]);
    }else{
        $segments=json_decode((string)file_get_contents(__DIR__.'/data/segments.json'),true);
        $route=array_column($segments['segments']??[],null,'id')[$id]??null;
        if(!isset($route['trial']))road_reply(['error'=>'Time trial not found.'],404);
        $state['timeTrials'][$id]=null;
    }
    road_save($file,$state);
    road_reply(['changes'=>tt_changes($state)]);
}
if($action==='set-time'){
    $minute=$packet['minute']??null;
    if(!is_int($minute)||$minute<0||$minute>=1440)road_reply(['error'=>'Invalid world time.'],400);
    $clockFile=$dir.'/world-clock.json';
    $previous=is_file($clockFile)?json_decode((string)file_get_contents($clockFile),true):null;
    $worldClock=['minute'=>$minute,'setAt'=>max((int)round(microtime(true)*1000),($previous['setAt']??0)+1)];
    road_save($clockFile,$worldClock);
    road_reply(['worldClock'=>$worldClock]);
}
if($action==='remove'){
    $map=$packet['mapId']??null;$roadKey=$packet['key']??null;
    if(!bike_continent($map)||!is_string($roadKey)||!preg_match('/^(?:base:[0-9a-f]{8}:[1-9][0-9]*|manual:[a-zA-Z0-9_-]{1,80})$/D',$roadKey))
        road_reply(['error'=>'Invalid road selection.'],400);
    $entry=$map.':'.$roadKey;
    if(isset($state['removed'][$entry]))road_reply(['removed'=>array_values($state['removed'])]);
    $found=false;
    if(str_starts_with($roadKey,'base:')){
        $base=road_base($state,$map);
        foreach($base['edges']??[] as $edge)if(base_road_key($edge[2])===$roadKey){$found=true;break;}
    }else{
        $defaults=road_defaults($state);
        foreach([...array_values($state['roads']),...($defaults['roads']??[])] as $saved){
            if($saved['mapId']===$map&&'manual:'.$saved['id']===$roadKey){$found=true;break;}
        }
    }
    if(!$found)road_reply(['error'=>'This road is no longer in the shared network.'],404);
    if(count($state['removed'])>=2000)road_reply(['error'=>'Shared road removal limit reached.'],409);
    $state['removed'][$entry]=['mapId'=>$map,'key'=>$roadKey];
    road_save($file,$state);
    road_reply(['removed'=>array_values($state['removed'])]);
}
if($action==='import'){
    $document=$packet['document']??null;
    if(!is_array($document)||($document['version']??null)!==1||($document['build']??null)!==$build||!is_array($document['roads']??null)||!array_is_list($document['roads'])||count($document['roads'])>1000)
        road_reply(['error'=>'Choose a Forever road-patches.json file for this build.'],400);
    $defaults=road_defaults($state);
    $known=$state['roads'];
    foreach($defaults['roads']??[] as $saved)$known[$saved['id']]=$saved;
    $pending=[];$seen=[];$samples=0;
    foreach($document['roads'] as $candidate){
        $road=read_road($candidate);$id=$road['id'];
        if(isset($seen[$id]))road_reply(['error'=>'Invalid road connection.'],400);
        $seen[$id]=true;$samples+=count($road['points']);
        if($samples>200000)road_reply(['error'=>'Too many road samples.'],400);
        if(isset($known[$id])){
            if($known[$id]!=$road)road_reply(['error'=>'A road ID has conflicting contents.'],400);
        }else $pending[$id]=$road;
    }
    $active=[...active_shared_roads($state),...array_values($pending)];
    $total=array_sum(array_map(fn($road)=>count($road['points']),$active));
    if(count($active)>1000||$total>200000)road_reply(['error'=>'Shared road capacity reached.'],409);
    foreach($pending as $id=>$road)$state['roads'][$id]=$road;
    road_save($file,$state);
    road_reply(['version'=>1,'build'=>$build,'roads'=>active_shared_roads($state),'removed'=>array_values($state['removed'])]);
}
if($action==='merge-roads'){
    $sources=$packet['sources']??null;$road=read_road($packet['road']??null);
    if(!is_array($sources)||!array_is_list($sources)||count($sources)!==2)road_reply(['error'=>'Choose two roads to merge.'],400);
    $map=$road['mapId'];$keys=[];$released=0;$samples=count($road['points']);
    $id=$road['id'];
    if(isset($state['roads'][$id])||isset($state['removed'][$map.':manual:'.$id]))road_reply(['error'=>'This road ID is already in use.'],409);
    foreach($sources as $source){
        $key=$source['key']??null;
        if(!is_string($key)||!preg_match('/^(?:base:[a-f0-9]{8}:[1-9][0-9]*|manual:[a-zA-Z0-9_-]{1,80})$/D',$key)||
            in_array($key,$keys,true)||isset($state['removed'][$map.':'.$key]))
            road_reply(['error'=>'One of the selected roads has changed. Reload the network.'],409);
        $before=null;
        if(str_starts_with($key,'base:')){
            foreach(road_base($state,$map)['edges'] as $edge)if(base_road_key($edge[2])===$key){$before=$edge[2];break;}
        }else{
            $saved=$state['roads'][substr($key,7)]??null;
            if($saved&&$saved['mapId']===$map){$before=$saved['points'];$released++;$samples-=count($before);}
            else foreach(road_defaults($state)['roads'] as $r)
                if($r['mapId']===$map&&'manual:'.$r['id']===$key){$before=$r['points'];break;}
        }
        if($before===null||$before!=($source['points']??null))road_reply(['error'=>'One of the selected roads has changed. Reload the network.'],409);
        $keys[]=$key;
    }
    $active=active_shared_roads($state);
    foreach($active as $existing)$samples+=count($existing['points']);
    if(count($active)+1-$released>1000||$samples>200000||count($state['removed'])+2>2000)
        road_reply(['error'=>'Shared road capacity reached.'],409);
    $state['roads'][$id]=$road;
    foreach($keys as $key)$state['removed'][$map.':'.$key]=['mapId'=>$map,'key'=>$key];
    road_save($file,$state);road_reply(['road'=>$road]);
}
if($action==='replace-base-road'){
    $incoming=$packet['roads']??null;$key=$packet['key']??null;
    if(!is_array($incoming)||!array_is_list($incoming)||count($incoming)<1||count($incoming)>2||
        !is_string($key)||!preg_match('/^(?:base:[a-f0-9]{8}:[1-9][0-9]*|manual:[a-zA-Z0-9_-]{1,80})$/D',$key))
        road_reply(['error'=>'Choose a road and its replacement.'],400);
    $parts=array_map('read_road',$incoming);$map=$parts[0]['mapId'];$entry=$map.':'.$key;
    if(isset($state['removed'][$entry]))road_reply(['error'=>'This base road already changed. Reload the network.'],409);
    $original=null;
    if(str_starts_with($key,'base:')){
        $base=road_base($state,$map);
        foreach($base['edges'] as $edge)if(base_road_key($edge[2])===$key){$original=$edge[2];break;}
    }else{
        foreach(road_defaults($state)['roads'] as $road)
            if($road['mapId']===$map&&'manual:'.$road['id']===$key){$original=$road['points'];break;}
    }
    if($original===null)road_reply(['error'=>'Road not found. Reload the network.'],404);
    $samples=0;$seen=[];
    foreach($parts as $part){
        $id=$part['id'];
        if($part['mapId']!==$map||isset($seen[$id])||isset($state['roads'][$id])||
            isset($state['removed'][$map.':manual:'.$id]))road_reply(['error'=>'Invalid or already used replacement road ID.'],400);
        $seen[$id]=true;$samples+=count($part['points']);
    }
    if(count($parts)===2){
        $left=$parts[0]['points'];$right=$parts[1]['points'];
        if($left[0]!=$original[0]||end($right)!=end($original)||end($left)!=$right[0])
            road_reply(['error'=>'The pieces must meet at one cut and preserve the original endpoints.'],400);
    }
    $active=active_shared_roads($state);
    foreach($active as $road)$samples+=count($road['points']);
    if(count($active)+count($parts)>1000||$samples>200000||count($state['removed'])>=2000)
        road_reply(['error'=>'Shared road capacity reached.'],409);
    foreach($parts as $part)$state['roads'][$part['id']]=$part;
    $state['removed'][$entry]=['mapId'=>$map,'key'=>$key];
    road_save($file,$state);
    road_reply(['roads'=>$parts]);
}
if($action==='split-road'){
    $parts=$packet['roads']??null;
    if(!is_array($parts)||!array_is_list($parts)||count($parts)!==2)road_reply(['error'=>'Choose two road pieces.'],400);
    [$left,$right]=array_map('read_road',$parts);
    $id=$left['id'];$new=$right['id'];$map=$left['mapId'];$prior=$state['roads'][$id]??null;
    if(!$prior||$prior['mapId']!==$map||isset($state['removed'][$map.':manual:'.$id]))
        road_reply(['error'=>'This shared road is no longer available.'],404);
    if($id!==$new&&$prior==$left&&($state['roads'][$new]??null)==$right&&!isset($state['removed'][$map.':manual:'.$new]))
        road_reply(['roads'=>[$left,$right]]);
    if(($packet['before']??null)!=$prior['points'])
        road_reply(['error'=>'This road changed on the server. Reload the network before editing it.'],409);
    if($id===$new||$right['mapId']!==$map||isset($state['roads'][$new])||isset($state['removed'][$map.':manual:'.$new])||
        $left['points'][0]!=$prior['points'][0]||end($right['points'])!=end($prior['points'])||
        end($left['points'])!=$right['points'][0])road_reply(['error'=>'The pieces must meet at one cut and preserve the original endpoints.'],400);
    $active=active_shared_roads($state);
    $samples=count($left['points'])+count($right['points'])-count($prior['points']);
    foreach($active as $road)$samples+=count($road['points']);
    if(count($active)>=1000||$samples>200000)road_reply(['error'=>'Shared road capacity reached.'],409);
    $state['roads'][$id]=$left;$state['roads'][$new]=$right;
    road_save($file,$state);
    road_reply(['roads'=>[$left,$right]]);
}
if($action==='replace-road'){
    $road=read_road($packet['road']??null);
    $id=$road['id'];$prior=$state['roads'][$id]??null;
    if(!$prior||$prior['mapId']!==$road['mapId']||isset($state['removed'][$road['mapId'].':manual:'.$id]))
        road_reply(['error'=>'This shared road is no longer available.'],404);
    if($prior==$road)road_reply(['road'=>$prior]);
    if(($packet['before']??null)!=$prior['points'])
        road_reply(['error'=>'This road changed on the server. Reload the network before editing it.'],409);
    $total=count($road['points'])-count($prior['points']);
    foreach(active_shared_roads($state) as $existing)$total+=count($existing['points']);
    if($total>200000)road_reply(['error'=>'Shared road capacity reached.'],409);
    $state['roads'][$id]=$road;
    road_save($file,$state);
    road_reply(['road'=>$road]);
}
if($action!=='publish')road_reply(['error'=>'Unknown action.'],400);
function read_road($road): array {
if(!is_array($road))road_reply(['error'=>'Invalid road connection.'],400);
$id=$road['id']??null;
$map=$road['mapId']??null;
$points=$road['points']??null;
if(!is_string($id)||!preg_match('/^[a-zA-Z0-9_-]{1,80}$/D',$id)||!bike_continent($map)||!is_array($points)||!array_is_list($points)||count($points)<2||count($points)>60000)road_reply(['error'=>'Invalid road connection.'],400);
$length=0;$last=null;
foreach($points as $point){
    if(!is_array($point)||!array_is_list($point)||count($point)!==3)road_reply(['error'=>'Invalid road coordinates.'],400);
    foreach($point as $n)if(!(is_int($n)||is_float($n))||!is_finite((float)$n))road_reply(['error'=>'Invalid road coordinates.'],400);
    if(abs($point[0])>=18000||abs($point[2])>=18000||$point[1]<=-3000||$point[1]>=5000)road_reply(['error'=>'Invalid road coordinates.'],400);
    if(!bike_packed_point($map,(float)$point[0],(float)$point[2]))road_reply(['error'=>'Road coordinates lie outside the supplied mainland.'],400);
    if($last!==null){
        $step=hypot($point[0]-$last[0],$point[2]-$last[2])*.9144;
        if($step>3)road_reply(['error'=>'Invalid road sample spacing.'],400);
        $length+=$step;
    }
    $last=$point;
}
if($length<.2||$length>100000)road_reply(['error'=>'Invalid road length.'],400);
$road=['id'=>$id,'mapId'=>$map,'points'=>$points];
return $road;
}
$road=read_road($packet['road']??null);
$id=$road['id'];$map=$road['mapId'];$points=$road['points'];
if(isset($state['removed'][$map.':manual:'.$id]))road_reply(['error'=>'This shared road was deleted.'],409);
$prior=$state['roads'][$id]??null;
if($prior!==null){
    if($prior!=$road)road_reply(['error'=>'Road ID already exists.'],409);
    road_reply(['road'=>$prior]);
}
$total=count($points);
$active=active_shared_roads($state);
foreach($active as $existing)$total+=count($existing['points']);
if(count($active)>=1000||$total>200000)road_reply(['error'=>'Shared road capacity reached.'],409);
$base=road_base($state,$map);
$paths=[];
foreach($base['edges']??[] as $edge)if(!isset($state['removed'][$map.':'.base_road_key($edge[2])]))$paths[]=$edge[2];
$defaults=road_defaults($state);
$hasMain=isset($base['source']['mainRoads']);
$incorporated=$base['source']['mainRoads']['incorporatedDefaultRepairs']??null;
foreach($defaults['roads']??[] as $existing){
    if($existing['mapId']!==$map||isset($state['removed'][$map.':manual:'.$existing['id']]))continue;
    if($hasMain&&(!is_array($incorporated)||in_array($existing['id'],$incorporated,true)))continue;
    $paths[]=$existing['points'];
}
foreach($state['roads'] as $existing)if($existing['mapId']===$map&&!isset($state['removed'][$map.':manual:'.$existing['id']]))$paths[]=$existing['points'];
[$x,$y,$z]=$points[0];$attached=false;
foreach($paths as $path){
    for($i=1,$size=count($path);$i<$size;$i++){
        $a=$path[$i-1];$b=$path[$i];
        $dx=$b[0]-$a[0];$dz=$b[2]-$a[2];
        $den=$dx*$dx+$dz*$dz;
        $t=$den>0?max(0,min(1,(($x-$a[0])*$dx+($z-$a[2])*$dz)/$den)):0;
        if(hypot($x-$a[0]-$dx*$t,$z-$a[2]-$dz*$t)*.9144<=.2&&abs($y-$a[1]-($b[1]-$a[1])*$t)*.9144<=.2){$attached=true;break 2;}
    }
}
// Admins may explicitly create an independent road from the manager.
if(!$attached&&($packet['allowUnanchored']??false)!==true)road_reply(['error'=>'Start on an existing shared road.'],400);
$state['roads'][$id]=$road;
road_save($file,$state);
road_reply(['road'=>$road]);
