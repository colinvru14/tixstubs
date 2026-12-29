<?php
/**
 * POST {"kind": "rating" | "comment" | "stub_comment" | "media" | "festival_post", "id": n, "reason": <REPORT_REASONS>[, "details": "..."]}
 *      {"kind": "person", "username": "...", ...}
 *   → tells us about something you can see that breaks the rules. {status: 1}, the same if you'd reported it already.
 *   After REPORTS_TO_HIDE people it's hidden until it's been looked at.
 */
require __DIR__ . '/../lib/bootstrap.php';
require __DIR__ . '/../lib/feed.php';
require __DIR__ . '/../lib/limits.php';

method('POST');
$userId = require_user();
$in = json_body();
$kind = $in['kind'] ?? '';
$reason = $in['reason'] ?? '';
$details = $in['details'] ?? '';
$id = (int) ($in['id'] ?? 0);
if (!array_key_exists($kind, REPORT_TABLES)) {
    respond(['status' => 0, 'message' => 'What are you reporting?'], 422);
}
if (!isset(REPORT_REASONS[$reason])) {
    respond(['status' => 0, 'message' => 'Pick what’s wrong with it.'], 422);
}
if (mb_strlen($details) > 1000) {
    respond(['status' => 0, 'message' => 'Please keep it under 1000 characters.'], 422);
}

$owner = $kind === 'person' ? (int) (user_by_username($in['username'] ?? '')['id'] ?? 0) : post_owner($kind, $id, $userId);
if (!$owner) {
    respond(['status' => 0, 'message' => 'That isn’t here any more.'], 404);
}
if ($owner === $userId) {
    respond(['status' => 0, 'message' => 'That’s yours. You can change or delete it yourself.'], 422);
}
$target = $kind === 'person' ? $owner : $id;
if (take_attempt('report', (string) $userId, REPORTS_PER_DAY, 86400) === null) {
    respond(['status' => 0, 'message' => 'That’s a lot of reports for one day. Email ' . REPORTS_TO . ' about the rest.'], 429);
}

db()->prepare('DELETE FROM reports WHERE created_at < ?')->execute([gmdate('Y-m-d H:i:s', time() - REPORTS_KEPT_DAYS * 86400)]);
$token = bin2hex(random_bytes(32));
$snapshot = (string) reported_text($kind, $target);
$stmt = db()->prepare(
    'INSERT IGNORE INTO reports (reporter_id, owner_id, kind, target_id, reason, details, snapshot, token_hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
);
$stmt->execute([$userId, $owner, $kind, $target, $reason, $details, $snapshot, hash('sha256', $token), utc_now()]);
if ($stmt->rowCount()) {
    $stmt = db()->prepare("SELECT COUNT(*) FROM reports WHERE kind = ? AND target_id = ? AND status = 'open'");
    $stmt->execute([$kind, $target]);
    $count = (int) $stmt->fetchColumn();
    if ($count >= REPORTS_TO_HIDE && REPORT_TABLES[$kind]) {
        db()->prepare('UPDATE ' . REPORT_TABLES[$kind] . ' SET held = 1 WHERE id = ?')->execute([$target]);
    }
    $stmt = db()->prepare('SELECT username, fname, lname FROM users WHERE id = ?');
    $name = function (int $id) use ($stmt): string {
        $stmt->execute([$id]);
        $u = $stmt->fetch();
        return "{$u['fname']} {$u['lname']} (@{$u['username']})";
    };
    $sent = mail_ready() && send_report_email(
        ['kind' => $kind, 'owner' => $name($owner), 'reporter' => $name($userId), 'reason' => $reason, 'details' => $details, 'snapshot' => $snapshot],
        $token, $count
    );
    if (!$sent) {
        error_log('crowdnote api: a report was saved but its email could not be sent');
    }
}
respond(['status' => 1, 'message' => 'Thanks for telling us.'], 201);
