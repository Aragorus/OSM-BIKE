<?php
declare(strict_types=1);
// Same-origin controller authorization bridge. Passwords are never stored;
// access/refresh tokens stay in the visitor's temporary PHP server session.
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
header('Content-Type: application/json; charset=utf-8');
function click_reply(int $status, array $data): void { http_response_code($status); echo json_encode($data, JSON_UNESCAPED_SLASHES); exit; }
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$action = $_GET['action'] ?? 'status';
if (!is_string($action) || !in_array($action, ['status','login','logout','solve'], true)) click_reply(404, ['error'=>'Unknown controller authorization action.']);
if (!in_array($method, ['GET','POST'], true)) click_reply(405, ['error'=>'Method not allowed.']);
$host = strtolower($_SERVER['HTTP_HOST'] ?? '');
$origin = $_SERVER['HTTP_ORIGIN'] ?? '';
if ($origin !== '') {
    $parts = parse_url($origin);
    $originHost = strtolower(($parts['host'] ?? '') . (isset($parts['port']) ? ':' . $parts['port'] : ''));
    if ($originHost !== $host || !in_array($parts['scheme'] ?? '', ['http','https'], true)) click_reply(403, ['error'=>'Same-origin request required.']);
}
if ($method === 'POST' && ($origin === '' || strtolower(trim(explode(';', $_SERVER['CONTENT_TYPE'] ?? '')[0])) !== 'application/json')) click_reply(403, ['error'=>'Same-origin JSON request required.']);
$isHttps = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || str_starts_with($origin, 'https://');
$isLocal = in_array(explode(':', $host)[0], ['127.0.0.1','localhost'], true);
if ($method === 'POST' && !$isHttps && !$isLocal) click_reply(403, ['error'=>'Open this site over HTTPS before signing in.']);
ini_set('session.use_strict_mode', '1');
ini_set('session.gc_maxlifetime', '14400');
session_name('WOWBIKE_ZWIFT');
$cookiePath = rtrim(str_replace('\\','/',dirname($_SERVER['SCRIPT_NAME'] ?? '/zwift-unlock.php')), '/') . '/';
session_set_cookie_params(['lifetime'=>0,'path'=>$cookiePath,'secure'=>$isHttps,'httponly'=>true,'samesite'=>'Strict']);
if (!session_start()) click_reply(503, ['error'=>'Controller sign-in sessions are unavailable on this server.']);
if (($_SESSION['zwift_until'] ?? 0) <= time()) unset($_SESSION['zwift_tokens'], $_SESSION['zwift_until']);
if ($method === 'GET') {
    if ($action !== 'status') click_reply(405, ['error'=>'Method not allowed.']);
    click_reply(200, ['signedIn'=>isset($_SESSION['zwift_tokens'])]);
}
if ($action === 'logout') {
    $_SESSION = [];
    session_destroy();
    setcookie('WOWBIKE_ZWIFT','',['expires'=>1,'path'=>$cookiePath,'secure'=>$isHttps,'httponly'=>true,'samesite'=>'Strict']);
    click_reply(200, ['signedIn'=>false]);
}
$raw = file_get_contents('php://input', false, null, 0, 4097);
if ($raw === false || strlen($raw) > 4096) click_reply(413, ['error'=>'Request too large.']);
try { $body = json_decode($raw, true, 32, JSON_THROW_ON_ERROR); } catch (Throwable $e) { click_reply(400, ['error'=>'Invalid request.']); }
if (!is_array($body)) click_reply(400, ['error'=>'Invalid request.']);
function click_post(string $url, string $body, array $headers): array {
    if (!function_exists('curl_init')) throw new RuntimeException('Enable the PHP cURL extension for controller activation.');
    $curl = curl_init($url); $reply = '';
    curl_setopt_array($curl, [CURLOPT_POST=>true,CURLOPT_POSTFIELDS=>$body,CURLOPT_HTTPHEADER=>$headers,CURLOPT_FOLLOWLOCATION=>false,CURLOPT_CONNECTTIMEOUT=>10,CURLOPT_TIMEOUT=>15,CURLOPT_SSL_VERIFYPEER=>true,CURLOPT_SSL_VERIFYHOST=>2,CURLOPT_PROTOCOLS=>CURLPROTO_HTTPS,CURLOPT_WRITEFUNCTION=>static function($c, string $part) use (&$reply): int { if (strlen($reply)+strlen($part)>65536) return 0; $reply.=$part; return strlen($part); }]);
    $ok = curl_exec($curl); $status = (int)curl_getinfo($curl,CURLINFO_RESPONSE_CODE); curl_close($curl);
    if ($ok === false) throw new RuntimeException('Could not reach Zwift. Please try again.');
    return [$status,$reply];
}
function click_token(array $form): array {
    $form['client_id'] = 'Zwift Game Client';
    [$status,$reply] = click_post('https://secure.zwift.com/auth/realms/zwift/protocol/openid-connect/token', http_build_query($form), ['Content-Type: application/x-www-form-urlencoded']);
    if ($status !== 200) throw new RuntimeException(in_array($status,[400,401],true) ? 'Zwift rejected sign-in. Check your account details.' : 'Zwift sign-in returned HTTP '.$status.'.');
    $data = json_decode($reply,true);
    if (!is_array($data) || !is_string($data['access_token'] ?? null) || $data['access_token']==='' || !is_string($data['refresh_token'] ?? null) || $data['refresh_token']==='') throw new RuntimeException('Zwift did not return a usable session.');
    return ['access'=>$data['access_token'],'refresh'=>$data['refresh_token'],'expires'=>time()+max(0,(int)($data['expires_in'] ?? 0))];
}
try {
    if ($action === 'login') {
        $email = $body['email'] ?? null; $password = $body['password'] ?? null;
        if (!is_string($email) || trim($email)==='' || strlen($email)>320 || !is_string($password) || $password==='' || strlen($password)>1024) click_reply(400,['error'=>'Enter your Zwift email and password.']);
        $tokens = click_token(['grant_type'=>'password','username'=>trim($email),'password'=>$password]);
        unset($password,$body,$raw); session_regenerate_id(true);
        $_SESSION['zwift_tokens']=$tokens; $_SESSION['zwift_until']=time()+14400;
        click_reply(200,['signedIn'=>true]);
    }
    if ($action === 'solve') {
        if (!isset($_SESSION['zwift_tokens'])) click_reply(401,['error'=>'Sign in to Zwift first.']);
        $frame = $body['challenge'] ?? null;
        if (!is_array($frame) || array_keys($frame)!==range(0,count($frame)-1) || count($frame)<4 || count($frame)>512 || array_slice($frame,0,3)!==[255,3,0]) click_reply(400,['error'=>'Invalid Click authorization challenge.']);
        foreach ($frame as $byte) if (!is_int($byte) || $byte<0 || $byte>255) click_reply(400,['error'=>'Invalid Click authorization challenge.']);
        for ($attempt=0;$attempt<2;$attempt++) {
            $tokens = $_SESSION['zwift_tokens'];
            if ($tokens['expires']<=time()+60) { $tokens=click_token(['grant_type'=>'refresh_token','refresh_token'=>$tokens['refresh']]); $_SESSION['zwift_tokens']=$tokens; }
            [$status,$reply]=click_post('https://us-or-rly101.zwift.com/api/d-lock-service/device/authenticate',pack('C*',...array_slice($frame,3)),['Authorization: Bearer '.$tokens['access'],'Content-Type: application/x-protobuf-lite','Accept: application/x-protobuf-lite']);
            if ($status===401 && $attempt===0) { $_SESSION['zwift_tokens']['expires']=0; continue; }
            if ($status!==200) throw new RuntimeException('Zwift controller authorization returned HTTP '.$status.'.');
            if (strlen($reply)<1 || strlen($reply)>509) throw new RuntimeException('Zwift returned an invalid controller authorization response.');
            click_reply(200,['frame'=>array_merge([255,4,0],array_values(unpack('C*',$reply)))]);
        }
        throw new RuntimeException('Zwift session expired. Sign in again.');
    }
    click_reply(405,['error'=>'Method not allowed.']);
} catch (RuntimeException $error) { click_reply(400,['error'=>$error->getMessage()]); }
catch (Throwable $error) { click_reply(500,['error'=>'Controller authorization is unavailable.']); }
