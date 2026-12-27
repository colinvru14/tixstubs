<?php
/**
 * POST ?id=<your concert id> (or ?festival=<your festival id>) {"body": "..."} → comments on the concert's stub (everyone on it sees it).
 * DELETE ?id=<comment id> → deletes a comment of yours.
 */
require __DIR__ . '/../lib/bootstrap.php';
require __DIR__ . '/../lib/stubs.php';
require __DIR__ . '/../lib/push.php';

$method = method('POST', 'DELETE');
$userId = require_user();

if ($method === 'DELETE') {
    $id = query_id();
    $stmt = db()->prepare('DELETE FROM stub_comments WHERE id = ? AND user_id = ?');
    $stmt->execute([$id, $userId]);
    if (!$stmt->rowCount()) {
        respond(['status' => 0, 'message' => 'Comment not found'], 404);
    }
    drop_likes('stub_comment', '?', [$id]);
    respond(['status' => 1, 'message' => 'Comment deleted']);
}

$concert = my_event($userId);
if ($concert['stub_id'] === null) {
    respond(['status' => 0, 'message' => 'Add the friends you went with first, then you can talk about it here.'], 422);
}
$body = trim((string) (json_body()['body'] ?? ''));
if ($body === '' || mb_strlen($body) > 2000) {
    respond(['status' => 0, 'message' => 'A comment needs some text (up to 2000 characters).'], 422);
}
db()->prepare('INSERT INTO stub_comments (stub_id, user_id, body, created_at) VALUES (?, ?, ?, ?)')->execute([$concert['stub_id'], $userId, $body, utc_now()]);
$id = (int) db()->lastInsertId();
push_stub_comment((int) $concert['stub_id'], $userId, $body);
respond(['status' => 1, 'message' => 'Comment added', 'id' => $id], 201);
