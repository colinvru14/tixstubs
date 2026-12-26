<?php
/**
 * POST ?id=<your concert> {"visibility": "public" | "friends" | "private"} → who may see it (see visibility_input).
 * 409 for private if friends are on its stub or invited to it.
 */
require __DIR__ . '/../../lib/bootstrap.php';
require __DIR__ . '/../../lib/events.php';
require __DIR__ . '/../../lib/email-invites.php';
require __DIR__ . '/../../lib/festival-sets.php';

method('POST');
$userId = require_user();
$concert = my_concert(query_id(), $userId);
$visibility = visibility_input(json_body()['visibility'] ?? '');
if ($visibility === 'private' && stub_is_shared($concert['stub_id'] === null ? null : (int) $concert['stub_id'], $userId)) {
    respond(['status' => 0, 'message' => 'Friends are on this stub or invited to it, so it can’t be “Only me”.'], 409);
}
db()->prepare('UPDATE concerts SET visibility = ? WHERE id = ? AND user_id = ?')->execute([$visibility, $concert['id'], $userId]);
if ($visibility !== 'private') { // at a shared festival: friends who saw them too may join it now
    $stmt = db()->prepare('SELECT f.stub_id FROM concerts c JOIN festivals f ON f.id = c.festival_id WHERE c.id = ? AND f.stub_id IS NOT NULL');
    $stmt->execute([$concert['id']]);
    $stubId = $stmt->fetchColumn();
    if ($stubId) {
        db()->beginTransaction();
        share_festival_concerts((int) $stubId);
        db()->commit();
    }
}
respond(['status' => 1, 'visibility' => $visibility]);
