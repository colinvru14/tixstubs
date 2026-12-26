<?php
/**
 * Invites you send yourself (the iPhone app hands them to the share sheet), so we never learn who they're for.
 * The link opens the same page as an emailed invite and works once: see lib/email-invites.php.
 *
 * POST {["concert_id": <yours> or "festival_id": <yours>]} → {id, url}: a link to be friends, or (with concert_id) onto that concert's stub too.
 * GET → {"links": [...yours that haven't been used: {id, concert_id, show, created_at}]}
 * To take one back: DELETE email-invite/?id=
 */
require __DIR__ . '/../lib/bootstrap.php';
require __DIR__ . '/../lib/email-invites.php';

$method = method('GET', 'POST');
$userId = require_user();

if ($method === 'GET') {
    respond(['links' => sent_invite_links($userId)]);
}

$in = json_body();
$concert = my_event_in($in, $userId);
refuse_private($concert);
$concertId = $concert && !isset($concert['kind']) ? $concert['id'] : null;
purge_email_invites();
db()->prepare('SELECT GET_LOCK(?, 5)')->execute(["crowdnote_invites_$userId"]); // counted one at a time; let go when we're done
$stmt = db()->prepare("SELECT COUNT(*) FROM email_invites WHERE from_user = ? AND email_hash = '' AND created_at > ?");
$stmt->execute([$userId, gmdate('Y-m-d H:i:s', time() - 86400)]);
if ((int) $stmt->fetchColumn() >= INVITE_LINKS_PER_DAY) {
    respond(['status' => 0, 'message' => 'That’s a lot of invites for one day. Try again tomorrow.'], 429);
}
$stubId = $concert ? ensure_stub($concert, $userId) : null;
$token = bin2hex(random_bytes(32));
db()->prepare("INSERT INTO email_invites (token_hash, from_user, email, email_hash, stub_id, concert_id, created_at) VALUES (?, ?, '', '', ?, ?, ?)")
    ->execute([hash('sha256', $token), $userId, $stubId, $concertId, utc_now()]);
respond(['status' => 1, 'id' => (int) db()->lastInsertId(), 'url' => mail_site() . "/invite#$token"], 201);
