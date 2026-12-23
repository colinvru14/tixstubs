<?php
/**
 * POST {provider, code, state [, fname, lname]} → what the provider's answer means for this person:
 *   {status: "in"}                         signed in (they've used this before)
 *   {status: "link", provider, email}      a password account has this email: log in with the
 *                                          password once to connect (see connect_pending_identity)
 *   {status: "new", provider, profile: {fname, lname, email, username}}
 *                                          pick a username to finish (auth/complete/)
 *   400 {error: "expired"}  the state is unknown or old (another tab, or took too long)
 *   502 {error: "failed"}   the provider didn't give a valid identity
 */
require __DIR__ . '/../../lib/bootstrap.php';
require __DIR__ . '/../../lib/oauth.php';

method('POST');
$in = json_body();
$provider = $in['provider'] ?? '';
if (!in_array($provider, OAUTH_PROVIDERS, true) || !oauth_ready($provider)) {
    respond(['status' => -1, 'error' => 'failed', 'message' => 'Unknown sign-in provider.'], 400);
}
$saved = oauth_take_state($provider, $in['state'] ?? '');
if (!$saved) {
    respond(['status' => -1, 'error' => 'expired', 'message' => 'That took too long, or started in another tab. Please try again.'], 400);
}
$who = oauth_identity($provider, $in['code'] ?? '', $saved);
if (!$who) {
    respond(['status' => -1, 'error' => 'failed', 'message' => provider_name($provider) . " didn't answer as expected. Please try again."], 502);
}

$userId = identity_user($provider, $who['sub']);
if ($userId !== null) {
    log_in($userId);
    respond(['status' => 'in']);
}

start_session();
if ($who['email_verified'] && user_with_email($who['email']) !== null) {
    $_SESSION['oauth_link'] = ['provider' => $provider, 'sub' => $who['sub'], 'email' => $who['email'], 'at' => time()];
    session_write_close();
    respond(['status' => 'link', 'provider' => $provider, 'email' => $who['email']]);
}

// Apple gives the name only the first time, alongside the code rather than in the token
$fname = $who['fname'] ?: mb_substr($in['fname'] ?? '', 0, 30);
$lname = $who['lname'] ?: mb_substr($in['lname'] ?? '', 0, 30);
$_SESSION['oauth_signup'] = ['provider' => $provider, 'sub' => $who['sub'], 'email' => $who['email'], 'email_verified' => $who['email_verified'], 'fname' => $fname, 'lname' => $lname, 'at' => time()];
session_write_close();
respond(['status' => 'new', 'provider' => $provider, 'profile' => pending_profile($_SESSION['oauth_signup'])]);

function pending_profile(array $p): array
{
    return ['fname' => $p['fname'], 'lname' => $p['lname'], 'email' => $p['email'], 'username' => suggest_username($p['fname'] . $p['lname'], explode('@', $p['email'])[0])];
}
