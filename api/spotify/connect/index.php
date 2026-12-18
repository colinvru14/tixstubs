<?php
/**
 * POST → {url}: the Spotify page to send the person to, to let CrowdNote read their artists.
 * Spotify sends them back to /spotify/callback with a code, which that page posts to api/spotify/callback/.
 * 503 when this server has no Spotify app set up.
 */
require __DIR__ . '/../../lib/bootstrap.php';
require __DIR__ . '/../../lib/spotify.php';

method('POST');
json_body(); // JSON only (CSRF)
require_user();
if (!spotify_ready()) {
    respond(['status' => -1, 'message' => "Connecting Spotify isn't set up on this server yet."], 503);
}

$state = bin2hex(random_bytes(16));
$redirect = spotify_redirect_uri();
start_session();
$_SESSION['spotify_auth'] = ['state' => $state, 'redirect' => $redirect, 'at' => time()];
session_write_close();

respond(['status' => 1, 'url' => spotify_authorize_url($state, $redirect)]);
