<?php
/**
 * POST multipart "photo" (the square the app cropped) → {photo}: your new profile photo.
 * DELETE → back to initials.
 */
require __DIR__ . '/../../lib/bootstrap.php';
require __DIR__ . '/../../lib/photos.php';

$method = method('POST', 'DELETE');
$userId = require_user();
if (!photos_available()) {
    respond(['status' => -1, 'message' => 'Profile photos aren’t set up here yet.'], 503);
}
if ($method === 'DELETE') {
    delete_avatar($userId);
    respond(['status' => 1, 'photo' => '']);
}
if (empty($_FILES['photo']) && (int) ($_SERVER['CONTENT_LENGTH'] ?? 0) > 0) {
    // PHP drops the whole body when it's over post_max_size
    respond(['status' => 0, 'message' => 'That picture is too big. Pick one under 8 MB.'], 413);
}
respond(['status' => 1, 'photo' => save_avatar($userId, $_FILES['photo'] ?? [])]);
