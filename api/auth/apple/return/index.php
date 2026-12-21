<?php
/**
 * Apple posts its answer here as a form (that's how it works when we ask for name and email). A
 * cross-site form post doesn't carry our session cookie, so nothing is checked here: the browser is
 * sent on to the app's /auth/apple page, which posts the code to auth/finish/ with the session.
 * The name comes only the first time someone uses Apple with CrowdNote, so it's passed along too.
 */
require __DIR__ . '/../../../lib/bootstrap.php';
require __DIR__ . '/../../../lib/oauth.php';

method('GET', 'POST');
$in = $_POST + $_GET;
$keep = [];
foreach (['code', 'state', 'error'] as $field) {
    if (is_string($in[$field] ?? null) && strlen($in[$field]) <= 2048) {
        $keep[$field] = $in[$field];
    }
}
$user = is_string($in['user'] ?? null) ? json_decode($in['user'], true) : null;
if (is_array($user['name'] ?? null)) {
    $keep['fname'] = mb_substr((string) ($user['name']['firstName'] ?? ''), 0, 60);
    $keep['lname'] = mb_substr((string) ($user['name']['lastName'] ?? ''), 0, 60);
}
header('Location: ' . site_origin() . '/auth/apple?' . http_build_query($keep), true, 303);
exit;
