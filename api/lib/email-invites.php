<?php
/**
 * Inviting someone by email, to be friends or onto a shared show, whether or not they have an account.
 *
 * The email has a link with a secret in it, which only someone who can read that inbox has. Opening it and
 * signing up (or logging in) makes them friends and leaves the show waiting on their Friends page. The
 * address typed at signup isn't proof of anything, so it's never matched on, except when Google or Apple
 * vouch for it. Whether an address already has an account isn't told to the person inviting.
 *
 * Links from invite-link/ are in the same table, with email and email_hash ''. People send those themselves,
 * so they prove nothing about an inbox: whoever opens one first can use it, once.
 */
require_once __DIR__ . '/stubs.php';
require_once __DIR__ . '/friends.php';
require_once __DIR__ . '/mailer.php';

const EMAIL_INVITE_DAYS = 60;          // how long a link works; the invite is deleted after that
const EMAIL_INVITES_PER_DAY = 20;      // one person can send
const INVITE_LINKS_PER_DAY = 50;       // one person can make, to send themselves (email_hash is '' for those)
const EMAIL_INVITES_PER_ADDRESS = 4;   // one address can get in a day, from everyone together

function email_hash(string $email): string
{
    return hash('sha256', mb_strtolower(trim($email)));
}

/** Deletes invites that have run out, address and all. */
function purge_email_invites(): void
{
    db()->prepare('DELETE FROM email_invites WHERE created_at < ?')->execute([gmdate('Y-m-d H:i:s', time() - EMAIL_INVITE_DAYS * 86400)]);
}

/** The invite a link's secret belongs to, whatever its status, or null. */
function email_invite_by_token(string $token): ?array
{
    if (!preg_match('/^[0-9a-f]{64}$/', $token)) {
        return null;
    }
    $stmt = db()->prepare(
        'SELECT i.*, u.fname, u.lname FROM email_invites i JOIN users u ON u.id = i.from_user
          WHERE i.token_hash = ? AND i.created_at >= ?'
    );
    $stmt->execute([hash('sha256', $token), gmdate('Y-m-d H:i:s', time() - EMAIL_INVITE_DAYS * 86400)]);
    return $stmt->fetch() ?: null;
}

/** The show an invite is for: the inviter's copy, or anyone's still on the stub. A festival comes shaped like
    a concert, with kind and end_date. Null if there's none (any more). */
function email_invite_concert(array $invite): ?array
{
    if (!$invite['stub_id']) {
        return null;
    }
    $stmt = db()->prepare('SELECT id, artist, shared_with, date, location, cover_img FROM concerts WHERE stub_id = ? ORDER BY (id = ?) DESC, id LIMIT 1');
    $stmt->execute([$invite['stub_id'], $invite['concert_id']]);
    return $stmt->fetch() ?: stub_festival((int) $invite['stub_id'], (int) $invite['from_user']);
}

/** Your invites that haven't been used: [{id, email, created_at, show: "Artist" or null}]. With $stubId, only that show's. */
function sent_email_invites(int $userId, ?int $stubId = null): array
{
    $stmt = db()->prepare(
        "SELECT id, email, created_at, stub_id, concert_id, from_user FROM email_invites
          WHERE from_user = ? AND email_hash <> '' AND status = 'pending' AND created_at >= ?" . ($stubId ? ' AND stub_id = ?' : '') . ' ORDER BY id DESC'
    );
    $stmt->execute([$userId, gmdate('Y-m-d H:i:s', time() - EMAIL_INVITE_DAYS * 86400), ...($stubId ? [$stubId] : [])]);
    return array_map(fn ($i) => [
        'id' => (int) $i['id'],
        'email' => $i['email'],
        'created_at' => utc_iso($i['created_at']),
        'show' => email_invite_concert($i)['artist'] ?? null,
    ], $stmt->fetchAll());
}

