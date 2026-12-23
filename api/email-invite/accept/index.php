<?php
/**
 * POST {"token": "..."} → gives you (logged in, maybe just signed up) the invite: you and the person who sent
 *   it are friends, and the show, if there is one, waits on your Friends page. {status: 1, name, show: bool}
 */
require __DIR__ . '/../../lib/bootstrap.php';
require __DIR__ . '/../../lib/email-invites.php';

method('POST');
$userId = require_user();
$invite = email_invite_by_token(json_body()['token'] ?? '');
if ($invite && (int) $invite['from_user'] === $userId) {
    respond(['status' => 0, 'message' => 'That’s an invite you sent. It’s for the person you sent it to.'], 409);
}
$mine = false;
if ($invite && $invite['status'] === 'accepted' && (int) $invite['to_user'] === $userId) {
    // already matched by the address Google or Apple gave: following the link answers the friend request
    $mine = true;
    if (pending_request((int) $invite['from_user'], $userId)) {
        befriend_by_invite((int) $invite['from_user'], $userId, true);
    }
}
if (!$mine && (!$invite || $invite['status'] !== 'pending' || !claim_email_invite($invite, $userId, true))) {
    respond(['status' => 0, 'message' => 'This invite isn’t open any more.'], 410);
}
respond(['status' => 1, 'name' => $invite['fname'], 'show' => email_invite_concert($invite) !== null]);
