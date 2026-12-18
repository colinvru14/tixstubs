<?php
/**
 * GET ?id=<festival id>                → the festival
 * POST ?id=<festival id> {festival, start_date, end_date, location, cover_img} → updates it
 * DELETE ?id=<festival id>             → deletes it
 * Only your own festivals; anyone else's answers 404.
 */
require __DIR__ . '/../lib/bootstrap.php';
require __DIR__ . '/../lib/events.php';

$method = method('GET', 'POST', 'DELETE');
$userId = require_user();
$id = query_id();

$stmt = db()->prepare('SELECT id, festival, start_date, end_date, location, cover_img FROM festivals WHERE id = ? AND user_id = ?');
$stmt->execute([$id, $userId]);
$festival = $stmt->fetch();
if (!$festival) {
    respond(['status' => 0, 'message' => 'Festival not found'], 404);
}

if ($method === 'GET') {
    respond($festival);
}

if ($method === 'DELETE') {
    db()->prepare('DELETE FROM festivals WHERE id = ? AND user_id = ?')->execute([$id, $userId]);
    respond(['status' => 1, 'message' => 'Festival deleted']);
}

[$v, $errors] = festival_input(json_body());
if ($errors) {
    respond(['status' => 0, 'message' => implode(' ', $errors)], 422);
}
db()->prepare('UPDATE festivals SET festival = ?, start_date = ?, end_date = ?, location = ?, cover_img = ? WHERE id = ? AND user_id = ?')
    ->execute([$v['festival'], $v['start_date'], $v['end_date'], $v['location'], $v['cover_img'], $id, $userId]);
respond(['status' => 1, 'message' => 'Festival updated']);