/** Your links that haven't been used (see invite-link/): [{id, concert_id, created_at, show: "Artist" or null}] */
function sent_invite_links(int $userId): array
{
    $stmt = db()->prepare(
        "SELECT id, created_at, stub_id, concert_id, from_user FROM email_invites
          WHERE from_user = ? AND email_hash = '' AND status = 'pending' AND created_at >= ? ORDER BY id DESC"
    );
    $stmt->execute([$userId, gmdate('Y-m-d H:i:s', time() - EMAIL_INVITE_DAYS * 86400)]);
    return array_map(fn ($i) => [
        'id' => (int) $i['id'],
        'concert_id' => $i['concert_id'] === null ? null : (int) $i['concert_id'],
        'created_at' => utc_iso($i['created_at']),
        'show' => email_invite_concert($i)['artist'] ?? null,
    ], $stmt->fetchAll());
}

/**
 * Gives an account an invite sent to its owner. $friends: they followed the inviter's own link, so they're
 * friends now; otherwise it becomes a friend request to answer. A show waits on their Friends page.
 */
function claim_email_invite(array $invite, int $userId, bool $friends): bool
{
    $from = (int) $invite['from_user'];
    if ($from === $userId) {
        return false;
    }
    $pdo = db();
    $pdo->beginTransaction();
    try {
        // the address has done its job
        $stmt = $pdo->prepare("UPDATE email_invites SET status = 'accepted', to_user = ?, email = '', responded_at = ? WHERE id = ? AND status = 'pending'");
        $stmt->execute([$userId, utc_now(), $invite['id']]);
        if (!$stmt->rowCount()) { // used a moment ago
            $pdo->rollBack();
            return false;
        }
        befriend_by_invite($from, $userId, $friends);
        $stubId = (int) $invite['stub_id'];
        if ($stubId && email_invite_concert($invite) && !is_on_stub($stubId, $userId)) {
            $stmt = $pdo->prepare("SELECT 1 FROM stub_invites WHERE stub_id = ? AND to_user = ? AND status = 'pending'");
            $stmt->execute([$stubId, $userId]);
            if (!$stmt->fetchColumn()) {
                $pdo->prepare('INSERT INTO stub_invites (stub_id, concert_id, from_user, to_user, created_at) VALUES (?, ?, ?, ?, ?)')
                    ->execute([$stubId, (int) $invite['concert_id'], $from, $userId, utc_now()]);
            }
        }
        $pdo->commit();
    } catch (Throwable $e) {
        $pdo->rollBack();
        throw $e;
    }
    return true;
}

function befriend_by_invite(int $from, int $userId, bool $friends): void
{
    if (are_friends($from, $userId)) {
        return;
    }
    $pending = pending_request($from, $userId);
    if ($pending && $friends) {
        db()->prepare("UPDATE friendships SET status = 'accepted', responded_at = ? WHERE id = ?")->execute([utc_now(), $pending['id']]);
    } elseif (!$pending) {
        db()->prepare('INSERT INTO friendships (from_user, to_user, status, created_at, responded_at) VALUES (?, ?, ?, ?, ?)')
            ->execute([$from, $userId, $friends ? 'accepted' : 'pending', utc_now(), $friends ? utc_now() : null]);
    }
}

/** Every open invite sent to an address that's known to be this person's. */
function claim_email_invites_for(string $email, int $userId): void
{
    $stmt = db()->prepare("SELECT * FROM email_invites WHERE email_hash = ? AND status = 'pending' AND created_at >= ?");
    $stmt->execute([email_hash($email), gmdate('Y-m-d H:i:s', time() - EMAIL_INVITE_DAYS * 86400)]);
    foreach ($stmt->fetchAll() as $invite) {
        claim_email_invite($invite, $userId, false);
    }
}

