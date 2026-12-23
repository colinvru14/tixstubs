<?php
/** POST {"token": "..."} → whose password a reset link is for: {username}. 410 if it's used or too old. */
require __DIR__ . '/../../lib/bootstrap.php';
require __DIR__ . '/../../lib/password-reset.php';

method('POST');
$user = reset_account(json_body()['token'] ?? '');
$user
    ? respond(['status' => 1, 'username' => $user['username']])
    : respond(['status' => 0, 'message' => 'This link has been used or is more than an hour old.'], 410);
