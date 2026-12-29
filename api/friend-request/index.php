<?php
/**
 * POST ?id=<request to you> {"action": "accept" | "decline"}
 * DELETE ?id=<request you sent> → takes it back.
 */
require __DIR__ . '/../lib/bootstrap.php';
require __DIR__ . '/../lib/stubs.php';
require_once __DIR__ . '/../lib/push.php';

$method = method('POST', 'DELETE');
$userId = require_user();
$id = query_id();

if ($method === 'DELETE') {
    $stmt = db()->prepare("UPDATE friendships SET status = 'cancelled', responded_at = ? WHERE id = ? AND from_user = ? AND status = 'pending'");
    $stmt->execute([utc_now(), $id, $userId]);
    $stmt->rowCount()
        ? respond(['status' => 1, 'message' => 'Request cancelled'])
        : respond(['status' => 0, 'message' => 'Request not found'], 404);
}

$action = json_body()['action'] ?? '';
if (!in_array($action, ['accept', 'decline'], true)) {
    respond(['status' => 0, 'message' => 'action must be accept or decline'], 422);
}
$stmt = db()->prepare("UPDATE friendships SET status = ?, responded_at = ? WHERE id = ? AND to_user = ? AND status = 'pending'");
$stmt->execute([$action === 'accept' ? 'accepted' : 'declined', utc_now(), $id, $userId]);
if (!$stmt->rowCount()) {
    respond(['status' => 0, 'message' => 'Request not found'], 404);
}
if ($action === 'accept') {
    $stmt = db()->prepare('SELECT from_user FROM friendships WHERE id = ?');
    $stmt->execute([$id]);
    push_befriended((int) $stmt->fetchColumn(), $userId);
}
respond(['status' => 1, 'message' => $action === 'accept' ? "You're now friends" : 'Request declined']);
