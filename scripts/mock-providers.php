<?php
/**
 * Stand-ins for Spotify, Google, Apple and setlist.fm, for the API tests and for trying those flows locally without
 * real apps. Run with PHP's built-in server:
 *   MOCK_APPLE_PUBLIC_KEY=/path/to/key.pub php -S 127.0.0.1:8789 scripts/mock-providers.php
 * and point the config at it (see scripts/api-test.sh for the settings).
 *
 * Spotify: codes "good" (connects Mock Listener) and "stranger" (an account the Spotify app doesn't let
 * in: 403). Refresh tokens: "ref-good" works; anything else has been revoked.
 *
 * setlist.fm (setlistfm_url = http://this/setlistfm): knows every band except names with "nobody" in them.
 * Someone's attended shows: "zz fan" has 21 on two pages, "zzempty" none, "zzbroken" fails; nobody else exists.
 * Each has the same five shows (one of them empty), and the first of them for any date.
 *
 * NeedATicket (needaticket_url = http://this/needaticket) has one show, Zzband Live's in Zzcity on September 9 next year; it can't be asked about "zzdown".
 *
 * Apple's push service (apns_url = http://this/apns/production, apns_sandbox_url = .../sandbox): takes what's signed with
 * the key, and writes it to the file MOCK_APNS_LOG. A phone of all a's is only known to the sandbox, one of all d's has deleted the app.
 *
 * Google's push service (fcm_url = http://this/fcm, fcm_token_url = http://this/fcm/token): gives a pass for what's signed with the key
 * MOCK_FCM_PUBLIC_KEY belongs to, and writes messages to the file MOCK_FCM_LOG. A phone whose token starts with "gone" has deleted the app.
 *
 * Google and Apple: the sign-in pages say yes straight away, as the person named in the `mock_who`
 * cookie on this host (set it with /set-who?who=...), "alex" by default. A code is that person and the
 * nonce, so tests can also make one up: base64url({"who": "...", "nonce": "..."}). The person "dupe" has
 * the email of an existing account (dupe@example.com), "unverified" an unconfirmed email, "nonce"
 * gets the wrong nonce back. Apple's token endpoint checks the client secret's ES256 signature.
 */
$path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
header('Content-Type: application/json');

function out(int $code, array $data): void
{
    http_response_code($code);
    echo json_encode($data);
}

function artist(string $name): array
{
    $slug = strtolower(preg_replace('/[^a-z0-9]+/i', '', $name));
    return [
        'name' => $name,
        'images' => [['url' => "https://i.example.com/$slug-640.jpg", 'width' => 640], ['url' => "https://i.example.com/$slug-160.jpg", 'width' => 160]],
        'external_urls' => ['spotify' => "https://open.spotify.com/artist/$slug"],
    ];
}

$mockOrigin = 'http://' . $_SERVER['HTTP_HOST'];
$b64 = fn (string $s) => rtrim(strtr(base64_encode($s), '+/', '-_'), '=');
$unb64 = fn (string $s) => base64_decode(strtr($s, '-_', '+/'));
/** Whether an ES256 signature (64 bytes) is by the key MOCK_APPLE_PUBLIC_KEY belongs to. */
$signed = function (string $text, string $sig): bool {
    if (strlen($sig) !== 64) {
        return false;
    }
    $int = function (string $n) { $n = ltrim($n, "\0"); if (ord($n[0] ?? "\0") & 0x80) { $n = "\0" . $n; } return "\x02" . chr(strlen($n)) . $n; };
    $seq = $int(substr($sig, 0, 32)) . $int(substr($sig, 32));
    return openssl_verify($text, "\x30" . chr(strlen($seq)) . $seq, (string) file_get_contents(getenv('MOCK_APPLE_PUBLIC_KEY')), OPENSSL_ALGO_SHA256) === 1;
};

