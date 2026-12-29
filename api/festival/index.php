<?php
/**
 * GET ?id=<festival id>                → the festival
 * POST ?id=<festival id> {festival, start_date, end_date, location, cover_img} → updates it
 * DELETE ?id=<festival id>             → deletes it
 * Only your own festivals; anyone else's answers 404.
 */
require __DIR__ . '/../lib/bootstrap.php';
require __DIR__ . '/../lib/events.php';
require __DIR__ . '/../lib/stubs.php';
require __DIR__ . '/../lib/media.php';
require __DIR__ . '/../lib/festival-pages.php';

$method = method('GET', 'POST', 'DELETE');
$userId = require_user();
$id = query_id();

fill_festival_pages();
$stmt = db()->prepare('SELECT id, festival, start_date, end_date, location, cover_img, stub_id, page_id FROM festivals WHERE id = ? AND user_id = ?');
$stmt->execute([$id, $userId]);
$festival = $stmt->fetch();
if (!$festival) {
    respond(['status' => 0, 'message' => 'Festival not found'], 404);
}

if ($method === 'GET') {
    respond(with_friends([$festival], $userId, 'festivals')[0]);
}

if ($method === 'DELETE') {
    // the artists you saw there stay, as concerts of their own
    db()->prepare("UPDATE concerts SET festival_id = NULL, stage = '' WHERE festival_id = ? AND user_id = ?")->execute([$id, $userId]);
    db()->prepare('DELETE FROM festivals WHERE id = ? AND user_id = ?')->execute([$id, $userId]);
    tidy_stub($festival['stub_id']); // takes you off it; the last one off removes its photos and comments
    tidy_festival_page((int) $festival['page_id']);
    respond(['status' => 1, 'message' => 'Festival deleted']);
}

[$v, $errors] = festival_input(json_body());
if ($errors) {
    respond(['status' => 0, 'message' => implode(' ', $errors)], 422);
}
db()->prepare('UPDATE festivals SET festival = ?, start_date = ?, end_date = ?, location = ?, cover_img = ? WHERE id = ? AND user_id = ?')
    ->execute([$v['festival'], $v['start_date'], $v['end_date'], $v['location'], $v['cover_img'], $id, $userId]);
foreach (['festival', 'start_date', 'end_date', 'location'] as $field) {
    if ($v[$field] !== $festival[$field]) {
        move_festival_page($id, (int) $festival['page_id']); // it may be a different one now
        break;
    }
}
respond(['status' => 1, 'message' => 'Festival updated']);
