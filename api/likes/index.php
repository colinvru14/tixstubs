<?php
/**
 * POST ?kind=rating|comment|stub_comment|festival_post&id=<its id> → likes it; DELETE takes that back. {"likes": how many now, "liked": you're one, "liked_by": friends of yours}
 * Anyone who can see it may, but not whoever wrote it.
 */
require __DIR__ . '/../lib/bootstrap.php';
require __DIR__ . '/../lib/feed.php';
require __DIR__ . '/../lib/push.php';

$method = method('POST', 'DELETE');
$userId = require_user();
$id = query_id();
$kind = $_GET['kind'] ?? '';
if (!in_array($kind, LIKE_KINDS, true)) {
    respond(['status' => 0, 'message' => 'Like what?'], 422);
}
$owner = post_owner($kind, $id, $userId);
if (!$owner) {
    respond(['status' => 0, 'message' => 'That isn’t here any more.'], 404);
}
if ($method === 'DELETE') {
    db()->prepare('DELETE FROM likes WHERE user_id = ? AND kind = ? AND target_id = ?')->execute([$userId, $kind, $id]);
} elseif ($owner === $userId) {
    respond(['status' => 0, 'message' => 'That’s yours.'], 422);
} else {
    $stmt = db()->prepare('INSERT IGNORE INTO likes (user_id, kind, target_id, created_at) VALUES (?, ?, ?, ?)');
    $stmt->execute([$userId, $kind, $id, utc_now()]);
    if ($stmt->rowCount()) {
        push_liked($kind, $id, $owner, $userId);
    }
}
respond(['status' => 1] + likes_of($kind, [$id], $userId)[$id]);
