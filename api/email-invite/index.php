<?php
/**
 * POST {"email": "..."[, "concert_id": <yours> or "festival_id": <yours>]} → emails someone an invite: to be friends, or (with
 *   concert_id) onto that concert's stub too. See lib/email-invites.php. The answer is the same whether or
 *   not the address has an account.
 * DELETE ?id=<invite you sent> → takes it back; its link stops working.
 */
require __DIR__ . '/../lib/bootstrap.php';
require __DIR__ . '/../lib/email-invites.php';

$method = method('POST', 'DELETE');
$userId = require_user();

if ($method === 'DELETE') {
    $stmt = db()->prepare("UPDATE email_invites SET status = 'cancelled', email = '', responded_at = ? WHERE id = ? AND from_user = ? AND status = 'pending'");
    $stmt->execute([utc_now(), query_id(), $userId]);
    $stmt->rowCount()
        ? respond(['status' => 1, 'message' => 'Invite cancelled'])
        : respond(['status' => 0, 'message' => 'Invite not found'], 404);
}

$in = json_body();
$email = $in['email'] ?? '';
if (strlen($email) > 100 || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
    respond(['status' => 0, 'message' => 'That doesn’t look like an email address.'], 422);
}
$concert = my_event_in($in, $userId);
refuse_private($concert);
$concertId = $concert && !isset($concert['kind']) ? $concert['id'] : null;
if (!mail_ready()) {
    respond(['status' => 0, 'message' => 'Email invites aren’t set up yet.'], 503);
}
$stmt = db()->prepare('SELECT fname, lname, email FROM users WHERE id = ?');
$stmt->execute([$userId]);
$me = $stmt->fetch();
$hash = email_hash($email);
if (email_hash($me['email']) === $hash) {
    respond(['status' => 0, 'message' => 'That’s your own address.'], 422);
}

purge_email_invites();
db()->prepare('SELECT GET_LOCK(?, 5)')->execute(["crowdnote_invites_$userId"]); // counted one at a time; let go when we're done
$count = function (string $where, array $args): int {
    $stmt = db()->prepare("SELECT COUNT(*) FROM email_invites WHERE $where");
    $stmt->execute($args);
    return (int) $stmt->fetchColumn();
};
$dayAgo = gmdate('Y-m-d H:i:s', time() - 86400);
$stubId = $concert && $concert['stub_id'] ? (int) $concert['stub_id'] : null;
if ($count("from_user = ? AND email_hash = ? AND status = 'pending' AND stub_id <=> ?", [$userId, $hash, $stubId]) && (!$concert || $stubId)) {
    respond(['status' => 0, 'message' => 'You’ve already emailed them. The invite is waiting for them to open.'], 409);
}
if ($count("from_user = ? AND email_hash <> '' AND created_at > ?", [$userId, $dayAgo]) >= EMAIL_INVITES_PER_DAY) {
    respond(['status' => 0, 'message' => 'That’s a lot of invites for one day. Try again tomorrow.'], 429);
}
$stmt = db()->prepare('SELECT 1 FROM email_optouts WHERE email_hash = ?');
$stmt->execute([$hash]);
if ($stmt->fetchColumn() || $count('email_hash = ? AND created_at > ?', [$hash, $dayAgo]) >= EMAIL_INVITES_PER_ADDRESS) {
    respond(['status' => 0, 'message' => 'We can’t email that address right now.'], 409);
}

if ($concert) {
    $stubId = ensure_stub($concert, $userId);
}
$token = bin2hex(random_bytes(32));
db()->prepare('INSERT INTO email_invites (token_hash, from_user, email, email_hash, stub_id, concert_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    ->execute([hash('sha256', $token), $userId, $email, $hash, $stubId, $concertId, utc_now()]);
$id = (int) db()->lastInsertId();
if (!send_invite_email($email, $me['fname'], $me['lname'], $concert, $token)) {
    db()->prepare('DELETE FROM email_invites WHERE id = ?')->execute([$id]);
    respond(['status' => 0, 'message' => 'The email couldn’t be sent. Please try again in a moment.'], 502);
}
respond(['status' => 1, 'message' => "Invite emailed to $email.", 'id' => $id], 201);
