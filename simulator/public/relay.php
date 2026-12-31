<?php
declare(strict_types=1);
require_once __DIR__.'/continents.php';
// PHP 8+ self-hosted relay. Exact manifest routes only; no game files are cached.
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
function fail_request(int $status, string $message): void {
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['error' => $message], JSON_UNESCAPED_SLASHES);
    exit;
}
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
if (!in_array($method, ['GET', 'HEAD'], true)) fail_request(405, 'Method not allowed');
$path = $_GET['path'] ?? '';
if (!is_string($path) || strlen($path) > 120) fail_request(404, 'Unknown asset');
try {
    $packed = preg_match('#^/api/continent/(0|[1-9]\d{0,9})/(terrain|file)/([1-9]\d{0,9})$#D', $path, $pack);
    $manifest = $packed ? [] : json_decode(file_get_contents(__DIR__ . '/data/classic-manifest.json'), true, 512, JSON_THROW_ON_ERROR);
    $asset = null;
    $csv = false;
    if ($packed) {
        $asset = bike_pack_casc_asset((int)$pack[1], $pack[2], (int)$pack[3], $_GET['build'] ?? null, $_GET['revision'] ?? null);
    } elseif (preg_match('#^/api/(terrain|terrain-texture)/(?:(0|1)/)?(\d{1,2})/(\d{1,2})$#D', $path, $m)) {
        $map = $m[2] !== '' ? (int)$m[2] : 1;
        foreach ($manifest['tiles'] as $tile) {
            if (($tile['mapId'] ?? 1) === $map && $tile['x'] === (int)$m[3] && $tile['y'] === (int)$m[4]) {
                $asset = $m[1] === 'terrain' ? $tile : ($tile['texture'] ?? null);
                break;
            }
        }
    } elseif (preg_match('#^/api/minimap/(0|1)/(\d{1,2})/(\d{1,2})$#D', $path, $m)) {
        $minimaps = json_decode(file_get_contents(__DIR__ . '/data/minimap-manifest.json'), true, 512, JSON_THROW_ON_ERROR);
        if (($minimaps['build'] ?? '') !== $manifest['build']) fail_request(500, 'Minimap and terrain builds must match');
        $file = $minimaps['tiles'][$m[1] . '/' . $m[2] . '/' . $m[3]] ?? null;
        if ($file) $asset = ['url' => 'https://wago.tools/api/casc/' . $file . '?version=' . rawurlencode($manifest['build']), 'maxBytes' => 2 * 1024 * 1024];
    } elseif (preg_match('#^/api/audio/(\d{1,10})$#D', $path, $m)) {
        $audio = json_decode(file_get_contents(__DIR__ . '/data/audio-manifest.json'), true, 512, JSON_THROW_ON_ERROR);
        if (($audio['build'] ?? '') !== $manifest['build']) fail_request(500, 'Audio and terrain builds must match');
        $file = $audio['files'][$m[1]] ?? null;
        if ($file) $asset = ['url' => 'https://wago.tools/api/casc/' . $m[1] . '?version=' . rawurlencode($manifest['build']), 'maxBytes' => $file['maxBytes']];
    } elseif (preg_match('#^/api/object/(\d{1,10})$#D', $path, $m)) {
        $objects = json_decode(file_get_contents(__DIR__ . '/data/objects-manifest.json'), true, 512, JSON_THROW_ON_ERROR);
        if (($objects['build'] ?? '') !== $manifest['build']) fail_request(500, 'Object and terrain builds must match');
        $file = $objects['files'][$m[1]] ?? null;
        if ($file) $asset = ['url' => 'https://wago.tools/api/casc/' . $m[1] . '?version=' . rawurlencode($manifest['build']), 'maxBytes' => $file['maxBytes']];
    } elseif (preg_match('#^/api/creature/(\d{1,10})$#D', $path, $m)) {
        $objects = json_decode(file_get_contents(__DIR__ . '/data/objects-manifest.json'), true, 512, JSON_THROW_ON_ERROR);
        $file = $objects['creatureFiles'][$m[1]] ?? null;
        if ($file && isset($objects['creatureBuild'])) $asset = ['url' => 'https://wago.tools/api/casc/' . $m[1] . '?version=' . rawurlencode($file['build'] ?? $objects['creatureBuild']), 'maxBytes' => $file['maxBytes']];
    } elseif (preg_match('#^/api/mount/(\d{1,10})$#D', $path, $m)) {
        $mounts = json_decode(file_get_contents(__DIR__ . '/data/mount-files.json'), true, 512, JSON_THROW_ON_ERROR);
        if (($mounts['build'] ?? '') !== $manifest['build']) fail_request(500, 'Mount and terrain builds must match');
        $asset = $mounts['files'][$m[1]] ?? null;
        if ($asset) $asset['maxBytes'] = $asset['size'];
    } elseif (preg_match('#^/api/texture/(\d{1,10})$#D', $path, $m)) {
        foreach ($manifest['textures'] as $texture) if ($texture['fileDataID'] === (int)$m[1]) { $asset = $texture; break; }
    } elseif (preg_match('#^/api/sky/(clouds|sun|moon|stars)$#D', $path, $m)) {
        $asset = $manifest['sky'][$m[1]] ?? null;
    } elseif (preg_match('#^/api/sky/regional/(\d{1,10})$#D', $path, $m)) {
        $asset = $manifest['sky']['regionalFiles'][$m[1]] ?? null;
    } elseif (preg_match('#^/api/lighting/(Light|LightParams|LightData|LightSkybox|ZoneLight|ZoneLightPoint)$#D', $path, $m)) {
        $asset = ['url' => 'https://wago.tools/db2/' . $m[1] . '/csv?build=' . rawurlencode($manifest['build'])];
        $csv = true;
    }
    if (!$asset) fail_request(404, $packed ? 'Asset is not in the configured continent manifest' : 'Asset is not in the Classic manifest');
    if (!function_exists('curl_init')) fail_request(503, 'Enable the PHP cURL extension for the terrain relay');
    $url = parse_url($asset['url']);
    if (($url['scheme'] ?? '') !== 'https' || !in_array($url['host'] ?? '', ['us.cdn.blizzard.com', 'wago.tools'], true)) fail_request(502, 'Invalid asset origin');
    $headers = [];
    $body = '';
    $maxBytes = $asset['maxBytes'] ?? 4 * 1024 * 1024;
    $curl = curl_init($asset['url']);
    curl_setopt_array($curl, [
        CURLOPT_FOLLOWLOCATION => false,
        CURLOPT_CONNECTTIMEOUT => 15,
        CURLOPT_TIMEOUT => 45,
        CURLOPT_USERAGENT => 'Mozilla/5.0 AzerothCyclingSandbox/0.5',
        CURLOPT_HTTPHEADER => ['Accept-Encoding: identity'],
        CURLOPT_HEADERFUNCTION => static function ($handle, string $line) use (&$headers): int {
            if (str_contains($line, ':')) { [$key, $value] = explode(':', $line, 2); $headers[strtolower(trim($key))] = trim($value); }
            return strlen($line);
        },
        CURLOPT_WRITEFUNCTION => static function ($handle, string $bytes) use (&$body, $maxBytes): int {
            if (strlen($body) + strlen($bytes) > $maxBytes) return 0;
            $body .= $bytes;
            return strlen($bytes);
        },
    ]);
    $range = null;
    if (isset($asset['offset'])) {
        $range = $asset['offset'] . '-' . ($asset['offset'] + $asset['size'] - 1);
        curl_setopt($curl, CURLOPT_RANGE, $range);
    }
    $ok = curl_exec($curl);
    $status = (int)curl_getinfo($curl, CURLINFO_RESPONSE_CODE);
    if ($ok === false) fail_request(502, 'Upstream download failed: ' . curl_error($curl));
    if ($status === 429) { header('Retry-After: ' . ($headers['retry-after'] ?? '5')); fail_request(429, 'Asset service rate limited; retry shortly'); }
    if ($packed && $status >= 400 && $status < 500) fail_request($status, 'Continent asset source HTTP '.$status);
    if ($status < 200 || $status >= 300) fail_request(502, 'Upstream HTTP ' . $status);
    if ($range !== null && ($status !== 206 || !str_starts_with($headers['content-range'] ?? '', 'bytes ' . $range . '/'))) fail_request(502, 'CDN did not honor the asset byte range');
    if (isset($asset['size']) && strlen($body) !== $asset['size']) fail_request(502, 'CDN asset size mismatch');
    if ($csv && !in_array('ID', explode(',', trim(strtok($body, "\n"))), true)) fail_request(502, 'Invalid Classic lighting table');
    if (isset($_GET['asset'])) header('Cache-Control: public, max-age=31536000, immutable');
    header('Content-Type: ' . ($csv ? 'text/csv; charset=utf-8' : 'application/octet-stream'));
    header('Content-Length: ' . strlen($body));
    if ($method !== 'HEAD') echo $body;
} catch (Throwable $error) {
    fail_request(500, 'Relay configuration error');
}
