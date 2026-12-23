<?php
/**
 * POST {"token": "..."} → no more invites to the address this one was sent to, from anyone. Works for as long
 *   as the invite is kept, used or not. Only a hash of the address is remembered.
 */
require __DIR__ . '/../../lib/bootstrap.php';
require __DIR__ . '/../../lib/email-invites.php';

method('POST');
$invite = email_invite_by_token(json_body()['token'] ?? '');
if (!$invite || $invite['email_hash'] === '') { // a link someone sent themselves (invite-link/) has no address to stop
    respond(['status' => 0, 'message' => 'This link isn’t open any more.'], 410);
}
db()->prepare('INSERT IGNORE INTO email_optouts (email_hash, created_at) VALUES (?, ?)')->execute([$invite['email_hash'], utc_now()]);
db()->prepare("UPDATE email_invites SET status = 'cancelled', email = '', responded_at = ? WHERE email_hash = ? AND status = 'pending'")
    ->execute([utc_now(), $invite['email_hash']]);
respond(['status' => 1, 'message' => 'Done. We won’t email invites to that address again.']);
