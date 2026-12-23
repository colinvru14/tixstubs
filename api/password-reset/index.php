<?php
/**
 * POST {"who": "<username or email>"} → emails a link to set a new password. The answer is the same, and takes
 *   as long, whether or not there's such an account. 429 if one connection asks too often.
 */
require __DIR__ . '/../lib/bootstrap.php';
require __DIR__ . '/../lib/password-reset.php';

method('POST');
$start = microtime(true);
$who = ltrim(json_body()['who'] ?? '', '@');
if ($who === '' || mb_strlen($who) > 100) {
    respond(['status' => 0, 'message' => 'Type your username or email address.'], 422);
}
if (!mail_ready()) {
    respond(['status' => 0, 'message' => 'Password resets aren’t set up yet.'], 503);
}
if (take_attempt('reset-place', client_place(), RESETS_PER_PLACE, 3600) === null) {
    respond(['status' => 0, 'message' => 'That’s a lot of requests. Try again in an hour.'], 429);
}
$accounts = reset_accounts_for($who);
if ($accounts && take_attempt('reset', mb_strtolower($accounts[0]['email']), RESETS_PER_ADDRESS, 3600) !== null) {
    foreach ($accounts as $user) {
        if (!send_reset_email($user)) {
            error_log('[crowdnote api] a password reset email could not be sent');
        }
    }
}
usleep((int) max(0, 1_000_000 * (1.0 - (microtime(true) - $start))));
respond(['status' => 1, 'message' => 'If that matches an account, a link is on its way to its email address. It works for an hour.']);
