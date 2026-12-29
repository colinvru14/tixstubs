<?php
/**
 * Which notifications you get, and where.
 * GET  → {push: {likes: bool, ...}, email: {likes: bool, ...}, address, confirmed: whether you've shown it's yours, emails: whether they're set up here,
 *         browser_key: what a browser needs to sign up (see push/browser/)}. push is for the iPhone app and browsers.
 * POST {channel: push | email, settings: {likes: bool, ...}} (any of them) → the same as GET
 *      {time_zone: "America/Toronto"}                        → where you are, so reminders come during the day
 */
require __DIR__ . '/../../lib/bootstrap.php';
require __DIR__ . '/../../lib/push.php';

$method = method('GET', 'POST');
$userId = require_user();
if ($method === 'POST') {
    $in = json_body_raw();
    if (isset($in['time_zone'])) {
        if (!in_array($in['time_zone'], DateTimeZone::listIdentifiers(DateTimeZone::ALL_WITH_BC), true)) {
            respond(['status' => 0, 'message' => 'No such time zone.'], 422);
        }
        db()->prepare('INSERT INTO notify_state (user_id, time_zone) VALUES (?, ?) ON DUPLICATE KEY UPDATE time_zone = VALUES(time_zone)')->execute([$userId, $in['time_zone']]);
        respond(['status' => 1]);
    }
    $known = ['push' => PUSH_SETTINGS, 'email' => array_keys(EMAIL_SETTINGS)][$in['channel'] ?? ''] ?? [];
    $change = is_array($in['settings'] ?? null) ? array_intersect_key($in['settings'], array_flip($known)) : [];
    if (!$change || array_filter($change, fn ($on) => !is_bool($on))) {
        respond(['status' => 0, 'message' => 'Say which to turn on or off.'], 422);
    }
    save_settings("{$in['channel']}_settings", $userId, $change);
}
$user = email_user($userId);
respond([
    'push' => push_settings($userId),
    'email' => email_settings($userId),
    'address' => $user['email'],
    'confirmed' => $user['email_confirmed_at'] !== null,
    'emails' => mail_ready(),
    'browser_key' => web_push_public_key(),
]);
