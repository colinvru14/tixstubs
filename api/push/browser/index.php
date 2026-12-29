<?php
/**
 * Notifications in this browser (see lib/web-push.php).
 * POST   {endpoint, keys: {p256dh, auth}}, as the browser gives them → it gets yours from now on (and nobody else's)
 * DELETE {endpoint} → it doesn't any more: before logging out
 */
require __DIR__ . '/../../lib/bootstrap.php';
require __DIR__ . '/../../lib/push.php';

$method = method('POST', 'DELETE');
$userId = require_user();
$in = json_body_raw();
$endpoint = is_string($in['endpoint'] ?? null) ? $in['endpoint'] : '';
if (!web_push_address_ok($endpoint)) {
    respond(['status' => 0, 'message' => 'This browser’s notifications aren’t supported.'], 422);
}
$hash = hash('sha256', $endpoint);
if ($method === 'DELETE') {
    db()->prepare('DELETE FROM web_push WHERE endpoint_hash = ? AND user_id = ?')->execute([$hash, $userId]);
    respond(['status' => 1]);
}
$p256dh = $in['keys']['p256dh'] ?? null;
$auth = $in['keys']['auth'] ?? null;
if (!is_string($p256dh) || !is_string($auth) || strlen($p256dh) > 100 || strlen($auth) > 40 || web_push_encrypt('', $p256dh, $auth) === null) {
    respond(['status' => 0, 'message' => 'This browser’s notifications aren’t supported.'], 422);
}
db()->prepare(
    'INSERT INTO web_push (user_id, endpoint_hash, endpoint, p256dh, auth, login_version, seen_at) VALUES (?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE user_id = VALUES(user_id), p256dh = VALUES(p256dh), auth = VALUES(auth), login_version = VALUES(login_version), seen_at = VALUES(seen_at)'
)->execute([$userId, $hash, $endpoint, $p256dh, $auth, login_version($userId), gmdate('Y-m-d H:i:s')]);
$stmt = db()->prepare('SELECT id FROM web_push WHERE user_id = ? ORDER BY seen_at DESC, id DESC LIMIT 100 OFFSET ' . WEB_PUSH_BROWSERS);
$stmt->execute([$userId]);
foreach ($stmt->fetchAll(PDO::FETCH_COLUMN) as $old) {
    db()->prepare('DELETE FROM web_push WHERE id = ?')->execute([$old]);
}
respond(['status' => 1], 201);
