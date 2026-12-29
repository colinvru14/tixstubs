<?php
/**
 * Your email address.
 *   POST {}                 → emails you a link that shows it's yours, which notifications by email need. While you're
 *                             changing it, the link goes to the new address again. {confirmed: nothing was needed}
 *   POST {email, password}  → asks to use another address: it gets a link, and only opening that changes it
 *                             (confirm/). No password for an account without one. {new_email}
 *   DELETE                  → keeps the address you have
 */
require __DIR__ . '/../../lib/bootstrap.php';
require __DIR__ . '/../../lib/notify-email.php';

$method = method('POST', 'DELETE');
$userId = require_user();
if ($method === 'DELETE') {
    db()->prepare("UPDATE users SET new_email = '' WHERE id = ?")->execute([$userId]);
    respond(['status' => 1]);
}
$in = (int) ($_SERVER['CONTENT_LENGTH'] ?? 0) > 0 ? json_body() : [];
$new = $in['email'] ?? '';
$user = email_user($userId);
if ($new !== '') {
    $stmt = db()->prepare('SELECT password FROM users WHERE id = ?');
    $stmt->execute([$userId]);
    $hash = (string) $stmt->fetchColumn();
    if (strlen($new) > 100 || !filter_var($new, FILTER_VALIDATE_EMAIL)) {
        respond(['status' => 0, 'message' => 'That doesn’t look like an email address.'], 422);
    }
    if (mb_strtolower($new) === mb_strtolower($user['email'])) {
        respond(['status' => 0, 'message' => 'That’s already your email.'], 422);
    }
    if (!mail_ready()) {
        respond(['status' => 0, 'message' => 'Changing your email isn’t set up yet.'], 503);
    }
    if ($hash !== '') {
        $try = take_attempt('email-password', (string) $userId, LOGIN_TRIES, LOGIN_WINDOW);
        if ($try === null) {
            respond(['status' => 0, 'message' => 'Too many wrong passwords. Try again in 15 minutes.'], 429);
        }
        if (!password_verify($in['password'] ?? '', $hash)) {
            respond(['status' => 0, 'message' => 'That password isn’t right.'], 403);
        }
        forget_attempts([$try]);
    }
} elseif ($user['new_email'] === '' && $user['email_confirmed_at'] !== null) {
    respond(['status' => 1, 'confirmed' => true]);
}
if (!send_confirm_email($userId, $new ?: $user['new_email'])) {
    respond(['status' => 0, 'message' => 'Couldn’t send it just now. If you’ve asked a few times today, look in your spam folder or try again tomorrow.'], 429);
}
if ($new !== '') {
    db()->prepare('UPDATE users SET new_email = ? WHERE id = ?')->execute([$new, $userId]);
    respond(['status' => 1, 'new_email' => $new]);
}
respond(['status' => 1, 'confirmed' => false]);
