<?php
require __DIR__ . '/../lib/bootstrap.php';
require __DIR__ . '/../lib/events.php';
require __DIR__ . '/../lib/stubs.php';
require __DIR__ . '/../lib/media.php';
require __DIR__ . '/../lib/bands.php';
require __DIR__ . '/../lib/show-pages.php';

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

$stmt = db()->prepare('SELECT shared_with, artist, date, location, page_id FROM concerts WHERE id = ? AND user_id = ?');
$stmt->execute([$id, $userId]);
$current = $stmt->fetch();

if ($method === 'DELETE') {
    if (!delete_concert($id, $userId)) {
        respond(['status' => 0, 'message' => 'Concert not found'], 404);
    }
    leave_show_page($id, (int) $current['page_id']);
    respond(['status' => 1, 'message' => 'Concert deleted']);
}

// POST: update the concert. A body without shared_with leaves it as it is. The rating is saved
// separately (rating/), so this leaves it alone.
$body = json_body();
[$v, $errors] = concert_input($body);
if ($errors) {
    respond(['status' => 0, 'message' => implode(' ', $errors)], 422);
}
if ($current === false) {
    respond(['status' => 0, 'message' => 'Concert not found'], 404);
}
$sharedWith = array_key_exists('shared_with', $body) ? $v['shared_with'] : $current['shared_with'];
db()->prepare('UPDATE concerts SET artist = ?, artist_key = ?, shared_with = ?, date = ?, location = ?, cover_img = ? WHERE id = ? AND user_id = ?')
    ->execute([$v['artist'], band_key($v['artist']), $sharedWith, $v['date'], $v['location'], $v['cover_img'], $id, $userId]);
if ([$v['artist'], $v['date'], $v['location']] !== [$current['artist'], $current['date'], $current['location']]) {
    leave_show_page($id, (int) $current['page_id']); // it may be another show's now
}
respond(['status' => 1, 'message' => 'Concert updated']);
