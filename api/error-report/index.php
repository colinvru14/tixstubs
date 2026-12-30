<?php
/**
 * POST {message, stack, page} → something broke in the website (src/errors.ts). Anyone can send one, as the pages from
 * before logging in can break too; who did isn't kept.
 */
require __DIR__ . '/../lib/bootstrap.php';
require __DIR__ . '/../lib/limits.php';

method('POST');
if ((int) ($_SERVER['CONTENT_LENGTH'] ?? 0) > 20000) {
    respond(['status' => 0, 'message' => 'That’s too long.'], 413);
}
$in = json_body();
if (take_attempt('error', client_place(), 30, 3600) !== null) {
    record_error('browser', $in['message'] ?? '', $in['stack'] ?? '', $in['page'] ?? '', (string) ($_SERVER['HTTP_USER_AGENT'] ?? ''));
}
respond(['status' => 1]);
