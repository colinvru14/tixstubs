<?php
/**
 * Sends the emails that wait, and looks for price drops, today's shows and new ones (see notify.php). For the server's
 * scheduled jobs, every 15 minutes: php <the site's folder>/api/lib/notify-worker.php. Never over the web.
 */
if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}
require __DIR__ . '/bootstrap.php';
require __DIR__ . '/notify.php';
set_time_limit(600);
$did = notify_run(array_slice($argv, 1) ?: ['prices', 'reminders', 'shows', 'emails']);
echo $did === null ? "Another one is at it.\n" : json_encode($did) . "\n";
