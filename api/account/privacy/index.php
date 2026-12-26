<?php
/**
 * POST {"hide_unrated": true | false} → whether your friends see past shows you haven't rated on your profile.
 * Either answer also means you've been told about it (see me/ "ask_unrated").
 */
require __DIR__ . '/../../lib/bootstrap.php';

method('POST');
$userId = require_user();
$hide = json_body_raw()['hide_unrated'] ?? null;
if (!is_bool($hide)) {
    respond(['status' => 0, 'message' => 'Say whether to hide them.'], 422);
}
db()->prepare('UPDATE users SET hide_unrated = ? WHERE id = ?')->execute([(int) $hide, $userId]);
respond(['status' => 1, 'hide_unrated' => $hide]);