if (str_starts_with($path, '/setlistfm/')) {
    $songs = fn (array $names, bool $encore = false) => ['song' => array_map(fn ($n) => ['name' => $n], $names)] + ($encore ? ['encore' => 1] : []);
    $show = fn (string $date, array $sets) => ['eventDate' => $date, 'url' => 'https://www.setlist.fm/setlist/mock.html', 'sets' => ['set' => $sets]];
    $shows = [
        $show('10-06-2026', [['song' => [['name' => 'Walk On Tape', 'tape' => true]]], $songs(['Opener', 'Second Song', 'Deep Cut', 'Big Single']), $songs(['Closer'], true)]),
        $show('08-06-2026', []),
        $show('06-06-2026', [$songs(['Opener', 'Second Song', 'Old One', 'Big Single']), $songs(['Closer'], true)]),
        $show('04-06-2026', [$songs(['Opener', 'Big Single', 'Second Song', 'Rarity']), $songs(['Closer'], true)]),
        $show('02-06-2026', [$songs(['Second Song', 'Opener', 'Old One', 'Big Single']), $songs(['Closer'], true)]),
    ];
    $name = $_GET['artistName'] ?? '';
    if (($_SERVER['HTTP_X_API_KEY'] ?? '') !== 'mock-setlist-key') {
        out(403, ['message' => 'Forbidden']);
    } elseif (preg_match('#^/setlistfm/user/([^/]+)/attended$#', $path, $m)) {
        $who = rawurldecode($m[1]);
        $all = array_map(fn ($i) => [
            'artist' => ['name' => "ZS Attended $i"], 'eventDate' => sprintf('%02d-05-2019', $i), 'url' => "https://www.setlist.fm/setlist/zs-$i.html",
            'venue' => ['name' => 'Zz Hall', 'city' => ['name' => 'Zzville', 'country' => ['code' => 'CA']]],
        ], range(1, 21));
        $page = (int) ($_GET['p'] ?? 1);
        if ($who === 'zz fan' && $page <= 2) {
            out(200, ['itemsPerPage' => 20, 'page' => $page, 'total' => 21, 'setlist' => array_slice($all, 20 * ($page - 1), 20)]);
        } elseif ($who === 'zzbroken') {
            out(500, ['message' => 'oops']);
        } else {
            out(404, ['code' => 404, 'message' => $who === 'zzempty' ? 'not found' : "$who not found"]);
        }
    } elseif (stripos($name, 'nobody') !== false) {
        out(404, ['message' => 'not found']);
    } elseif ($path === '/setlistfm/search/artists') {
        out(200, ['artist' => [
            ['mbid' => 'tribute', 'name' => "$name Tribute", 'url' => 'https://www.setlist.fm/setlists/tribute.html'],
            ['mbid' => 'real', 'name' => $name, 'url' => 'https://www.setlist.fm/setlists/real.html'],
        ]]);
    } elseif ($path === '/setlistfm/search/setlists') {
        $city = $_GET['cityName'] ?? '';
        $set = fn (string $artist, string $venue) => ['artist' => ['name' => $artist], 'venue' => ['name' => $venue], 'url' => 'https://www.setlist.fm/setlist/' . md5($artist) . '.html'];
        if ($city === 'Zzcity') { // a festival: two pages, two stages, a club, one artist listed twice
            $all = [$set('ZZ Headliner', 'Zz Park'), $set('ZZ Headliner', 'Main Stage'), $set('Various Artists', 'Main Stage'), $set('ZZ Club Act', 'Zz Club')];
            for ($i = 1; $i <= 18; $i++) {
                $all[] = $set("ZZ Act $i", $i % 2 ? 'Main Stage' : 'Scène Verte');
            }
            $page = (int) ($_GET['p'] ?? 1);
            out(200, ['itemsPerPage' => 20, 'total' => count($all), 'setlist' => array_slice($all, 20 * ($page - 1), 20)]);
        } elseif ($city === 'Zzclubs') { // no festival that day, though a club calls its room a stage
            out(200, ['itemsPerPage' => 20, 'total' => 2, 'setlist' => [$set('ZZ Bar Band', 'Zz Bar'), $set('ZZ Room Band', 'Zz Club Main Stage')]]);
        } elseif ($city === 'Zzbroken') {
            out(500, ['message' => 'oops']);
        } elseif ($city !== '') {
            ($_GET['state'] ?? '') === 'Tennessee'
                ? out(200, ['itemsPerPage' => 20, 'total' => 1, 'setlist' => [$set('ZZ Tennessee', 'Zz Farm')]])
                : out(404, ['message' => 'not found']);
        } elseif (isset($_GET['venueName'])) {
            out(404, ['message' => 'not found']);
        } else {
            out(200, ['setlist' => [$shows[0]]]);
        }
    } elseif ($path === '/setlistfm/artist/real/setlists' && ($_GET['p'] ?? '1') === '1') {
        out(200, ['itemsPerPage' => 20, 'page' => 1, 'total' => 5, 'setlist' => $shows]);
    } else {
        out(404, ['message' => 'not found']);
    }
    return;
}

