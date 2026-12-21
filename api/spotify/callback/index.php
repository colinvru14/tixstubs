<?php
/**
 * POST {code, state} → finishes connecting Spotify: the /spotify/callback page sends what Spotify gave it.
 *   200 {status: 1, ...the connection, as GET spotify/ gives it}
 *   400 {error: "expired"}     the state doesn't match the one we sent (too old, or another tab)
 *   403 {error: "not_allowed"} Spotify wouldn't let this account in: while the Spotify app is in its
 *                              Personal (development) tier, only the people added in its dashboard can use it
 *   502 {error: "failed"}      Spotify didn't answer as expected
 */
require __DIR__ . '/../../lib/bootstrap.php';
require __DIR__ . '/../../lib/spotify.php';

method('POST');
$body = json_body();
$userId = require_user();
if (!spotify_ready()) {
    respond(['status' => -1, 'error' => 'failed', 'message' => "Connecting Spotify isn't set up on this server yet."], 503);
}

// the state proves this is the answer to our own request, made from this session, in the last 10 minutes
start_session();
$auth = $_SESSION['spotify_auth'] ?? null;
unset($_SESSION['spotify_auth']);
session_write_close();
$state = $body['state'] ?? '';
if (!is_array($auth) || $state === '' || !hash_equals($auth['state'], $state) || $auth['at'] < time() - 600) {
    respond(['status' => -1, 'error' => 'expired', 'message' => 'That took too long, or started in another tab. Please try again.'], 400);
}

$failed = fn () => respond(['status' => -1, 'error' => 'failed', 'message' => "Spotify didn't answer as expected. Please try again."], 502);
$tokens = spotify_token(['grant_type' => 'authorization_code', 'code' => $body['code'] ?? '', 'redirect_uri' => $auth['redirect']]);
if (!$tokens || empty($tokens['refresh_token'])) {
    $failed();
}
[$code, $me] = spotify_get($tokens['access_token'], '/me');
if ($code === 403) {
    respond([
        'status' => -1,
        'error' => 'not_allowed',
        'message' => "Spotify hasn't let CrowdNote in for this Spotify account yet.",
    ], 403);
}
if ($code !== 200 || empty($me['id'])) {
    $failed();
}

db()->prepare(
    'INSERT INTO spotify_links (user_id, spotify_id, display_name, access_token, refresh_token, expires_at, connected_at, synced_at, broken)
     VALUES (?, ?, ?, ?, ?, ?, ?, NULL, 0)
     ON DUPLICATE KEY UPDATE spotify_id = VALUES(spotify_id), display_name = VALUES(display_name), access_token = VALUES(access_token),
       refresh_token = VALUES(refresh_token), expires_at = VALUES(expires_at), connected_at = VALUES(connected_at), synced_at = NULL, broken = 0'
)->execute([
    $userId,
    mb_substr((string) $me['id'], 0, 64),
    mb_substr((string) ($me['display_name'] ?? $me['id']), 0, 200),
    $tokens['access_token'],
    $tokens['refresh_token'],
    gmdate('Y-m-d H:i:s', time() + (int) ($tokens['expires_in'] ?? 3600)),
    utc_now(),
]);
spotify_sync($userId, $tokens['access_token']);
respond(['status' => 1] + spotify_status($userId));
