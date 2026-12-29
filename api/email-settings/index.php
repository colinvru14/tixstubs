<?php
/**
 * The link in every notification email: choosing which you get, without logging in.
 * POST {token} → {username, email: {likes: bool, ...}}; with settings: {likes: bool, ...}, after changing those
 * POST ?t=<token> (from a mail app's own unsubscribe button, RFC 8058) → all of them off
 */
require __DIR__ . '/../lib/bootstrap.php';
require __DIR__ . '/../lib/notify-email.php';

method('POST');
$oneClick = is_string($_GET['t'] ?? null);
$in = $oneClick ? [] : json_body_raw();
$token = $oneClick ? $_GET['t'] : ($in['token'] ?? '');
$user = is_string($token) ? email_token_user($token) : null;
if (!$user) {
    respond(['status' => 0, 'message' => 'This link doesn’t work any more. You can change your emails on the Account page.'], 410);
}
$change = $oneClick ? array_fill_keys(array_keys(EMAIL_SETTINGS), false) : (is_array($in['settings'] ?? null) ? array_intersect_key($in['settings'], EMAIL_SETTINGS) : []);
if (array_filter($change, fn ($on) => !is_bool($on))) {
    respond(['status' => 0, 'message' => 'Say which to turn on or off.'], 422);
}
if ($change) {
    save_settings('email_settings', $user['id'], $change);
}
respond(['status' => 1, 'username' => $user['username'], 'email' => email_settings($user['id'])]);
