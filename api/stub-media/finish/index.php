<?php
/**
 * POST ?media=<id> → the finished item, once the whole file is in: checked, cleaned up and
 * ready, or, for a video that needs making smaller, 'processing' (see media_finish). 422 with what's wrong if the file can't be used.
 */
require __DIR__ . '/../../lib/bootstrap.php';
require __DIR__ . '/../../lib/stubs.php';
require __DIR__ . '/../../lib/media.php';

method('POST');
$userId = require_user();
json_body_raw(); // a JSON body, like every POST here (a form on another site can't send one)
$row = media_row(query_int('media'));
if ((int) $row['user_id'] !== $userId || $row['status'] !== 'uploading') {
    respond(['status' => 0, 'message' => 'That upload isn’t open.'], 409);
}
$row = media_finish($row);
$stmt = db()->prepare('SELECT username, fname, lname, photo FROM users WHERE id = ?');
$stmt->execute([$userId]);
respond(['status' => 1, 'item' => media_item($row + $stmt->fetch(), $userId)]);
