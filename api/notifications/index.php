<?php
/**
 * The bell.
 *   GET  → {"new": how many, "items": [...]} (see notifications() in lib/notifications.php)
 *   POST {"at": "<the time of the latest one shown>"} → everything up to then has been seen, on all your devices
 */
require __DIR__ . '/../lib/bootstrap.php';
require __DIR__ . '/../lib/notify.php';

$method = method('GET', 'POST');
$userId = require_user();

if ($method === 'POST') {
    $at = DateTime::createFromFormat('!Y-m-d\TH:i:s\Z', json_body()['at'] ?? '', new DateTimeZone('UTC'));
    if (!$at) {
        respond(['status' => 0, 'message' => 'Seen up to when?'], 422);
    }
    $at = min($at->format('Y-m-d H:i:s'), utc_now());
    db()->prepare('UPDATE users SET bell_seen_at = ? WHERE id = ? AND (bell_seen_at IS NULL OR bell_seen_at < ?)')->execute([$at, $userId, $at]);
    respond(['status' => 1]);
}

notify_wake();
email_not_needed($userId); // they're here, and see the count
$items = notifications($userId);
respond(['new' => count(array_filter($items, fn ($i) => $i['new'])), 'items' => $items]);
