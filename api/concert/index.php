<?php
require __DIR__ . '/../lib/bootstrap.php';
require __DIR__ . '/../lib/events.php';

$method = method('GET', 'POST', 'DELETE');
$userId = require_user();
$id = query_id();

// Every query is limited to the logged-in user's own concerts.
if ($method === 'GET') {
    $stmt = db()->prepare('SELECT ' . CONCERT_COLUMNS . ' FROM concerts WHERE id = ? AND user_id = ?');
    $stmt->execute([$id, $userId]);
    $concert = $stmt->fetch();
    $concert ? respond(concert_out($concert)) : respond(['status' => 0, 'message' => 'Concert not found'], 404);
}

if ($method === 'DELETE') {
    $stmt = db()->prepare('DELETE FROM concerts WHERE id = ? AND user_id = ?');
    $stmt->execute([$id, $userId]);
    $stmt->rowCount()
        ? respond(['status' => 1, 'message' => 'Concert deleted'])
        : respond(['status' => 0, 'message' => 'Concert not found'], 404);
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
db()->prepare('UPDATE concerts SET artist = ?, shared_with = ?, date = ?, location = ?, cover_img = ? WHERE id = ? AND user_id = ?')
    ->execute([$v['artist'], $sharedWith, $v['date'], $v['location'], $v['cover_img'], $id, $userId]);
respond(['status' => 1, 'message' => 'Concert updated']);
