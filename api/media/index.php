<?php
/**
 * GET ?f=<file name> → a photo, video or thumbnail from a stub, to the people on that stub (and whoever is looking at a report of it).
 * Videos answer Range requests, so they can seek.
 */
require __DIR__ . '/../lib/bootstrap.php';
require __DIR__ . '/../lib/stubs.php';
require __DIR__ . '/../lib/media.php';

method('GET');
$name = (string) ($_GET['f'] ?? '');
$dir = media_dir();
if (!$dir || !preg_match(MEDIA_FILE, $name)) {
    respond(['status' => 0, 'message' => 'No such file'], 404);
}
$stmt = db()->prepare("SELECT id, stub_id, user_id, held FROM stub_media WHERE (file = ? AND status = 'ready') OR (thumb = ? AND status IN ('ready', 'processing'))");
$stmt->execute([$name, $name]);
$row = $stmt->fetch();
if (!empty($_COOKIE[SESSION_NAME])) {
    start_session();
}
$reviewing = $row && in_array((int) $row['id'], $_SESSION['review_media'] ?? [], true); // someone deciding about a report (report/review/)
if ($reviewing) {
    session_write_close(); // don't hold up other requests while it's sent
} else {
    $userId = require_user();
    $hidden = $row && (int) $row['user_id'] !== $userId && ($row['held'] || is_blocked($userId, (int) $row['user_id']));
}
if (!$row || (!$reviewing && ($hidden || !is_on_stub((int) $row['stub_id'], $userId))) || !is_file("$dir/$name")) {
    respond(['status' => 0, 'message' => 'No such file'], 404);
}
$ext = pathinfo($name, PATHINFO_EXTENSION);
media_send("$dir/$name", ['webp' => 'image/webp', 'mp4' => 'video/mp4', 'webm' => 'video/webm'][$ext]);
