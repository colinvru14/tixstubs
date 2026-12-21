<?php
/**
 * POST {"text": "<a Ticketmaster event link, or a share message containing one>"}
 *   → {"status": 1, "match": "event" | "link", "concert": {artist, date, location, cover_img}, "duplicate": bool}
 *
 * "event": found on Ticketmaster, details are exact. "link": the show wasn't found (Ticketmaster drops
 * past events from its API), so the details were read from the link text and should be checked.
 * Nothing is saved: the app shows the details in the Add Concert form, or confirms them before saving.
 */
require __DIR__ . '/../lib/bootstrap.php';
require __DIR__ . '/../lib/ticketmaster.php';

method('POST');
$userId = require_user();

$text = json_body()['text'] ?? '';
if ($text === '' || strlen($text) > 4000) {
    respond(['status' => 0, 'message' => 'Paste a Ticketmaster event link.'], 422);
}
$link = tm_parse_link($text);
if (!$link) {
    respond(['status' => 0, 'message' => "That doesn't look like a Ticketmaster event link. Open the event on Ticketmaster and copy the link from there."], 422);
}

$result = tm_concert_from_link($link);
$concert = $result['concert'];

$duplicate = false;
if ($concert['artist'] !== '' && valid_date($concert['date'])) {
    $stmt = db()->prepare('SELECT 1 FROM concerts WHERE user_id = ? AND date = ? AND LOWER(artist) = LOWER(?) LIMIT 1');
    $stmt->execute([$userId, $concert['date'], $concert['artist']]);
    $duplicate = (bool) $stmt->fetchColumn();
}

respond(['status' => 1, 'match' => $result['match'], 'concert' => $concert, 'duplicate' => $duplicate]);
