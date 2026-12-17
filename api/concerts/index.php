<?php
require __DIR__ . '/../lib/bootstrap.php';
require __DIR__ . '/../lib/events.php';

$method = method('GET', 'POST');
$userId = require_user();

if ($method === 'GET') {
    $stmt = db()->prepare('SELECT id, artist, shared_with, date, location, cover_img FROM concerts WHERE user_id = ? ORDER BY date');
    $stmt->execute([$userId]);
    respond($stmt->fetchAll());
}

// POST: add a concert
[$v, $errors] = concert_input(json_body());
if ($errors) {
    respond(['status' => 0, 'message' => implode(' ', $errors)], 422);
}
db()->prepare('INSERT INTO concerts (artist, shared_with, date, location, cover_img, user_id) VALUES (?, ?, ?, ?, ?, ?)')
    ->execute([$v['artist'], $v['shared_with'], $v['date'], $v['location'], $v['cover_img'], $userId]);
respond(['status' => 1, 'message' => 'Concert added', 'id' => (int) db()->lastInsertId()], 201);
