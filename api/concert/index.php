<?php
require __DIR__ . '/../lib/bootstrap.php';
require __DIR__ . '/../lib/events.php';
require __DIR__ . '/../lib/stubs.php';
require __DIR__ . '/../lib/media.php';
require __DIR__ . '/../lib/bands.php';

$method = method('GET', 'POST', 'DELETE');
$userId = require_user();
$id = query_id();

// Every query is limited to the logged-in user's own concerts.
if ($method === 'GET') {
    $stmt = db()->prepare('SELECT ' . CONCERT_COLUMNS . ' FROM concerts WHERE id = ? AND user_id = ?');
    $stmt->execute([$id, $userId]);
    $concert = $stmt->fetch();
    $concert ? respond(with_friends([concert_out($concert)], $userId)[0]) : respond(['status' => 0, 'message' => 'Concert not found'], 404);
}

// Deleting your concert takes you off its stub (the last one off removes the stub's comments too)
// and takes its rating out of the feed with the comments on it.
if ($method === 'DELETE') {
    $stmt = db()->prepare('SELECT stub_id FROM concerts WHERE id = ? AND user_id = ?');
    $stmt->execute([$id, $userId]);
    $stubId = $stmt->fetchColumn();
    if ($stubId === false) {
        respond(['status' => 0, 'message' => 'Concert not found'], 404);
    }
    db()->prepare('DELETE FROM concerts WHERE id = ? AND user_id = ?')->execute([$id, $userId]);
    db()->prepare('DELETE FROM rating_comments WHERE concert_id = ?')->execute([$id]);
    tidy_stub($stubId === null ? null : (int) $stubId);
    respond(['status' => 1, 'message' => 'Concert deleted']);
}

// POST: update the concert. A body without shared_with leaves it as it is. The rating is saved
// separately (rating/), so this leaves it alone.
$body = json_body();
[$v, $errors] = concert_input($body);
if ($errors) {
    respond(['status' => 0, 'message' => implode(' ', $errors)], 422);
}
$stmt = db()->prepare('SELECT shared_with FROM concerts WHERE id = ? AND user_id = ?');
$stmt->execute([$id, $userId]);
$current = $stmt->fetchColumn();
if ($current === false) {
    respond(['status' => 0, 'message' => 'Concert not found'], 404);
}
$sharedWith = array_key_exists('shared_with', $body) ? $v['shared_with'] : $current;
db()->prepare('UPDATE concerts SET artist = ?, artist_key = ?, shared_with = ?, date = ?, location = ?, cover_img = ? WHERE id = ? AND user_id = ?')
    ->execute([$v['artist'], band_key($v['artist']), $sharedWith, $v['date'], $v['location'], $v['cover_img'], $id, $userId]);
respond(['status' => 1, 'message' => 'Concert updated']);
