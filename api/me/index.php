<?php
require __DIR__ . '/../lib/bootstrap.php';
require __DIR__ . '/../lib/beta.php';
require __DIR__ . '/../lib/push.php';

method('GET');
$userId = require_user();

$stmt = db()->prepare('SELECT username, fname, lname, photo, hide_unrated FROM users WHERE id = ?');
$stmt->execute([$userId]);
$user = $stmt->fetch();
if (!$user) { // the account was deleted while logged in
    respond(['status' => 0, 'message' => 'Not logged in'], 401);
}
// friends started seeing unrated shows after this account was made, and nobody has told them yet
$ask = $user['hide_unrated'] === null;
unset($user['hide_unrated']);
respond(['status' => 1] + $user + ['ask_unrated' => $ask, 'beta' => betas($user['username']), 'push' => push_ready()]);
