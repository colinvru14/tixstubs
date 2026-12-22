<?php
/**
 * PUT ?media=<id>&offset=<bytes so far>, the next piece of the file as the body (at most MEDIA_CHUNK)
 *   → {received}. 409 with {received} if the offset isn't where the upload is (send from there).
 * PUT, with a raw body, so a form on another site can't send one.
 */
require __DIR__ . '/../../lib/bootstrap.php';
require __DIR__ . '/../../lib/stubs.php';
require __DIR__ . '/../../lib/media.php';

method('PUT');
$userId = require_user();
$row = media_row(query_int('media'));
if ((int) $row['user_id'] !== $userId || $row['status'] !== 'uploading') {
    respond(['status' => 0, 'message' => 'That upload isn’t open.'], 409);
}
$offset = filter_var($_GET['offset'] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 0]]);
if ($offset === false) {
    respond(['status' => -1, 'message' => 'Missing or invalid offset'], 400);
}
respond(['status' => 1, 'received' => media_append($row, $offset)]);
