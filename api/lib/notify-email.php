<?php
/**
 * Notifications by email. They're what's new in the bell, gathered: the first thing that happens starts a wait of
 * EMAIL_WAIT minutes, and then one email has everything since. Someone who has opened CrowdNote in the meantime has
 * seen it there and isn't emailed.
 *
 * Nobody is emailed at an address they haven't shown to be theirs (users.email_confirmed_at): signing up only takes
 * typing one. Every email has a link to change or stop them that works without logging in.
 */
require_once __DIR__ . '/site-state.php';
require_once __DIR__ . '/limits.php';
require_once __DIR__ . '/mailer.php';

/** What can be emailed, each a column of email_settings, and whether it is to start with. Keep the columns' defaults the same. */
const EMAIL_SETTINGS = ['likes' => 0, 'comments' => 1, 'photos' => 0, 'requests' => 1, 'invites' => 1, 'forum' => 0, 'prices' => 0, 'reminders' => 0, 'shows' => 1];
const EMAIL_WAIT = 10;       // minutes
const EMAIL_ITEMS = 8;       // listed in one email
const CONFIRM_DAYS = 7;
/** Which setting each kind of thing in the bell belongs to. */
const BELL_SETTINGS = [
    'like_rating' => 'likes', 'like_comment' => 'likes', 'like_post' => 'likes', 'comment' => 'comments', 'reply' => 'comments', 'stub_comment' => 'comments', 'media' => 'photos',
    'friends' => 'requests', 'request' => 'requests', 'invite' => 'invites', 'joined' => 'invites', 'festival_reply' => 'forum', 'forum_also' => 'forum',
    'price_drop' => 'prices', 'new_shows' => 'shows', 'show_day' => 'reminders', 'rate_show' => 'reminders',
];

/** {likes: bool, ...} */
function email_settings(int $userId): array
{
    $stmt = db()->prepare('SELECT ' . implode(', ', array_keys(EMAIL_SETTINGS)) . ' FROM email_settings WHERE user_id = ?');
    $stmt->execute([$userId]);
    return array_map('boolval', $stmt->fetch() ?: EMAIL_SETTINGS);
}

/** Changes some of push_settings or email_settings. $change: {setting: bool}, with settings that exist. */
function save_settings(string $table, int $userId, array $change): void
{
    db()->prepare("INSERT IGNORE INTO $table (user_id) VALUES (?)")->execute([$userId]);
    foreach ($change as $setting => $on) {
        db()->prepare("UPDATE $table SET $setting = ? WHERE user_id = ?")->execute([(int) $on, $userId]);
    }
}

/** Something happened that these people may be emailed about, unless they come and see it first. */
function email_waits(array $userIds, string $setting): void
{
    if (!mail_ready() || !isset(EMAIL_SETTINGS[$setting])) {
        return;
    }
    $save = db()->prepare('INSERT INTO notify_state (user_id, email_since) VALUES (?, ?) ON DUPLICATE KEY UPDATE email_since = COALESCE(email_since, VALUES(email_since))');
    foreach ($userIds as $id) {
        if (email_settings($id)[$setting]) {
            $save->execute([$id, gmdate('Y-m-d H:i:s', time() - 60)]); // it happened just before this
        }
    }
}

/** They're here, and the bell shows it; or it's been emailed. */
function email_not_needed(int $userId): void
{
    db()->prepare('UPDATE notify_state SET email_since = NULL, emailed_until = ? WHERE user_id = ? AND email_since IS NOT NULL')->execute([gmdate('Y-m-d H:i:s'), $userId]);
}