/** Writes and sends the email. $concert is null for an invite to be friends. */
function send_invite_email(string $to, string $fname, string $lname, ?array $concert, string $token): bool
{
    $site = mail_site();
    $name = mail_line("$fname $lname", 62);
    $first = mail_line($fname, 30);
    $link = "$site/invite#$token";
    $stop = "$site/invite?stop=1#$token";
    $show = null;
    if ($concert) {
        $artist = mail_line($concert['artist'], 70);
        $upcoming = $concert['date'] >= date('Y-m-d');
        $what = isset($concert['kind']) ? 'festival' : 'show';
        $when = (new DateTime($concert['date']))->format('l, F j, Y');
        if (isset($concert['end_date']) && $concert['end_date'] !== $concert['date']) {
            $when = (new DateTime($concert['date']))->format('F j') . ' to ' . (new DateTime($concert['end_date']))->format('F j, Y');
        }
        $where = mail_line($concert['location'], 90);
        $show = [$artist, $when, $where];
        $subject = $upcoming ? "$name is going to $artist with you" : "$name saved your $artist ticket stub";
        $lead = $upcoming
            ? "$name added you to this $what on CrowdNote. Join to keep the stub, see who’s going, and share photos afterwards."
            : "$name says you were at this $what together. Join CrowdNote to keep the stub, " . ($what === 'festival' ? 'rate the artists you saw, and share your photos.' : "rate the show, and see what $first thought of it.");
        $button = 'Get your stub';
    } else {
        $subject = "$name invited you to CrowdNote";
        $lead = "$name wants to be your friend on CrowdNote, a diary of every concert you’ve been to. Rate shows, share stubs with the people you went with, and see what your friends thought.";
        $button = 'Join ' . $first;
    }
    $why = "You got this because $name typed in your address. If you don’t know them, you can ignore it.";
    $days = EMAIL_INVITE_DAYS;
    $text = "$lead\n\n" . ($show ? implode("\n", array_filter($show)) . "\n\n" : '')
        . "$button:\n$link\n\nThe link is just for you and works for $days days.\n\n--\n$why\nStop invites to this address: $stop\nQuestions? support@colinmatti.com\n";

    $e = fn (string $s) => htmlspecialchars($s, ENT_QUOTES);
    // only Ticketmaster's photos: any other link was typed by someone, and would tell its owner when this is opened
    $cover = $concert['cover_img'] ?? '';
    $photo = preg_match('#^https://s1\.ticketm\.net/[\w./-]+$#', $cover)
        ? '<tr><td><img src="' . $e(preg_replace('/_SOURCE$/', '_RETINA_LANDSCAPE_16_9.jpg', $cover)) . '" width="480" alt="" style="display:block;width:100%;height:auto;border-radius:18px 18px 0 0"></td></tr>'
        : '';
    $ticket = $show ? '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 26px;background:#23284f;border-radius:18px">' . $photo
        . '<tr><td style="padding:18px 22px"><div style="font-size:24px;font-weight:800;color:#ffffff">' . $e($show[0]) . '</div>'
        . '<div style="padding-top:6px;font-size:15px;color:#c3cdf7">' . $e($show[1]) . ($show[2] !== '' ? '<br>' . $e($show[2]) : '') . '</div></td></tr></table>' : '';
    $html = '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>' . $e($subject) . '</title></head>'
        . '<body style="margin:0;background:#0f1023;font-family:-apple-system,BlinkMacSystemFont,\'Segoe UI\',Roboto,Helvetica,Arial,sans-serif">'
        . '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#0f1023"><tr><td align="center" style="padding:32px 14px">'
        . '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:540px;background:#181a36;border-radius:26px"><tr><td style="padding:30px">'
        . '<div style="padding-bottom:22px;font-size:18px;font-weight:800;color:#ffffff"><img src="' . $e($site) . '/email-logo.png" width="28" height="28" alt="" style="vertical-align:middle;margin-right:8px">CrowdNote</div>'
        . '<p style="margin:0 0 24px;font-size:17px;line-height:1.55;color:#e6e9f7">' . $e($lead) . '</p>' . $ticket
        . '<table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="background:#5b6fe0;border-radius:999px"><a href="' . $e($link) . '" style="display:inline-block;padding:15px 30px;font-size:16px;font-weight:700;color:#ffffff;text-decoration:none">' . $e($button) . '</a></td></tr></table>'
        . "<p style=\"margin:18px 0 0;font-size:13px;color:#9aa0b8\">The link is just for you and works for $days days.</p>"
        . '</td></tr></table><p style="max-width:500px;margin:20px auto 0;font-size:12px;line-height:1.6;color:#8e95b3">' . $e($why)
        . ' <a href="' . $e($stop) . '" style="color:#a9b8f3">Stop invites to this address</a>. Questions? support@colinmatti.com</p>'
        . '</td></tr></table></body></html>';
    return send_mail($to, $subject, $text, $html);
}
