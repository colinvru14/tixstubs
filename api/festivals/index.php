<?php
require __DIR__ . '/../lib/bootstrap.php';
require __DIR__ . '/../lib/events.php';

$method = method('GET', 'POST');
$userId = require_user();

if ($method === 'GET') {
    $stmt = db()->prepare('SELECT id, festival, start_date, end_date, location, cover_img FROM festivals WHERE user_id = ? ORDER BY start_date');
    $stmt->execute([$userId]);
    respond($stmt->fetchAll());
}

// POST: add a festival
[$v, $errors] = festival_input(json_body());
if ($errors) {
    respond(['status' => 0, 'message' => implode(' ', $errors)], 422);
}
db()->prepare('INSERT INTO festivals (festival, start_date, end_date, location, cover_img, user_id) VALUES (?, ?, ?, ?, ?, ?)')
    ->execute([$v['festival'], $v['start_date'], $v['end_date'], $v['location'], $v['cover_img'], $userId]);
respond(['status' => 1, 'message' => 'Festival added', 'id' => (int) db()->lastInsertId()], 201);