if ($path === '/geocode') { // Open-Meteo
    out(200, ($_GET['name'] ?? '') === 'Zzcity' ? ['results' => [['name' => 'Zzcity', 'latitude' => 45.5, 'longitude' => -73.6, 'admin1' => 'Quebec']]] : ['generationtime_ms' => 0.1]);
    return;
}
if ($path === '/forecast' || $path === '/archive') {
    $days = [];
    for ($d = strtotime($_GET['start_date']); $d <= strtotime($_GET['end_date']); $d += 86400) {
        $days[] = date('Y-m-d', $d);
    }
    $each = fn ($v) => array_fill(0, count($days), $v);
    out(200, ['daily' => ['time' => $days, 'weather_code' => $each(61), 'temperature_2m_max' => $each(25.6), 'temperature_2m_min' => $each(14.2),
        'precipitation_probability_max' => $each(40), 'precipitation_sum' => $each(3.1)]]);
    return;
}
$sept = (gmdate('Y') + 1) . '-09-';
$tmShow = fn (string $id, string $name, string $day, string $venue, string $city, string $status = 'onsale') => ['id' => $id, 'name' => $name, 'url' => "https://www.ticketmaster.com/event/$id",
    'dates' => ['start' => ['localDate' => $sept . $day], 'status' => ['code' => $status]],
    '_embedded' => ['venues' => [['name' => $venue, 'city' => ['name' => $city]]], 'attractions' => [['name' => 'Zz Opener'], ['name' => 'Zzband Live']]]];
$tmShows = [
    'zzshow1' => $tmShow('zzshow1', 'Zzband Live', '09', 'Zz Arena', 'Zzcity'), 'zzpark1' => $tmShow('zzpark1', 'Zzband Live - Parking', '09', 'Zz Arena Lot', 'Zzlot'),
    'zzshow2' => $tmShow('zzshow2', 'Zzband Live World Tour', '12', 'Zz Dome', 'Zztown'), 'zzoff1' => $tmShow('zzoff1', 'Zzband Live', '15', 'Zz Dome', 'Zztown', 'cancelled'),
];
if (preg_match('#^/ticketmaster/events/(\w+)\.json$#', $path, $m)) {
    isset($tmShows[$m[1]]) ? out(200, $tmShows[$m[1]]) : out(404, ['errors' => []]);
    return;
}
if ($path === '/needaticket/prices.json') {
    if (stripos($_GET['q'] ?? '', 'zzdown') !== false) {
        out(503, []);
        return;
    }
    $show = fn (string $slug, string $act, string $city) => ['name' => $act, 'performer' => $act, 'url' => "https://needaticket.net/events/$slug", 'startDate' => $sept . '09T19:30:00', 'venue' => 'Zz Arena', 'city' => $city];
    out(200, ['events' => ($_GET['from'] ?? '') === $sept . '09' ? [$show('zzband-tribute', 'Zzband Live Tribute', 'Zzcity'), $show('zzband-live-zzcity', 'Zzband Live', 'Zzcity')] : []]);
    return;
}
if ($path === '/needaticket/mcp') {
    $in = json_decode((string) file_get_contents('php://input'), true);
    if (($in['method'] ?? '') !== 'tools/call' || ($in['params']['arguments']['event_id'] ?? '') !== 'zzband-live-zzcity') {
        out(200, ['jsonrpc' => '2.0', 'id' => 1, 'result' => ['isError' => true, 'content' => []]]);
        return;
    }
    $day = fn (int $ago) => gmdate('Y-m-d', time() - $ago * 86400);
    out(200, ['jsonrpc' => '2.0', 'id' => 1, 'result' => ['structuredContent' => [
        'event' => ['fromPrice' => 88, 'priceWithFees' => 113.38, 'currency' => 'USD', 'listingsCount' => 1635, 'priceCheckedAt' => gmdate('c')],
        'history' => [['day' => $day(0), 'price' => 88], ['day' => $day(1), 'price' => 90.5], ['day' => $day(7), 'price' => 101], ['day' => $day(45), 'price' => 60]],
    ]]]);
    return;
}

