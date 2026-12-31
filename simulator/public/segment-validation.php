<?php
declare(strict_types=1);
require_once __DIR__.'/continents.php';
function sg_number(mixed $n): bool { return (is_int($n)||is_float($n))&&is_finite((float)$n); }
function sg_gate(array $a,array $b,array $point,array $direction,float $width): ?float {
    $da=($a[1]-$point[0])*$direction[0]+($a[3]-$point[2])*$direction[1];$db=($b[1]-$point[0])*$direction[0]+($b[3]-$point[2])*$direction[1];
    if($da>1e-6||$db<0||$db<=$da)return null;$t=-$da/($db-$da);$x=$a[1]+($b[1]-$a[1])*$t-$point[0];$z=$a[3]+($b[3]-$a[3])*$t-$point[2];$y=$a[2]+($b[2]-$a[2])*$t;
    return abs($x*$direction[1]-$z*$direction[0])*.9144<=$width/2&&abs($y-$point[1])*.9144<=8?$t:null;
}
function sg_analyze(array $s,mixed $rows): array {
    if(!is_array($rows)||array_keys($rows)!==range(0,count($rows)-1)||count($rows)<2||count($rows)>21603)throw new RuntimeException('Invalid segment recording');
    $points=$s['points'];$n=count($points);$distance=[0.0];
    for($i=1;$i<$n;$i++)$distance[]=$distance[$i-1]+hypot($points[$i][0]-$points[$i-1][0],$points[$i][2]-$points[$i-1][2])*.9144;
    $first=1;$last=$n-2;for($i=1;$i<$n;$i++)if($distance[$i]>=8){$first=$i;break;}for($i=$n-2;$i>=0;$i--)if($distance[$n-1]-$distance[$i]>=8){$last=$i;break;}
    $tangent=static function(array $a,array $b):array{$x=$b[0]-$a[0];$z=$b[2]-$a[2];$length=hypot($x,$z);return[$x/$length,$z/$length];};
    $startDirection=$tangent($points[0],$points[$first]);$finishDirection=$tangent($points[$last],$points[$n-1]);
    $previous=null;$started=null;$progress=0.0;$work=0.0;$powerSeconds=0.0;$heartWork=0.0;$heartSeconds=0.0;$lap=$s['trial']['lap']??false;
    foreach($rows as $row){
        if(!is_array($row)||array_keys($row)!==range(0,6))throw new RuntimeException('Invalid segment sample');
        foreach(array_slice($row,0,4) as $v)if(!sg_number($v))throw new RuntimeException('Invalid segment sample');
        if($row[0]<0||$row[0]>21610||abs($row[1])>18000||$row[2]<-5000||$row[2]>10000||abs($row[3])>18000||($row[4]!==null&&(!sg_number($row[4])||$row[4]<0||$row[4]>3000))||($row[5]!==null&&(!sg_number($row[5])||$row[5]<20||$row[5]>250))||!bike_continent($row[6]))throw new RuntimeException('Invalid segment sample');
        $a=$previous;$previous=$row;if($a===null)continue;$dt=$row[0]-$a[0];$travel=sqrt(($row[1]-$a[1])**2+($row[2]-$a[2])**2+($row[3]-$a[3])**2)*.9144;
        if($dt<=0||$dt>5||$travel/$dt>45)throw new RuntimeException('Segment recording contains a gap or reset');$from=0.0;
        $starting=$started===null;
        if($starting){$cross=sg_gate($a,$row,$points[0],$startDirection,$s['gateWidth']);if($cross===null)continue;$started=$a[0]+$dt*$cross;$from=$cross;}
        $best=null;
        for($i=1;$i<$n;$i++){
            if($distance[$i]<$progress-60||$distance[$i-1]>$progress+220)continue;$p=$points[$i-1];$b=$points[$i];$dx=$b[0]-$p[0];$dz=$b[2]-$p[2];$t=max(0,min(1,(($row[1]-$p[0])*$dx+($row[3]-$p[2])*$dz)/($dx*$dx+$dz*$dz?:1)));$gap=hypot($row[1]-$p[0]-$dx*$t,$row[3]-$p[2]-$dz*$t)*.9144;
            if($best===null||$gap<$best[0])$best=[$gap,$distance[$i-1]+$t*($distance[$i]-$distance[$i-1])];
        }
        if($best===null||$best[0]>$s['corridor']||$best[1]-$progress>max(55,$travel*3+15))throw new RuntimeException('Segment recording leaves the course');$progress=max($progress,$best[1]);
        $finish=$lap
            ?(!$starting&&$progress>=$s['distance']-min(12,$s['distance']*.06)
                ?sg_gate($a,$row,$points[0],$startDirection,min($s['gateWidth'],6)):null)
            :sg_gate($a,$row,$points[$n-1],$finishDirection,$s['gateWidth']);
        $seconds=max(0,$dt*(($finish??1)-$from));
        if($a[4]!==null){$work+=$a[4]*$seconds;$powerSeconds+=$seconds;}if($a[5]!==null){$heartWork+=$a[5]*$seconds;$heartSeconds+=$seconds;}
        if($row[0]-$started>21600)throw new RuntimeException('Segment recording is too long');
        if($finish!==null&&$progress>=$s['distance']-35){$duration=$a[0]+$dt*$finish-$started;if($duration<=0)throw new RuntimeException('Invalid segment time');return['duration'=>$duration,'speed'=>$s['distance']/$duration*3.6,'average_gradient'=>$s['averageGradient'],'average_power'=>$powerSeconds>0?$work/$powerSeconds:null,'average_heart_rate'=>$heartSeconds>0?$heartWork/$heartSeconds:null];}
    }
    throw new RuntimeException('Cross both segment signs in order and follow the road');
}
