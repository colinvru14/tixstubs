<?php
/**
 * POST {current, password} → changes your password. Only for accounts that have one: an account made
 * with Google or Apple has none, and the account page doesn't offer this to it.
 */
require __DIR__ . '/../../lib/bootstrap.php';
require __DIR__ . '/../../lib/password-reset.php';

method('POST');
$userId = require_user();
$in = json_body(); // trimmed, as login and signup do
$current = $in['current'] ?? '';
$password = $in['password'] ?? '';

$stmt = db()->prepare('SELECT id, username, fname, email, password FROM users WHERE id = ?');
$stmt->execute([$userId]);
$user = $stmt->fetch();
$hash = $user['password'];
if ($hash === '') {
    respond(['status' => 0, 'message' => 'This account signs in with Google or Apple, so it has no password to change.'], 400);
}
if (!password_verify($current, $hash)) {
    respond(['status' => 0, 'message' => 'Your current password isn’t right.'], 403);
}
$errors = password_errors($password);
if (!$errors && password_verify($password, $hash)) {
    $errors[] = 'That’s your current password. Pick a new one.';
}
if ($errors) {
    respond(['status' => 0, 'message' => implode(' ', $errors)], 422);
}
set_password($user, $password); // logs out your other devices
send_password_changed($user);
log_in($userId);
respond(['status' => 1, 'message' => 'Password changed']);
