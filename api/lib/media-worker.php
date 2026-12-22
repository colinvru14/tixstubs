<?php
/** Makes waiting videos smaller (see media-queue.php). Started by media_wake(); never over the web. */
if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}
require __DIR__ . '/bootstrap.php';
require __DIR__ . '/stubs.php';
require __DIR__ . '/media.php';
set_time_limit(0);
ignore_user_abort(true);
media_work();
