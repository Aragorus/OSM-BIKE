<?php
declare(strict_types=1);
// Fixed ADSB.lol public query. Share a small, short-lived cache between
// riders in the same area. Never forward provider credentials or headers.
header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');
header('Cache-Control: no-store');
function unavailable(int $status): never {
    http_response_code($status);
    echo '{"error":"Aircraft snapshot unavailable"}';
    exit;
}
if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'GET') unavailable(405);
function coord(string $name,int $limit): string {
    $value=$_GET[$name]??null;
    if (!is_string($value)||!preg_match('/^-?[0-9]{1,3}\.\d$/D',$value)||abs((float)$value)>$limit) unavailable(400);
    return number_format((float)$value,1,'.','');
}
$lat=coord('lat',85);
$lon=coord('lon',180);
umask(0077);
$dir=__DIR__.'/.wowbike-data';
if (!is_dir($dir)&&!@mkdir($dir,0700)&&!is_dir($dir)) unavailable(503);
$fp=@fopen($dir.'/air-positions.json','c+');
if (!$fp||!flock($fp,LOCK_EX|LOCK_NB)) unavailable(503);
$cache=json_decode(stream_get_contents($fp),true)?:[];
$key=$lat.','.$lon;
$now=time();
if (($cache[$key]['expires']??0)>$now) {
    echo json_encode($cache[$key]['data']);
    exit;
}
if (($cache['next']??0)>$now) {
    header('Retry-After: '.($cache['next']-$now));
    unavailable(429);
}
$url="https://api.adsb.lol/v2/point/$lat/$lon/15";
$context=stream_context_create(['http'=>['timeout'=>4,'follow_location'=>0,
    'header'=>"Accept: application/json\r\nUser-Agent: WOWBikeOSM/1.0\r\n"]]);
$raw=@file_get_contents($url,false,$context,0,2097152);
$result=$raw?json_decode($raw,true):null;
$code=$http_response_header[0]??'';
$cache['next']=$now+3;
if (preg_match('/\s429\s/',$code)){
    $cache['next']=$now+1800;
    foreach ($http_response_header as $line)
        if (preg_match('/^Retry-After:\s*(\d+)/i',$line,$m)) $cache['next']=$now+max(60,(int)$m[1]);
}
foreach ($cache as $k=>$entry)if ($k!=='next'&&$entry['expires']<=$now)unset($cache[$k]);
if (is_array($result['ac']??null)&&is_numeric($result['now']??null)){
    $fields=array_flip(explode(' ','hex category lat lon alt_geom alt_baro track gs seen_pos seen geom_rate baro_rate'));
    $air=[];
    foreach ($result['ac'] as $row)if (is_array($row))$air[]=array_intersect_key($row,$fields);
    $cache[$key]=['expires'=>$now+28,'data'=>['now'=>$result['now'],'ac'=>$air]];
}
rewind($fp);
ftruncate($fp,0);
fwrite($fp,json_encode($cache));
fclose($fp);
if (!isset($cache[$key])) unavailable(503);
echo json_encode($cache[$key]['data']);

