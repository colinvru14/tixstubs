<?php
/**
 * GET ?f=<file name> → a photo, video or thumbnail from a stub, to the people on that stub.
 * Videos answer Range requests, so they can seek.
 */
require __DIR__ . '/../lib/bootstrap.php';
require __DIR__ . '/../lib/stubs.php';
require __DIR__ . '/../lib/media.php';

method('GET');
$userId = require_user();
$name = (string) ($_GET['f'] ?? '');
$dir = media_dir();
if (!$dir || !preg_match(MEDIA_FILE, $name)) {
    respond(['status' => 0, 'message' => 'No such file'], 404);
}
$stmt = db()->prepare("SELECT stub_id FROM stub_media WHERE (file = ? AND status = 'ready') OR (thumb = ? AND status IN ('ready', 'processing'))");
$stmt->execute([$name, $name]);
$stubId = $stmt->fetchColumn();
if ($stubId === false || !is_on_stub((int) $stubId, $userId) || !is_file("$dir/$name")) {
    respond(['status' => 0, 'message' => 'No such file'], 404);
}
$ext = pathinfo($name, PATHINFO_EXTENSION);
media_send("$dir/$name", ['webp' => 'image/webp', 'mp4' => 'video/mp4', 'webm' => 'video/webm'][$ext]);
