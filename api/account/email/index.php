<?php
/** POST → emails you a link that shows your address is yours, which notifications by email need. */
require __DIR__ . '/../../lib/bootstrap.php';
require __DIR__ . '/../../lib/notify-email.php';

method('POST');
$userId = require_user();
if (email_user($userId)['email_confirmed_at'] !== null) {
    respond(['status' => 1, 'confirmed' => true]);
}
if (!send_confirm_email($userId)) {
    respond(['status' => 0, 'message' => 'Couldn’t send it just now. If you’ve asked a few times today, look in your spam folder or try again tomorrow.'], 429);
}
respond(['status' => 1, 'confirmed' => false]);
