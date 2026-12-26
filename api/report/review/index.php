<?php
/**
 * Deciding about a report, from the link in its email (whoever has the link may).
 *   POST {"token": "..."} → {kind, person, text now (null: gone), reported: what it said then, held, reports: [{reason, details, created_at, status}],
 *                            media: {kind, file} or null}
 *   POST {"token", "action": "keep" | "hide"} → leaves it up, or hides it from everyone but its owner. Can be changed later.
 */
require __DIR__ . '/../../lib/bootstrap.php';
require __DIR__ . '/../../lib/feed.php';

method('POST');
$in = json_body();
$token = $in['token'] ?? '';
$stmt = db()->prepare('SELECT kind, target_id, owner_id, snapshot FROM reports WHERE token_hash = ?');
$stmt->execute([hash('sha256', $token)]);
$report = preg_match('/^[0-9a-f]{64}$/', $token) ? $stmt->fetch() : false;
if (!$report) {
    respond(['status' => 0, 'message' => 'This report isn’t there any more.'], 410);
}
$kind = $report['kind'];
$target = (int) $report['target_id'];
$table = REPORT_TABLES[$kind];
$action = $in['action'] ?? '';
if ($action !== '') {
    if (!in_array($action, ['keep', 'hide'], true) || ($action === 'hide' && !$table)) {
        respond(['status' => 0, 'message' => 'Keep or hide?'], 422);
    }
    if ($table) {
        db()->prepare("UPDATE $table SET held = ? WHERE id = ?")->execute([$action === 'hide' ? 1 : 0, $target]);
    }
    db()->prepare('UPDATE reports SET status = ? WHERE kind = ? AND target_id = ?')->execute([$action === 'hide' ? 'hidden' : 'kept', $kind, $target]);
}

$media = null;
$held = false;
if ($table) {
    $stmt = db()->prepare("SELECT held FROM $table WHERE id = ?");
    $stmt->execute([$target]);
    $held = (bool) $stmt->fetchColumn();
}
if ($kind === 'media') {
    $stmt = db()->prepare("SELECT id, kind, file FROM stub_media WHERE id = ? AND status = 'ready'");
    $stmt->execute([$target]);
    if ($row = $stmt->fetch()) {
        start_session();
        $_SESSION['review_media'] = array_slice(array_unique([...($_SESSION['review_media'] ?? []), (int) $row['id']]), -20); // api/media/ lets it be looked at
        $media = ['kind' => $row['kind'], 'file' => $row['file']];
    }
}
$stmt = db()->prepare('SELECT username, fname, lname, photo FROM users WHERE id = ?');
$stmt->execute([$report['owner_id']]);
$person = $stmt->fetch();
$stmt = db()->prepare('SELECT reason, details, created_at, status FROM reports WHERE kind = ? AND target_id = ? ORDER BY id DESC');
$stmt->execute([$kind, $target]);
respond([
    'status' => 1,
    'kind' => $kind,
    'person' => $person ? person($person) : null,
    'text' => reported_text($kind, $target),
    'reported' => $report['snapshot'],
    'held' => $held,
    'media' => $media,
    'reports' => array_map(fn ($r) => ['reason' => REPORT_REASONS[$r['reason']] ?? $r['reason'], 'details' => $r['details'], 'created_at' => utc_iso($r['created_at']), 'status' => $r['status']], $stmt->fetchAll()),
]);
