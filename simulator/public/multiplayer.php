<?php
declare(strict_types=1);
require_once __DIR__.'/continents.php';
// Small shared-hosting presence service. No accounts or long-running process.
header('Cache-Control: no-store');
header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');
function reply(int $status, array $body): void { http_response_code($status); echo json_encode($body, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES); exit; }
$method = $_SERVER['REQUEST_METHOD'] ?? '';
$readOnly = $method === 'GET';
if (!$readOnly && $method !== 'POST') reply(405, ['error' => 'GET or POST required']);
if (isset($_SERVER['HTTP_ORIGIN'])) {
    $origin = parse_url($_SERVER['HTTP_ORIGIN']);
    $host = ($origin['host'] ?? '') . (isset($origin['port']) ? ':' . $origin['port'] : '');
    if (strtolower($host) !== strtolower($_SERVER['HTTP_HOST'] ?? '')) reply(403, ['error' => 'Same-origin request required']);
}
$id = ''; $leave = false; $includeChat = false; $rtc = null; $knownFaces = null;
if (!$readOnly) {
$body = file_get_contents('php://input', false, null, 0, 262145);
if ($body === false || strlen($body) > 262144) reply(413, ['error' => 'Rider update too large']);
$packet = json_decode($body, true);
if (!is_array($packet) || !is_string($packet['token'] ?? null) || !preg_match('/^[a-f0-9]{64}$/D', $packet['token'])) reply(400, ['error' => 'Invalid rider session']);
$includeChat = ($packet['chat'] ?? false) === true;
$rtc = $packet['rtc'] ?? null;
if ($rtc !== null && (!is_array($rtc) || count($rtc) > 15)) reply(400, ['error' => 'Invalid WebRTC signals']);
if ($rtc === null && strlen($body) > 28672) reply(413, ['error' => 'Rider update too large']);
$id = substr(hash('sha256', $packet['token']), 0, 24);
$leave = ($packet['leave'] ?? false) === true;
if (!$leave) {
    $name = is_string($packet['name'] ?? null) ? trim(preg_replace('/\s+/u', ' ', $packet['name']) ?? '') : '';
    $length = preg_match_all('/./us', $name);
    if ($name === '' || $length === false || $length > 24 || preg_match('/[<>\p{Cc}\p{Cf}]/u', $name)) reply(400, ['error' => 'Use a rider name of 1–24 printable characters']);
    $sequence = $packet['sequence'] ?? null;
    if (!is_int($sequence) || $sequence < 0 || $sequence > 1000000000) reply(400, ['error' => 'Invalid rider sequence']);
    $state = $packet['state'] ?? null;
    if (!is_array($state)) reply(400, ['error' => 'Missing rider state']);
    $map = $state['map'] ?? 1;
    $room = $state['room'] ?? 'world';
    $earth = $map === 25833 && $room === 'earth';
    if (!$earth && !bike_continent($map)) reply(400, ['error' => 'Invalid rider continent']);
    if (!$earth && !in_array($room, ['world', 'stormwind-crit', 'mirage-raceway'], true)) reply(400, ['error' => 'Invalid ride location']);
    $clean = ['map' => $map, 'room' => $room];
    if (array_key_exists('areaId', $state)) {
        if (!is_int($state['areaId']) || $state['areaId'] < 0 || $state['areaId'] > 10000000) reply(400, ['error' => 'Invalid rider area']);
        $clean['areaId'] = $state['areaId'];
    }
    $positionFields = $earth ? ['lat'=>[-85,85], 'lon'=>[-180,180], 'elevation'=>[-12000,12000]] : ['x'=>[-18000,18000], 'y'=>[-5000,10000], 'z'=>[-18000,18000]];
    foreach ($positionFields + ['heading'=>[-1e9,1e9], 'speed'=>[-3,60], 'incline'=>[-90,90], 'steering'=>[-1,1]] as $key => $bounds) {
        $value = $state[$key] ?? null;
        if ((!is_float($value) && !is_int($value)) || !is_finite((float)$value) || $value < $bounds[0] || $value > $bounds[1]) reply(400, ['error' => 'Invalid rider ' . $key]);
        $clean[$key] = $value;
    }
    if (!is_bool($state['pedalling'] ?? null) || !is_bool($state['visible'] ?? null)) reply(400, ['error' => 'Invalid rider animation']);
    if (array_key_exists('aero', $state)) {
        $aero = $state['aero'];
        if ((!is_float($aero) && !is_int($aero)) || !is_finite((float)$aero) || $aero < 0 || $aero > 150) reply(400, ['error' => 'Invalid rider aero']);
        $clean['aero'] = $aero;
    }
    if (array_key_exists('paint', $state)) {
        if (!in_array($state['paint'], ['original', 'luxter-venice', 'luxter-blue', 'luxter-red-black', 'green-purple'], true)) reply(400, ['error' => 'Invalid bike paint']);
        $clean['paint'] = $state['paint'];
    }
    if (array_key_exists('bikeLean', $state)) {
        if (!is_bool($state['bikeLean'])) reply(400, ['error' => 'Invalid bike lean state']);
        $clean['bikeLean'] = $state['bikeLean'];
    }
    if (array_key_exists('bikeLights', $state)) {
        if (!is_bool($state['bikeLights'])) reply(400, ['error' => 'Invalid bike light state']);
        $clean['bikeLights'] = $state['bikeLights'];
    }
    if (array_key_exists('cadence', $state)) {
        $cadence = $state['cadence'];
        if ($cadence !== null && ((!is_float($cadence) && !is_int($cadence)) || !is_finite((float)$cadence) || $cadence < 0 || $cadence > 400)) reply(400, ['error' => 'Invalid rider cadence']);
        $clean['cadence'] = $cadence;
    }
    $clean['heading'] = atan2(sin($clean['heading']), cos($clean['heading']));
    if (in_array($state['mount'] ?? null, ['horse', 'ram', 'nightsaber', 'mechanostrider', 'wolf', 'raptor', 'kodo', 'skeletal-horse'], true)) $clean['mount'] = $state['mount'];
    $clean['pedalling'] = $state['pedalling']; $clean['visible'] = $state['visible'];
    $knownFaces = $packet['knownFaces'] ?? null;
    if ($knownFaces !== null) {
        if (!is_array($knownFaces) || count($knownFaces) > 16) reply(400, ['error' => 'Invalid known face revisions']);
        foreach ($knownFaces as $key => $revision) {
            if (!preg_match('/^[a-f0-9]{24}$/D', (string)$key) || !is_string($revision) ||
                !preg_match('/^[a-f0-9]{24}$/D', $revision)) reply(400, ['error' => 'Invalid known face revisions']);
        }
    }
    $faceRevision = $packet['faceRevision'] ?? null;
    $faceTexture = $packet['faceTexture'] ?? null;
    if ($faceRevision !== null && (!is_string($faceRevision) || !preg_match('/^[a-f0-9]{24}$/D', $faceRevision)))
        reply(400, ['error' => 'Invalid face revision']);
    if ($faceTexture !== null) {
        $prefix = 'data:image/jpeg;base64,';
        if ($faceRevision === null || !is_string($faceTexture) || strlen($faceTexture) > 24576 ||
            !str_starts_with($faceTexture, $prefix . '/9j/')) reply(400, ['error' => 'Invalid face texture']);
        $decoded = base64_decode(substr($faceTexture, strlen($prefix)), true);
        $dimensions = $decoded === false ? false : @getimagesizefromstring($decoded);
        if (!$dimensions || !str_ends_with($decoded, "\xff\xd9") ||
            $dimensions[0] !== $dimensions[1] || !in_array($dimensions[0], [96, 192], true) || $dimensions[2] !== IMAGETYPE_JPEG)
            reply(400, ['error' => 'Invalid face texture']);
    }
    if ($clean['visible'] && $faceRevision !== null) {
        $clean['faceRevision'] = $faceRevision;
        if ($faceTexture !== null) $clean['faceTexture'] = $faceTexture;
    }
}
}
$now = (int)round(microtime(true) * 1000);
// Keep presence with the shared website files, not a machine-local temp directory.
// The PHP guard also protects the state on hosts which ignore .htaccess files.
$directory = __DIR__ . DIRECTORY_SEPARATOR . '.wowbike-data';
$mask = umask(0077); $created = is_dir($directory) || @mkdir($directory, 0700, true); umask($mask);
if (!$created) reply(503, ['error' => 'Make the .wowbike-data folder writable by PHP for multiplayer']);
$file = $directory . DIRECTORY_SEPARATOR . 'presence.php';
$guard = "<?php http_response_code(404); exit; ?>\n";
$mask = umask(0077); $stream = @fopen($file, 'c+'); umask($mask);
if (!$stream) reply(503, ['error' => 'Make the .wowbike-data folder writable by PHP for multiplayer']);
try {
    if (!flock($stream, LOCK_EX)) throw new RuntimeException('lock');
    $stored = stream_get_contents($stream, 524288);
    if ($stored !== '' && !str_starts_with($stored, $guard)) throw new RuntimeException('Invalid presence storage');
    $riders = json_decode($stored !== '' ? substr($stored, strlen($guard)) : '{}', true);
    if (!is_array($riders)) $riders = [];
    foreach ($riders as $key => $rider) if (($rider['updated'] ?? 0) < $now - 20000) unset($riders[$key]);
    if ($leave) unset($riders[$id]);
    elseif (!$readOnly) {
        $old = $riders[$id] ?? null;
        if (!$old && count($riders) >= 16) { flock($stream, LOCK_UN); fclose($stream); reply(429, ['error' => 'This ride is full (16 riders). Try again shortly.']); }
        if (!$old || ($sequence > $old['sequence'] && $now - $old['updated'] >= 100)) {
            if (isset($clean['faceRevision'], $old['state']['faceTexture']) && !isset($clean['faceTexture']) &&
                $clean['faceRevision'] === $old['state']['faceRevision']) $clean['faceTexture'] = $old['state']['faceTexture'];
            $riders[$id] = ['id'=>$id, 'name'=>$name, 'state'=>$clean, 'sequence'=>$sequence, 'updated'=>$now];
        }
    }
    $json = $guard . json_encode($riders, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
    rewind($stream); if (!ftruncate($stream, 0) || fwrite($stream, $json) !== strlen($json)) throw new RuntimeException('write');
    // Signaling shares the presence lock, but stays outside the shared rider records.
    $rtcReply = [];
    if ($rtc !== null && !$leave && ($riders[$id]['state']['room'] ?? '') !== 'earth' && isset($riders[$id]) && $riders[$id]['state']['visible']) {
        $signalFile = $directory . DIRECTORY_SEPARATOR . 'rider-links.php';
        $raw = is_file($signalFile) ? @file_get_contents($signalFile, false, null, 0, 3700000) : false;
        $links = is_string($raw) && str_starts_with($raw, $guard)
            ? json_decode(substr($raw, strlen($guard)), true) : [];
        if (!is_array($links)) $links = [];
        foreach ($links as $from => $link) {
            $position = $riders[$from]['state'] ?? null;
            if (!$position || !$position['visible'] || $link['expires'] <= $now ||
                $link['map'] !== ($position['map'] ?? 1) || $link['room'] !== ($position['room'] ?? 'world')) unset($links[$from]);
        }
        $linked = [];
        foreach ($rtc as $signal) {
            $to = $signal['to'] ?? null;
            $nonce = $signal['nonce'] ?? null;
            $sdp = $signal['sdp'] ?? null;
            $type = $signal['type'] ?? null;
            if (!is_string($to) || !isset($riders[$to]) || $id === $to ||
                !is_string($nonce) || !preg_match('/^[a-f0-9]{24}$/D', $nonce) ||
                !is_string($sdp) || strlen($sdp) > 8192 || !str_starts_with($sdp, 'v=0') ||
                $type !== (strcmp($id, $to) < 0 ? 'offer' : 'answer')) continue;
            $position = $riders[$to]['state'];
            if (!$position['visible'] || ($position['map'] ?? 1) !== $map ||
                ($position['room'] ?? 'world') !== $room) continue;
            $linked[$to] = ['from'=>$id, 'nonce'=>$nonce, 'sdp'=>$sdp, 'type'=>$type];
        }
        $links[$id] = ['map'=>$map, 'room'=>$room, 'expires'=>$now + 10000, 'outgoing'=>$linked];
        $peers = []; $signals = [];
        foreach ($links as $from => $link) {
            if ($from === $id || $link['map'] !== $map || $link['room'] !== $room) continue;
            $peers[] = $from;
            if (isset($link['outgoing'][$id])) $signals[] = $link['outgoing'][$id];
        }
        $encoded = json_encode($links, JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE);
        $mask = umask(0077);
        $temporary = $directory . DIRECTORY_SEPARATOR . 'rider-links-next.php';
        $payload = $guard . $encoded;
        if (@file_put_contents($temporary, $payload) === strlen($payload) && @rename($temporary, $signalFile)) {
            $rtcReply = ['rtcPeers'=>$peers, 'rtcSignals'=>$signals];
        } else @unlink($temporary);
        umask($mask);
    }
    fflush($stream); flock($stream, LOCK_UN); fclose($stream);
    $online = array_values(array_map(static fn($r)=>['id'=>$r['id'], 'name'=>$r['name'], 'map'=>$r['state']['map'] ?? 1, 'room'=>$r['state']['room'] ?? 'world', 'areaId'=>$r['state']['areaId'] ?? 0, 'updated'=>$r['updated']], $riders));
    if ($readOnly) reply(200, ['serverTime'=>$now, 'online'=>$online]);
    // Chat rides on the presence response: no separate GET every two seconds.
    // Release presence first, then read chat under its own shared lock.
    $messages = null;
    if ($includeChat && !$leave) {
        $chatStream = @fopen($directory . DIRECTORY_SEPARATOR . 'chat.php', 'r');
        if (!$chatStream) $messages = [];
        elseif (flock($chatStream, LOCK_SH)) {
            $chatRaw = stream_get_contents($chatStream, 524288);
            $chatData = is_string($chatRaw) && str_starts_with($chatRaw, $guard) ? json_decode(substr($chatRaw, strlen($guard)), true) : null;
            if (is_array($chatData) && is_array($chatData['messages'] ?? null)) {
                $messages = array_values(array_map(static fn($m)=>array_intersect_key($m,array_flip(['id','name','message','created'])),array_filter($chatData['messages'],static fn($m)=>($m['created'] ?? 0)>$now-120000)));
            }
            flock($chatStream, LOCK_UN);
        }
        if (is_resource($chatStream)) fclose($chatStream);
    }
    $self = $riders[$id]['state'] ?? [];
    $nearby = [];
    foreach ($riders as $rider) {
        if ($leave || $rider['id'] === $id || (!$leave && (($rider['state']['map'] ?? 1) !== $map ||
            ($rider['state']['room'] ?? 'world') !== $room))) continue;
        if (!$leave && $room === 'earth') {
            $other = $rider['state'];
            if (!isset($self['lat'], $self['lon'], $other['lat'], $other['lon'])) continue;
            $h = sin(deg2rad($other['lat']-$self['lat'])/2)**2 + cos(deg2rad($self['lat']))*cos(deg2rad($other['lat']))*sin(deg2rad($other['lon']-$self['lon'])/2)**2;
            if ($h > sin(5000/(2*6371008.8))**2) continue;
        }
        $revision = $rider['state']['faceRevision'] ?? null;
        $texture = $rider['state']['faceTexture'] ?? null;
        unset($rider['state']['faceRevision'], $rider['state']['faceTexture']);
        if ($knownFaces !== null && $rider['state']['visible'] && $texture !== null) {
            $rider['faceRevision'] = $revision;
            if (($knownFaces[$rider['id']] ?? null) !== $revision) $rider['faceTexture'] = $texture;
        }
        $nearby[] = $rider;
    }
    // Writers rename a complete clock file under the admin lock.
    $clockFile = $directory . DIRECTORY_SEPARATOR . 'world-clock.json';
    $clock = is_file($clockFile) ? json_decode((string)@file_get_contents($clockFile), true) : null;
    reply(200, [...$rtcReply, ...($messages !== null ? ['messages'=>$messages] : []),
        ...(isset($self['faceTexture']) ? ['faceRevision'=>$self['faceRevision']] : []),
        'id'=>$id, 'serverTime'=>$now, 'worldClock'=>$clock, 'online'=>$online, 'riders'=>$nearby]);
} catch (Throwable $error) { if (is_resource($stream)) { flock($stream, LOCK_UN); fclose($stream); } reply(503, ['error'=>'Multiplayer is temporarily unavailable']); }
