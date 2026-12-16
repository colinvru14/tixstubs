<?php
require __DIR__ . '/../lib/bootstrap.php';
require __DIR__ . '/../lib/events.php';

$method = method('GET', 'POST', 'DELETE');
$userId = require_user();
$id = query_id();

// Every query is limited to the logged-in user's own concerts.
if ($method === 'GET') {
    $stmt = db()->prepare('SELECT id, artist, date, location, cover_img FROM concerts WHERE id = ? AND user_id = ?');
    $stmt->execute([$id, $userId]);
    $concert = $stmt->fetch();
    $concert ? respond($concert) : respond(['status' => 0, 'message' => 'Concert not found'], 404);
}

if ($method === 'DELETE') {
    $stmt = db()->prepare('DELETE FROM concerts WHERE id = ? AND user_id = ?');
    $stmt->execute([$id, $userId]);
    $stmt->rowCount()
        ? respond(['status' => 1, 'message' => 'Concert deleted'])
        : respond(['status' => 0, 'message' => 'Concert not found'], 404);
}

// POST: update the concert
[$v, $errors] = concert_input(json_body());
if ($errors) {
    respond(['status' => 0, 'message' => implode(' ', $errors)], 422);
}
$stmt = db()->prepare('SELECT 1 FROM concerts WHERE id = ? AND user_id = ?');
$stmt->execute([$id, $userId]);
if (!$stmt->fetchColumn()) {
    respond(['status' => 0, 'message' => 'Concert not found'], 404);
}
db()->prepare('UPDATE concerts SET artist = ?, date = ?, location = ?, cover_img = ? WHERE id = ? AND user_id = ?')
    ->execute([$v['artist'], $v['date'], $v['location'], $v['cover_img'], $id, $userId]);
respond(['status' => 1, 'message' => 'Concert updated']);
