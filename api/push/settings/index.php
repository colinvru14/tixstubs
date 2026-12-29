<?php
/** POST {"likes": true | false, "comments": ..., "photos": ...} (any of them) → which notifications you get. */
require __DIR__ . '/../../lib/bootstrap.php';
require __DIR__ . '/../../lib/push.php';

method('POST');
$userId = require_user();
$change = array_intersect_key(json_body_raw(), array_flip(PUSH_SETTINGS));
if (!$change || array_filter($change, fn ($on) => !is_bool($on))) {
    respond(['status' => 0, 'message' => 'Say which to turn on or off.'], 422);
}
save_settings('push_settings', $userId, $change);
respond(['status' => 1] + $change);
