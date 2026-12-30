<?php
/** POST → puts away the first steps on the home page (see me/ "start_done"). */
require __DIR__ . '/../../lib/bootstrap.php';

method('POST');
$userId = require_user();
db()->prepare('UPDATE users SET start_done = 1 WHERE id = ?')->execute([$userId]);
respond(['status' => 1]);
