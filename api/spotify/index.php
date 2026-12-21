<?php
/**
 * The connected Spotify account.
 *   GET    → {available, connected, name, synced_at, broken, artists: [the 12 they listen to most]}
 *   POST   → reads their artists from Spotify again, then the same as GET (502 if Spotify won't answer)
 *   DELETE → disconnects: the tokens and the artists read from Spotify are deleted
 */
require __DIR__ . '/../lib/bootstrap.php';
require __DIR__ . '/../lib/spotify.php';

$method = method('GET', 'POST', 'DELETE');
$userId = require_user();

if ($method === 'DELETE') {
    spotify_disconnect($userId);
    respond(['status' => 1] + spotify_status($userId));
}
if ($method === 'POST') {
    json_body(); // JSON only (CSRF)
    if (!spotify_sync($userId)) {
        respond(['status' => -1, 'message' => "Spotify didn't answer. Try again, or connect Spotify again."] + spotify_status($userId), 502);
    }
}
respond(['status' => 1] + spotify_status($userId));