/** Sends the emails whose wait is over. $only: SQL about the users (u). Returns how many. */
function send_waiting_emails(string $only = '1'): int
{
    if (!mail_ready()) {
        return 0;
    }
    $stmt = db()->prepare('SELECT n.user_id, n.email_since, n.emailed_until, u.username, u.email, u.email_confirmed_at, u.bell_seen_at FROM notify_state n JOIN users u ON u.id = n.user_id
        WHERE n.email_since <= ? AND ' . $only . ' ORDER BY n.email_since LIMIT 100');
    $stmt->execute([gmdate('Y-m-d H:i:s', time() - EMAIL_WAIT * 60)]);
    $sent = 0;
    foreach ($stmt->fetchAll() as $u) {
        $id = (int) $u['user_id'];
        email_not_needed($id); // first, so one that goes wrong isn't sent again and again
        if ($u['email_confirmed_at'] === null || !filter_var($u['email'], FILTER_VALIDATE_EMAIL)) {
            continue;
        }
        $settings = email_settings($id);
        $since = max($u['email_since'], (string) $u['emailed_until'], (string) $u['bell_seen_at']);
        $items = array_values(array_filter(notifications($id), fn ($i) => $settings[BELL_SETTINGS[$i['kind']]] && gmdate('Y-m-d H:i:s', strtotime($i['at'])) > $since));
        if ($items && send_bell_email($u + ['id' => $id], $items)) {
            $sent++;
        }
    }
    return $sent;
}

function send_bell_email(array $user, array $items): bool
{
    $site = mail_site();
    $e = fn (string $s) => htmlspecialchars($s, ENT_QUOTES);
    $first = notification_sentence($items[0]);
    $count = count($items);
    $lines = [];
    $rows = '';
    foreach (array_slice($items, 0, EMAIL_ITEMS) as $item) {
        $says = mail_line(notification_sentence($item), 220);
        $quote = $item['text'] !== '' ? mail_line($item['text'], BELL_TEXT) : '';
        $link = $site . notification_path($item['open']);
        $credit = $item['credit'] ?? null;
        $lines[] = "- $says" . ($quote !== '' ? "\n  $quote" : '') . "\n  $link" . ($credit ? "\n  Price from {$credit['name']}: {$credit['url']}" : '');
        $rows .= '<tr><td style="padding:16px 20px;border-top:1px solid #31376a"><a href="' . $e($link) . '" style="font-size:16px;line-height:1.45;font-weight:700;color:#ffffff;text-decoration:none">' . $e($says) . '</a>'
            . ($quote !== '' ? '<div style="padding-top:5px;font-size:14px;line-height:1.5;color:#c3cdf7">' . $e($quote) . '</div>' : '')
            . ($credit ? '<div style="padding-top:5px;font-size:13px"><a href="' . $e($credit['url']) . '" style="color:#a9b8f3">Price from ' . $e($credit['name']) . '</a></div>' : '') . '</td></tr>';
    }
    $more = $count - count($lines);
    if ($more > 0) {
        $lines[] = "- and $more more";
        $rows .= '<tr><td style="padding:14px 20px;border-top:1px solid #31376a;font-size:14px;color:#c3cdf7">And ' . $more . ' more</td></tr>';
    }
    $token = email_token($user['id'], $user['email']);
    return send_page(
        $user['email'],
        mb_substr($first, 0, 110) . ($count > 1 ? ' and ' . ($count - 1) . ' more' : ''),
        $count > 1 ? 'Here’s what’s new since you were last on CrowdNote.' : 'New on CrowdNote:',
        implode("\n\n", $lines),
        '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 26px;background:#23284f;border-radius:18px">' . preg_replace('/border-top:1px solid #31376a/', '', $rows, 1) . '</table>',
        $count > 1 ? 'Open CrowdNote' : 'Have a look',
        $count > 1 ? $site : $site . notification_path($items[0]['open']),
        '',
        "You got this because notifications by email are on for @{$user['username']}.",
        ['Choose which ones you get, or stop them', "$site/emails#$token"],
        // the unsubscribe button mail apps show
        ['List-Unsubscribe' => "<$site/api/email-settings/?t=$token>", 'List-Unsubscribe-Post' => 'List-Unsubscribe=One-Click']
    );
}

/** Where on the site a notification leads. The Dashboard reads it (openLink in Dashboard.tsx). $open: see notifications(). */
function notification_path(array $open): string
{
    return '/go?' . http_build_query(array_map(fn ($v) => $v === true ? '1' : $v, array_filter($open, fn ($v) => $v !== null && $v !== false)));
}

/** What a thing in the bell says, as plain text. The website has the same in Sentence (NotificationBell.tsx). */
function notification_sentence(array $item): string
{
    $people = array_map(fn ($p) => trim("{$p['fname']} {$p['lname']}") ?: $p['username'], $item['people']);
    $others = $item['others'];
    $who = $people
        ? implode(', ', $people) . ($others ? " and $others other" . ($others === 1 ? '' : 's') : '')
        : ($others === 1 ? 'Someone' : "$others people");
    $title = $item['title'];
    $count = $item['count'];
    $media = $item['media'] ?? '';
    $added = $media === 'both' ? "$count photos and videos" : ($count === 1 ? "a $media" : "$count {$media}s");
    return match ($item['kind']) {
        'like_rating' => "$who liked your rating of $title",
        'like_comment' => "$who liked your comment on $title",
        'like_post' => "$who liked your post",
        'comment' => "$who commented on your rating of $title",
        'reply' => ($item['owner'] ?? '') !== '' ? "$who also commented on {$item['owner']}’s rating of $title" : "$who replied on their rating of $title",
        'stub_comment' => "$who commented on $title",
        'media' => "$who added $added to $title",
        'friends' => "You and $who are now friends",
        'request' => "$who wants to be your friend",
        'invite' => "$who added you to $title",
        'joined' => "$who accepted your invite to $title",
        'festival_reply' => "$who replied to your topic “{$title}”",
        'forum_also' => "$who also replied to “{$title}”",
        default => $title, // nobody did it
    };
}

// Links in emails that work without logging in. They stop working if the account's address changes.

function email_signature(string $what): string
{
    return substr(hash_hmac('sha256', $what, site_secret('email_key', fn () => bin2hex(random_bytes(32)))), 0, 40);
}

/** The secret in the link to someone's email settings. */
function email_token(int $userId, string $email): string
{
    return "$userId-" . email_signature("settings|$userId|" . mb_strtolower($email));
}

/** Whose email settings a link is for: {id, username, email}, or null. */
function email_token_user(string $token): ?array
{
    if (!preg_match('/^(\d{1,10})-[0-9a-f]{40}$/', $token, $m)) {
        return null;
    }
    $user = email_user((int) $m[1]);
    return $user && hash_equals(email_token($user['id'], $user['email']), $token) ? $user : null;
}

function email_user(int $userId): ?array
{
    $stmt = db()->prepare('SELECT id, username, fname, email, email_confirmed_at, new_email FROM users WHERE id = ?');
    $stmt->execute([$userId]);
    $user = $stmt->fetch();
    return $user ? ['id' => (int) $user['id']] + $user : null;
}

// Showing that an address is yours

function confirm_email(int $userId): void
{
    db()->prepare('UPDATE users SET email_confirmed_at = ? WHERE id = ? AND email_confirmed_at IS NULL')->execute([gmdate('Y-m-d H:i:s'), $userId]);
}

function confirm_token(array $user, string $email, int $until): string
{
    return "{$user['id']}-$until-" . email_signature("confirm|{$user['id']}|$until|" . mb_strtolower($email));
}

/** Whose address a link confirms, or null if it's old or made up. 'opened' is the address: their email, or the new_email they want. */
function confirm_token_user(string $token): ?array
{
    if (!preg_match('/^(\d{1,10})-(\d{10})-[0-9a-f]{40}$/', $token, $m) || (int) $m[2] < time()) {
        return null;
    }
    $user = email_user((int) $m[1]);
    foreach ($user ? array_filter([$user['email'], $user['new_email']]) : [] as $email) {
        if (hash_equals(confirm_token($user, $email, (int) $m[2]), $token)) {
            return $user + ['opened' => $email];
        }
    }
    return null;
}

/** Makes the address they asked for theirs, now that its link was opened, and tells the old one. False if they've changed their mind since. */
function change_email(array $user): bool
{
    $stmt = db()->prepare("UPDATE users SET email = new_email, new_email = '', email_confirmed_at = ? WHERE id = ? AND new_email = ?");
    $stmt->execute([gmdate('Y-m-d H:i:s'), $user['id'], $user['new_email']]);
    if (!$stmt->rowCount()) {
        return false;
    }
    db()->prepare('DELETE FROM password_resets WHERE user_id = ?')->execute([$user['id']]); // their links went to the old address
    if (mail_ready() && filter_var($user['email'], FILTER_VALIDATE_EMAIL)) {
        send_page(
            $user['email'],
            'Your CrowdNote email was changed',
            'Hi ' . mail_line($user['fname'], 30) . ". @{$user['username']} now uses another email address, so CrowdNote won’t write to this one about it any more.",
            '',
            '',
            'Open CrowdNote',
            mail_site(),
            '',
            'If this wasn’t you, write to us right away and we’ll help you take your account back.'
        );
    }
    return true;
}

/**
 * Emails the link, to their address or to the $new one they want instead. Returns false if it can't be sent now: not
 * set up, a bad address, or asked for too often.
 */
function send_confirm_email(int $userId, string $new = ''): bool
{
    $user = email_user($userId);
    $email = $new !== '' ? $new : (string) ($user['email'] ?? '');
    if (!$user || !mail_ready() || !filter_var($email, FILTER_VALIDATE_EMAIL)
        || take_attempt('confirm-email', mb_strtolower($email), 3, 86400) === null || take_attempt('confirm-place', client_place(), 20, 3600) === null) {
        return false;
    }
    $link = mail_site() . '/confirm-email#' . confirm_token($user, $email, time() + CONFIRM_DAYS * 86400);
    if ($new !== '') {
        return send_page(
            $email,
            'Confirm your new email for CrowdNote',
            'Hi ' . mail_line($user['fname'], 30) . ". Use this button to make this the email address of @{$user['username']}. Until you do, nothing changes.",
            '',
            '',
            'Use this address',
            $link,
            'The link works for ' . CONFIRM_DAYS . ' days.',
            'You got this because someone typed this address on their CrowdNote account. If it wasn’t you, ignore it and it won’t be used.'
        );
    }
    return send_page(
        $email,
        'Confirm your email for CrowdNote',
        'Hi ' . mail_line($user['fname'], 30) . ". Is this your address? Confirm it so we can email you when a friend adds you to a show, or a ticket price drops. You choose which emails you get.",
        '',
        '',
        'Yes, it’s mine',
        $link,
        'The link works for ' . CONFIRM_DAYS . ' days.',
        "You got this because someone made the CrowdNote account @{$user['username']} with this address. If it wasn’t you, ignore it and we won’t email you notifications."
    );
}
