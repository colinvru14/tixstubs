<?php
/** POST {token} → that address is confirmed, and becomes your email if it's the new one you asked for (changed). From the link in the email, so nobody has to be logged in. */
require __DIR__ . '/../../../lib/bootstrap.php';
require __DIR__ . '/../../../lib/notify-email.php';

method('POST');
$user = confirm_token_user(json_body()['token'] ?? '');
$changed = $user && $user['opened'] !== $user['email'];
if (!$user || ($changed && !change_email($user))) {
    respond(['status' => 0, 'message' => 'This link is too old, or the address has changed. You can get a new one on the Account page.'], 410);
}
confirm_email($user['id']);
respond(['status' => 1, 'email' => $user['opened'], 'changed' => $changed]);
