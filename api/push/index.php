<?php
/**
 * Notifications on the iPhone and Android apps (see lib/push.php).
 *   GET    → {available: whether they're set up here, likes, comments, photos, requests (to be friends), invites (to shows), forum, chat, prices, reminders, shows (see push_settings): whether you get those, friends: [usernames
 *            of the friends whose new ratings you hear of], android: whether they're set up here for the Android app, as "available" is about the iPhone's}
 *   POST   {"token": "<this phone's: from Apple, in hex, or from Google with "platform": "android">"} → this phone gets yours from now on (and nobody else's)
 *   DELETE ?token=... → it doesn't any more: before logging out
 */
require __DIR__ . '/../lib/bootstrap.php';
require __DIR__ . '/../lib/push.php';

$method = method('GET', 'POST', 'DELETE');
$userId = require_user();

if ($method === 'GET') {
    $stmt = db()->prepare('SELECT u.username FROM friend_alerts a JOIN users u ON u.id = a.friend_id WHERE a.user_id = ? AND a.friend_id IN (' . FRIEND_IDS_SQL . ') ORDER BY u.username');
    $stmt->execute([$userId, $userId, $userId]);
    respond(['available' => push_ready()] + push_settings($userId) + ['friends' => $stmt->fetchAll(PDO::FETCH_COLUMN), 'android' => fcm_ready()]);
}

$in = $method === 'POST' ? json_body() : $_GET;
$token = is_string($in['token'] ?? null) ? trim($in['token']) : '';
// Google's have a colon in them, and capitals that matter
$platform = str_contains($token, ':') ? 'android' : 'ios';
$token = $platform === 'ios' ? strtolower($token) : $token;
if (!preg_match($platform === 'ios' ? '/^[0-9a-f]{64,200}$/' : '/^[A-Za-z0-9_:.-]{64,500}$/', $token) || ($method === 'POST' && ($in['platform'] ?? 'ios') !== $platform)) {
    respond(['status' => 0, 'message' => 'That isn’t a phone’s token.'], 422);
}
if ($method === 'DELETE') {
    db()->prepare('DELETE FROM push_devices WHERE token = ? AND user_id = ?')->execute([$token, $userId]);
    respond(['status' => 1]);
}
$now = gmdate('Y-m-d H:i:s');
db()->prepare(
    'INSERT INTO push_devices (user_id, token, platform, login_version, seen_at) VALUES (?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE user_id = VALUES(user_id), login_version = VALUES(login_version), seen_at = VALUES(seen_at)'
)->execute([$userId, $token, $platform, login_version($userId), $now]);
$stmt = db()->prepare('SELECT id FROM push_devices WHERE user_id = ? ORDER BY seen_at DESC, id DESC LIMIT 100 OFFSET ' . PUSH_DEVICES);
$stmt->execute([$userId]);
foreach ($stmt->fetchAll(PDO::FETCH_COLUMN) as $old) {
    db()->prepare('DELETE FROM push_devices WHERE id = ?')->execute([$old]);
}
respond(['status' => 1], 201);