if ($path === '/ticketmaster/events.json') {
    $at = substr($_GET['startDateTime'] ?? '', 0, 10);
    $on = date('Y-m-d', strtotime("$at +1 day"));
    if (stripos($_GET['keyword'] ?? '', 'zzband live') !== false) {
        out(200, ['_embedded' => ['events' => array_values($tmShows)]]);
        return;
    }
    $event = fn (string $name, string $date, string $city, array $acts) => ['name' => $name, 'url' => 'https://www.ticketmaster.ca/' . md5($name), 'dates' => ['start' => ['localDate' => $date]],
        '_embedded' => ['venues' => [['city' => ['name' => $city]]], 'attractions' => array_map(fn ($n) => ['name' => $n], $acts)]];
    out(200, ['_embedded' => ['events' => stripos($_GET['keyword'] ?? '', 'zzfest') === false ? [] : [
        $event('Someone Else in Zzcity', $on, 'Zzcity', ['Wrong Act']), $event('ZZFEST in another town', $on, 'Zzelsewhere', ['Wrong Town Act']),
        $event('ZZFEST weekend pass', $on, 'Zzcity', ['Zzfest', 'ZZ Headliner', 'ZZ Opener']),
    ]]]);
    return;
}

if (preg_match('#^/apns/(production|sandbox)/3/device/([0-9a-f]+)$#', $path, $m)) {
    $jwt = explode('.', substr($_SERVER['HTTP_AUTHORIZATION'] ?? '', 7));
    $claims = count($jwt) === 3 ? json_decode($unb64($jwt[1]), true) : [];
    $sig = count($jwt) === 3 ? $unb64($jwt[2]) : '';
    $payload = json_decode((string) file_get_contents('php://input'), true);
    [$code, $reason] = match (true) {
        ($claims['iss'] ?? '') !== 'TEAMID1234' || abs(time() - ($claims['iat'] ?? 0)) > 3600 || !$signed($jwt[0] . '.' . $jwt[1], $sig) => [403, 'InvalidProviderToken'],
        ($_SERVER['HTTP_APNS_TOPIC'] ?? '') !== 'com.example.crowdnote.app' => [400, 'BadTopic'],
        !isset($payload['aps']['alert']['title'], $payload['open']) => [400, 'PayloadEmpty'],
        $m[2][0] === 'd' => [410, 'Unregistered'],
        $m[2][0] === 'a' && $m[1] === 'production' => [400, 'BadDeviceToken'],
        default => [200, ''],
    };
    file_put_contents((string) getenv('MOCK_APNS_LOG'), "$m[1] $m[2] $code $reason " . json_encode($payload) . "\n", FILE_APPEND);
    $code === 200 ? http_response_code(200) : out($code, ['reason' => $reason]);
    return;
}

