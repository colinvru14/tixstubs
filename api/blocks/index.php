<?php
/**
 * People you've blocked (see lib/safety.php for what that does).
 *   GET → {"blocked": [{id, fname, lname, photo}]}
 *   POST {"username": "..."} or {"post_id": <a rating you can see>} or {"festival_post": <id>} → blocks them. A stranger's username isn't known,
 *     so from the feed it goes by the rating.
 *   DELETE ?id=<from the list> → unblocks. You aren't friends again by itself.
 */
require __DIR__ . '/../lib/bootstrap.php';
require __DIR__ . '/../lib/feed.php';

$method = method('GET', 'POST', 'DELETE');
$userId = require_user();

if ($method === 'GET') {
    $stmt = db()->prepare('SELECT b.id, u.fname, u.lname, u.photo FROM blocks b JOIN users u ON u.id = b.blocked_id WHERE b.user_id = ? ORDER BY b.id DESC');
    $stmt->execute([$userId]);
    respond(['blocked' => array_map(fn ($b) => ['id' => (int) $b['id']] + $b, $stmt->fetchAll())]);
}
if ($method === 'DELETE') {
    $stmt = db()->prepare('DELETE FROM blocks WHERE id = ? AND user_id = ?');
    $stmt->execute([query_id(), $userId]);
    $stmt->rowCount() ? respond(['status' => 1, 'message' => 'Unblocked']) : respond(['status' => 0, 'message' => 'Not found'], 404);
}

$in = json_body();
if (isset($in['post_id'])) {
    $stmt = db()->prepare('SELECT c.user_id FROM concerts c WHERE c.id = ? AND c.rating IS NOT NULL AND ' . visible_to($userId, friend_ids($userId)));
    $stmt->execute([(int) $in['post_id']]);
    $them = (int) $stmt->fetchColumn();
} elseif (isset($in['festival_post'])) {
    $them = post_owner('festival_post', (int) $in['festival_post'], $userId);
} else {
    $them = (int) (user_by_username($in['username'] ?? '')['id'] ?? 0);
}
if (!$them) {
    respond(['status' => 0, 'message' => 'We couldn’t find them.'], 404);
}
if ($them === $userId) {
    respond(['status' => 0, 'message' => 'That’s you!'], 422);
}
$pdo = db();
$pdo->beginTransaction();
$pdo->prepare('INSERT IGNORE INTO blocks (user_id, blocked_id, created_at) VALUES (?, ?, ?)')->execute([$userId, $them, utc_now()]);
part_ways($userId, $them);
$pdo->commit();
respond(['status' => 1, 'message' => 'Blocked'], 201);
