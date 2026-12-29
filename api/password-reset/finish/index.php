<?php
/** POST {"token": "...", "password": "..."} → sets the new password, logs the account out everywhere else, and logs you in. */
require __DIR__ . '/../../lib/bootstrap.php';
require __DIR__ . '/../../lib/password-reset.php';
require __DIR__ . '/../../lib/notify-email.php';

method('POST');
$in = json_body(); // trimmed, as login and signup do
$errors = password_errors($in['password'] ?? '');
if ($errors) {
    respond(['status' => 0, 'message' => implode(' ', $errors)], 422);
}
$pdo = db();
$pdo->beginTransaction();
$user = reset_account($in['token'] ?? '', true);
if (!$user) {
    $pdo->rollBack();
    respond(['status' => 0, 'message' => 'This link has been used or is more than an hour old.'], 410);
}
set_password($user, $in['password']);
confirm_email((int) $user['id']); // the link came to it
$pdo->commit();
send_password_changed($user);
log_in((int) $user['id']);
respond(['status' => 1, 'message' => 'Password changed']);
