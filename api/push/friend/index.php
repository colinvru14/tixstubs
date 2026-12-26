<?php
/** POST {"username": "<a friend's>", "on": true | false} → whether you're notified when they rate a show. They aren't told. */
require __DIR__ . '/../../lib/bootstrap.php';
require __DIR__ . '/../../lib/push.php';

method('POST');
$userId = require_user();
$in = json_body_raw();
$on = $in['on'] ?? null;
$friend = is_string($in['username'] ?? null) ? user_by_username($in['username']) : null;
if (!is_bool($on)) {
    respond(['status' => 0, 'message' => 'Turn it on or off?'], 422);
}
if (!$friend || !are_friends($userId, (int) $friend['id'])) {
    respond(['status' => 0, 'message' => 'You can only do that for friends.'], 404);
}
if ($on) {
    db()->prepare('INSERT IGNORE INTO friend_alerts (user_id, friend_id) VALUES (?, ?)')->execute([$userId, $friend['id']]);
} else {
    db()->prepare('DELETE FROM friend_alerts WHERE user_id = ? AND friend_id = ?')->execute([$userId, $friend['id']]);
}
respond(['status' => 1, 'on' => $on]);
