<?php
/**
 * Finishing an account started with Google or Apple (auth/finish/ said "new").
 *   GET  → {provider, profile: {fname, lname, email, username}}, or 404 if there's nothing to finish
 *   POST {username, fname, lname} → makes the account and signs in; 422 with the problems otherwise
 */
require __DIR__ . '/../../lib/bootstrap.php';
require __DIR__ . '/../../lib/oauth.php';
require __DIR__ . '/../../lib/email-invites.php';
require_once __DIR__ . '/../../lib/push.php';

$method = method('GET', 'POST');
$in = $method === 'POST' ? json_body() : [];

start_session();
$pending = $_SESSION['oauth_signup'] ?? null;
session_write_close();
if (!$pending || $pending['at'] < time() - OAUTH_PENDING_LIFETIME) {
    respond(['status' => -1, 'message' => 'Nothing to finish. Start again with Google or Apple.'], 404);
}

if ($method === 'GET') {
    respond(['status' => 1, 'provider' => $pending['provider'], 'profile' => [
        'fname' => $pending['fname'], 'lname' => $pending['lname'], 'email' => $pending['email'],
        'username' => suggest_username($pending['fname'] . $pending['lname'], explode('@', $pending['email'])[0]),
    ]]);
}

// finished in another tab already
$existing = identity_user($pending['provider'], $pending['sub']);
if ($existing !== null) {
    log_in($existing);
    respond(['status' => 1]);
}

$username = $in['username'] ?? '';
$fname = $in['fname'] ?? '';
$lname = $in['lname'] ?? '';
$errors = account_errors($username, $fname, $lname);
if ($errors) {
    respond(['status' => 0, 'message' => implode(' ', $errors)], 422);
}
$id = create_account($username, $fname, $lname, $pending['email'], '');
if ($id === null) {
    respond(['status' => 0, 'message' => 'That username is taken.'], 422);
}
add_identity($id, $pending['provider'], $pending['sub'], $pending['email']);
if (!empty($pending['email_verified'])) {
    confirm_email($id);
    claim_email_invites_for($pending['email'], $id); // invites emailed to this address wait on their Friends page
}
if (empty($pending['email_verified'])) {
    push_later(fn () => send_confirm_email($id));
}
log_in($id);
unset($_SESSION['oauth_signup']);
respond(['status' => 1, 'fname' => $fname, 'lname' => $lname]);
