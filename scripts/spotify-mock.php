<?php
/**
 * A stand-in for Spotify's accounts service and Web API, for the API tests (and trying the Connect
 * Spotify flow locally without a Spotify app). Run with PHP's built-in server:
 *   php -S 127.0.0.1:8789 scripts/spotify-mock.php
 * and point the config at it: spotify_accounts_url=http://127.0.0.1:8789, spotify_api_url=http://127.0.0.1:8789/v1,
 * spotify_client_id=test-client, spotify_client_secret=test-secret.
 *
 * Codes: "good" connects Mock Listener; "stranger" is an account the Spotify app doesn't let in (403).
 * Refresh tokens: "ref-good" works; anything else has been revoked.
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