if ($path === '/fcm/token') {
    $jwt = explode('.', $_POST['assertion'] ?? '');
    $claims = count($jwt) === 3 ? json_decode($unb64($jwt[1]), true) : [];
    $fine = count($jwt) === 3 && openssl_verify("$jwt[0].$jwt[1]", $unb64($jwt[2]), (string) file_get_contents(getenv('MOCK_FCM_PUBLIC_KEY')), OPENSSL_ALGO_SHA256) === 1
        && $claims['iss'] === 'push@mock.example.com' && $claims['scope'] === 'https://www.googleapis.com/auth/firebase.messaging' && $claims['aud'] === "$mockOrigin/fcm/token"
        && $_POST['grant_type'] === 'urn:ietf:params:oauth:grant-type:jwt-bearer';
    file_put_contents((string) getenv('MOCK_FCM_LOG'), 'pass ' . ($fine ? 'given' : 'refused') . "\n", FILE_APPEND);
    $fine ? out(200, ['access_token' => 'mock-pass', 'expires_in' => 3599]) : out(400, ['error' => 'invalid_grant']);
    return;
}
if ($path === '/fcm/v1/projects/mock-project/messages:send') {
    $message = json_decode((string) file_get_contents('php://input'), true)['message'] ?? [];
    $texts = array_filter($message['data'] ?? [0], 'is_string') === ($message['data'] ?? []);
    [$code, $status] = match (true) {
        ($_SERVER['HTTP_AUTHORIZATION'] ?? '') !== 'Bearer mock-pass' => [401, 'UNAUTHENTICATED'],
        !$texts || empty($message['data']['title']) => [400, 'INVALID_ARGUMENT'],
        str_starts_with($message['token'] ?? '', 'gone') => [404, 'UNREGISTERED'],
        default => [200, ''],
    };
    file_put_contents((string) getenv('MOCK_FCM_LOG'), "$code $status " . json_encode($message, JSON_UNESCAPED_SLASHES) . "\n", FILE_APPEND);
    $code === 200 ? out(200, ['name' => 'projects/mock-project/messages/1']) : out($code, ['error' => ['code' => $code, 'status' => $code === 404 ? 'NOT_FOUND' : $status, 'details' => [['errorCode' => $status]]]]);
    return;
}

if ($path === '/set-who') {
    setcookie('mock_who', $_GET['who'] ?? 'alex', ['path' => '/']);
    out(200, ['who' => $_GET['who'] ?? 'alex']);
    return;
}

// Google and Apple sign-in pages
if ($path === '/google/auth' || $path === '/apple/auth') {
    $who = $_COOKIE['mock_who'] ?? 'alex';
    $code = $b64(json_encode(['who' => $who, 'nonce' => $_GET['nonce'] ?? '']));
    $back = $_GET['redirect_uri'] ?? '';
    if ($path === '/google/auth') {
        header('Location: ' . $back . '?' . http_build_query(['code' => $code, 'state' => $_GET['state'] ?? '']), true, 302);
        return;
    }
    // Apple answers with a form that posts itself, and gives the name (first time only, in real life)
    header('Content-Type: text/html');
    $user = json_encode(['name' => ['firstName' => 'Sam', 'lastName' => 'Lee'], 'email' => "$who@privaterelay.example.com"]);
    $field = fn ($n, $v) => '<input type="hidden" name="' . $n . '" value="' . htmlspecialchars($v) . '">';
    echo '<form method="post" action="' . htmlspecialchars($back) . '">' . $field('code', $code) . $field('state', $_GET['state'] ?? '')
        . $field('user', $user) . '</form><script>document.forms[0].submit()</script>';
    return;
}

