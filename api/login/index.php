<?php
require __DIR__ . '/../lib/bootstrap.php';
require __DIR__ . '/../lib/oauth.php';
require_once __DIR__ . '/../lib/limits.php';

method('POST');
$in = json_body();

$who = mb_strtolower($in['username'] ?? '');
$place = client_place();
$tries = [
    take_attempt('login', "$who|$place", LOGIN_TRIES, LOGIN_WINDOW),
    take_attempt('login-user', $who, LOGIN_TRIES_USER, LOGIN_WINDOW),
    take_attempt('login-place', $place, LOGIN_TRIES_PLACE, LOGIN_WINDOW),
];
if (in_array(null, $tries, true)) {
    forget_attempts($tries);
    respond(['status' => 0, 'message' => 'Too many wrong passwords. Wait 15 minutes, or reset your password.'], 429);
}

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

forget_attempts($tries);
clear_attempts('login', "$who|$place");
log_in((int) $user['id']);
// came from "Continue with Google/Apple" with this account's email: connect it now that the password proved it's theirs
$connected = connect_pending_identity((int) $user['id']);
respond(['status' => 1, 'message' => 'Login successful', 'fname' => $user['fname'], 'lname' => $user['lname'], 'connected' => $connected]);
