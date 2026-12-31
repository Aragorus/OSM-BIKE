<?php
// Restricted same-origin relay. Never place the Datafordeler API key in JS.
$key = trim((string)getenv('GEODANMARK_API_KEY'));
header('X-Content-Type-Options: nosniff');
if (isset($_GET['config'])) {
    header('Content-Type: application/json');
    header('Cache-Control: no-store');
    echo json_encode(['geodanmark' => $key !== '' && function_exists('curl_init')]);
    exit;
}
function fail_tile($status) {
    http_response_code($status);
    header('Cache-Control: no-store');
    exit;
}
if ($key === '' || !function_exists('curl_init')) fail_tile(503);
$z = filter_input(INPUT_GET, 'z', FILTER_VALIDATE_INT);
$x = filter_input(INPUT_GET, 'x', FILTER_VALIDATE_INT);
$y = filter_input(INPUT_GET, 'y', FILTER_VALIDATE_INT);
if ($z === false || $z === null || $z < 12 || $z > 18 || $x === false || $x === null || $y === false || $y === null) fail_tile(400);
$n = 2 ** $z;
if ($x < 0 || $x >= $n || $y < 0 || $y >= $n) fail_tile(400);
$lon = 360 * ($x + 0.5) / $n - 180;
$lat = rad2deg(atan(sinh(M_PI * (1 - 2 * ($y + 0.5) / $n))));
if ($lon < 7.8 || $lon > 15.6 || $lat < 54.2 || $lat > 58.2) fail_tile(404);
$params = http_build_query([
    'apikey' => $key, 'SERVICE' => 'WMTS', 'REQUEST' => 'GetTile',
    'VERSION' => '1.0.0', 'STYLE' => 'default', 'FORMAT' => 'image/jpeg',
    'TILEMATRIXSET' => 'DFD_GoogleMapsCompatible', 'TILEMATRIX' => $z,
    'TILEROW' => $y, 'TILECOL' => $x, 'Layer' => 'orto_foraar_webm'
], '', '&', PHP_QUERY_RFC3986);
$ch = curl_init('https://wmts.datafordeler.dk/GeoDanmarkOrto/orto_foraar_webm/1.0.0/WMTS?' . $params);
$body = '';
curl_setopt_array($ch, [
    CURLOPT_FOLLOWLOCATION => false, CURLOPT_CONNECTTIMEOUT => 3,
    CURLOPT_TIMEOUT => 8, CURLOPT_PROTOCOLS => CURLPROTO_HTTPS,
    CURLOPT_WRITEFUNCTION => function ($ch, $data) use (&$body) {
        if (strlen($body) + strlen($data) > 1024 * 1024) return 0;
        $body .= $data;
        return strlen($data);
    }
]);
$ok = curl_exec($ch);
$status = curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
curl_close($ch);
if (!$ok || $status !== 200 || strlen($body) < 4 || substr($body, 0, 2) !== "\xFF\xD8" || substr($body, -2) !== "\xFF\xD9") fail_tile(502);
header('Content-Type: image/jpeg');
header('Cache-Control: max-age=86400');
echo $body;
