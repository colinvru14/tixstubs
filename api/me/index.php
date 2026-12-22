<?php
require __DIR__ . '/../lib/bootstrap.php';

method('GET');
$userId = require_user();

$stmt = db()->prepare('SELECT username, fname, lname, photo FROM users WHERE id = ?');
$stmt->execute([$userId]);
$user = $stmt->fetch();
if (!$user) { // the account was deleted while logged in
    respond(['status' => 0, 'message' => 'Not logged in'], 401);
}
respond(['status' => 1] + $user);
