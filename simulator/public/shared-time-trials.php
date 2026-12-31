<?php
declare(strict_types=1);
require_once __DIR__.'/continents.php';

function tt_changes(array $state): array {
    $changes=[];
    foreach($state['timeTrials']??[] as $id=>$route)$changes[]=['id'=>$id,'route'=>$route];
    return $changes;
}

function tt_catalog(array $segments,array $changes): array {
    $routes=array_column($segments,null,'id');
    foreach($changes as $id=>$route){
        if($route===null)unset($routes[$id]);
        else $routes[$id]=$route;
    }
    return array_values($routes);
}

function tt_create(mixed $input): array {
    $name=$input['name']??null;$map=$input['mapId']??null;$points=$input['points']??null;$lap=$input['lap']??false;
    if(!is_string($name)||trim($name)===''||preg_match('/[<>\p{Cc}\p{Cf}]/u',$name)!==0||preg_match_all('/./us',trim($name))>80||
        !bike_continent($map)||!is_bool($lap)||!is_array($points)||!array_is_list($points)||count($points)<2||count($points)>6000)
        throw new InvalidArgumentException('Choose a named road route with a start and finish.');
    $distance=0;$gain=0;$unit=.9144;$gradient=.3;$cumulative=[0];
    foreach($points as $i=>$p){
        if(!is_array($p)||!array_is_list($p)||count($p)!==3||
            array_filter($p,fn($v)=>!(is_int($v)||is_float($v))||!is_finite($v))||
            abs($p[0])>18000||$p[1]<-5000||$p[1]>10000||abs($p[2])>18000)
            throw new InvalidArgumentException('Invalid time trial route coordinates.');
        if(!$i)continue;
        $a=$points[$i-1];$run=hypot($p[0]-$a[0],$p[2]-$a[2])*$unit;$rise=($p[1]-$a[1])*$unit;
        if($run<.001||abs($rise)>max(4,$run*1.5))
            throw new InvalidArgumentException('The route contains a break or an impassable elevation change.');
        $distance+=$run;$gain+=max(0,$rise)*$gradient;$cumulative[]=$distance;
    }
    $a=$points[0];$b=$points[count($points)-1];
    if($distance<50||$distance>100000)throw new InvalidArgumentException('Choose a time trial at least 50 m long.');
    if($lap){
        if(count($points)<4||$a!=$b)throw new InvalidArgumentException('A lap must return to the same start flag.');
        $first=1;$last=count($points)-2;
        while($cumulative[$first]<8)$first++;
        while($distance-$cumulative[$last]<8)$last--;
        $dx=$points[$first][0]-$a[0];$dz=$points[$first][2]-$a[2];
        $fx=$b[0]-$points[$last][0];$fz=$b[2]-$points[$last][2];
        if($dx*$fx+$dz*$fz<.5*hypot($dx,$dz)*hypot($fx,$fz)||!hypot($dx,$dz)||!hypot($fx,$fz))
            throw new InvalidArgumentException('Choose a straight part of the track for the lap flag.');
    }elseif(hypot($b[0]-$a[0],$b[2]-$a[2])*$unit<30)
        throw new InvalidArgumentException('For a recorded loop, choose Make lap TT. Point-to-point trials need separate gates.');
    return ['id'=>'tt-'.bin2hex(random_bytes(16)),'name'=>trim($name),'mapId'=>$map,'version'=>1,
        'distance'=>$distance,'averageGradient'=>($b[1]-$a[1])*$unit*$gradient/$distance*100,
        'gateWidth'=>24,'corridor'=>35,'points'=>$points,
        'trial'=>['start'=>'Start gate','finish'=>$lap?'Start/finish gate':'Finish gate','gain'=>round($gain)]+($lap?['lap'=>true]:[])];
}
