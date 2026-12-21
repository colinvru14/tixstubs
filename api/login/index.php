<?php
require __DIR__ . '/../lib/bootstrap.php';
require __DIR__ . '/../lib/oauth.php';

method('POST');
$in = json_body();

$stmt = db()->prepare('SELECT id, fname, lname, password FROM users WHERE username = ?');
$stmt->execute([$in['username'] ?? '']);
$user = $stmt->fetch();

if (!$user || !password_verify($in['password'] ?? '', $user['password'])) {
    usleep(300000); // slow down password guessing a little
    respond(['status' => 0, 'message' => 'Incorrect username or password']);
}

if (password_needs_rehash($user['password'], PASSWORD_DEFAULT)) {
    db()->prepare('UPDATE users SET password = ? WHERE id = ?')
        ->execute([password_hash($in['password'], PASSWORD_DEFAULT), $user['id']]);
}

log_in((int) $user['id']);
// came from "Continue with Google/Apple" with this account's email: connect it now that the password proved it's theirs
$connected = connect_pending_identity((int) $user['id']);
respond(['status' => 1, 'message' => 'Login successful', 'fname' => $user['fname'], 'lname' => $user['lname'], 'connected' => $connected]);