if ($path === '/google/token' || $path === '/apple/token') {
    $apple = $path === '/apple/token';
    $issuer = $mockOrigin . ($apple ? '/apple' : '/google');
    // Apple also takes the iPhone app's bundle id, with no redirect_uri: its codes come from the phone's own sheet
    $native = $apple && ($_POST['client_id'] ?? '') === 'com.example.crowdnote.app' && !isset($_POST['redirect_uri']);
    $clientId = $apple ? ($native ? 'com.example.crowdnote.app' : 'com.example.crowdnote') : 'google-test-client';
    if (($_POST['client_id'] ?? '') !== $clientId) {
        out(401, ['error' => 'invalid_client']);
        return;
    }
    if ($apple) {
        // the client secret: an ES256 JWT from the team, for this Services ID, signed with the key
        $parts = explode('.', $_POST['client_secret'] ?? '');
        $claims = count($parts) === 3 ? json_decode($unb64($parts[1]), true) : null;
        $sig = count($parts) === 3 ? $unb64($parts[2]) : '';
        $ok = is_array($claims) && ($claims['iss'] ?? '') === 'TEAMID1234' && ($claims['sub'] ?? '') === $clientId
            && ($claims['aud'] ?? '') === $issuer && ($claims['exp'] ?? 0) > time() && $signed("$parts[0].$parts[1]", $sig);
        if (!$ok) {
            out(400, ['error' => 'invalid_client']);
            return;
        }
    } elseif (($_POST['client_secret'] ?? '') !== 'google-test-secret') {
        out(401, ['error' => 'invalid_client']);
        return;
    }
    $code = json_decode((string) $unb64($_POST['code'] ?? ''), true);
    if (!is_array($code) || ($code['who'] ?? '') === 'bad') {
        out(400, ['error' => 'invalid_grant']);
        return;
    }
    $who = (string) $code['who'];
    $claims = [
        'iss' => $issuer, 'aud' => $clientId, 'sub' => ($apple ? 'apple-' : 'google-') . $who,
        'exp' => time() + 600, 'iat' => time(),
        'nonce' => $who === 'nonce' ? 'not-the-one' : $code['nonce'],
        'email' => $who === 'dupe' ? 'Dupe@Example.com' : ($apple ? "$who@privaterelay.example.com" : "$who@example.com"),
        'email_verified' => $who === 'unverified' ? false : ($apple ? 'true' : true),
    ];
    if (!$apple) {
        $claims += ['given_name' => ucfirst($who), 'family_name' => 'Tester'];
    }
    $jwt = $b64('{"alg":"RS256"}') . '.' . $b64(json_encode($claims)) . '.' . $b64('not-checked');
    out(200, ['access_token' => 'x', 'id_token' => $jwt, 'token_type' => 'Bearer', 'expires_in' => 3600]);
    return;
}

// the consent page: says yes straight away and sends the browser back, as Spotify does
if ($path === '/authorize') {
    $back = $_GET['redirect_uri'] ?? '';
    $sep = str_contains($back, '?') ? '&' : '?';
    header('Location: ' . $back . $sep . http_build_query(['code' => 'good', 'state' => $_GET['state'] ?? '']), true, 302);
    return;
}

if ($path === '/api/token') {
    if (($_SERVER['HTTP_AUTHORIZATION'] ?? '') !== 'Basic ' . base64_encode('test-client:test-secret')) {
        out(400, ['error' => 'invalid_client']);
        return;
    }
    $grant = $_POST['grant_type'] ?? '';
    if ($grant === 'authorization_code' && in_array($_POST['code'] ?? '', ['good', 'stranger'], true)) {
        $who = $_POST['code'];
        out(200, ['access_token' => "tok-$who", 'refresh_token' => "ref-$who", 'expires_in' => 3600, 'token_type' => 'Bearer']);
    } elseif ($grant === 'refresh_token' && ($_POST['refresh_token'] ?? '') === 'ref-good') {
        out(200, ['access_token' => 'tok-good', 'expires_in' => 3600, 'token_type' => 'Bearer']);
    } else {
        out(400, ['error' => 'invalid_grant']);
    }
    return;
}

$token = preg_replace('/^Bearer\s+/', '', $_SERVER['HTTP_AUTHORIZATION'] ?? '');
if ($token === 'tok-stranger') {
    out(403, ['error' => ['status' => 403, 'message' => 'Check settings on developer.spotify.com/dashboard, the user may not be registered.']]);
    return;
}
if ($token !== 'tok-good') {
    out(401, ['error' => ['status' => 401, 'message' => 'The access token expired']]);
    return;
}

$top = [
    'short_term' => ['Arkells', 'The Beaches', 'Metric', 'A Band Ticketmaster Has Never Heard Of'],
    'medium_term' => ['Muse', 'Arkells', 'Royal Blood'],
    'long_term' => ['Coldplay', 'Muse'],
];
switch ($path) {
    case '/v1/me':
        out(200, ['id' => 'mocklistener', 'display_name' => 'Mock Listener']);
        break;
    case '/v1/me/top/artists':
        out(200, ['items' => array_map('artist', $top[$_GET['time_range'] ?? 'medium_term'] ?? [])]);
        break;
    case '/v1/me/following':
        out(200, ['artists' => ['items' => array_map('artist', ['Mother Mother', 'Arkells'])]]);
        break;
    default:
        out(404, ['error' => ['status' => 404, 'message' => 'Not found']]);
}
