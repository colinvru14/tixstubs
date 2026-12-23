<?php
/**
 * POST {"token": "..."} → what an emailed invite is, for the page its link opens. No login needed: the
 *   token is the proof. {from: {fname, lname}, email, show: {artist, shared_with, date, location, cover_img} | null}
 *   410 if it was used, taken back, or ran out.
 */
require __DIR__ . '/../../lib/bootstrap.php';
require __DIR__ . '/../../lib/email-invites.php';

method('POST');
$invite = email_invite_by_token(json_body()['token'] ?? '');
if (!$invite || $invite['status'] !== 'pending') {
    respond(['status' => 0, 'message' => ($invite['status'] ?? '') === 'accepted' ? 'This invite has already been used.' : 'This invite isn’t open any more.'], 410);
}
$concert = email_invite_concert($invite);
respond([
    'status' => 1,
    'from' => ['fname' => $invite['fname'], 'lname' => $invite['lname']],
    'email' => $invite['email'],
    'show' => $concert ? array_intersect_key($concert, array_flip(['artist', 'shared_with', 'date', 'end_date', 'location', 'cover_img'])) : null,
]);
