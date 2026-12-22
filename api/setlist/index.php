<?php
/**
 * GET ?artist=...&date=YYYY-MM-DD → {"songs": [{"name": ..., "info": ...}, ...], "url": its page or null}
 * Looks up the setlist on setlist.fm. Runs on the server so the API key stays private
 * (and so the browser doesn't need a CORS proxy).
 */
require __DIR__ . '/../lib/bootstrap.php';
require __DIR__ . '/../lib/setlistfm.php';

method('GET');
require_user();

$artist = trim((string) ($_GET['artist'] ?? ''));
$date = (string) ($_GET['date'] ?? '');
if ($artist === '' || mb_strlen($artist) > 200 || !valid_date($date)) {
    respond(['status' => -1, 'message' => 'artist and date (YYYY-MM-DD) are required'], 400);
}
$data = setlistfm('search/setlists', [
    'artistName' => $artist,
    'date' => DateTime::createFromFormat('!Y-m-d', $date)->format('d-m-Y'),
    'p' => 1,
]);
$url = (string) ($data['setlist'][0]['url'] ?? '');
respond([
    'songs' => array_map(fn ($s) => ['name' => $s['name'], 'info' => $s['info']], setlist_songs($data['setlist'][0] ?? [])),
    'url' => str_starts_with($url, 'https://www.setlist.fm/') ? $url : null,
]);
