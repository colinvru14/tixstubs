<?php
/**
 * GET ?artist=...&date=YYYY-MM-DD → {"songs": [{"name": ..., "info": ...}, ...]}
 * Looks up the setlist on setlist.fm. Runs on the server so the API key stays private
 * (and so the browser doesn't need a CORS proxy).
 */
require __DIR__ . '/../lib/bootstrap.php';

method('GET');
require_user();

$artist = trim((string) ($_GET['artist'] ?? ''));
$date = (string) ($_GET['date'] ?? '');
if ($artist === '' || mb_strlen($artist) > 200 || !valid_date($date)) {
    respond(['status' => -1, 'message' => 'artist and date (YYYY-MM-DD) are required'], 400);
}
$key = config('crowdnote', 'setlistfm_key');
if (!$key) {
    respond(['songs' => []]);
}

$url = 'https://api.setlist.fm/rest/1.0/search/setlists?' . http_build_query([
    'artistName' => $artist,
    'date' => DateTime::createFromFormat('!Y-m-d', $date)->format('d-m-Y'),
    'p' => 1,
]);
$data = fetch_json($url, ['x-api-key: ' . $key]);

$songs = [];
foreach ($data['setlist'][0]['sets']['set'] ?? [] as $set) {
    foreach ($set['song'] ?? [] as $song) {
        if (isset($song['name']) && $song['name'] !== '') {
            $songs[] = ['name' => $song['name'], 'info' => $song['info'] ?? ''];
        }
    }
}
respond(['songs' => $songs]);
