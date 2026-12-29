<?php
/**
 * Blocking and reporting.
 *
 * Blocking works both ways: neither sees the other's ratings, comments, photos or videos, and they can't be
 * friends. Nobody is told. On a stub they share, each still sees that the other is on it.
 *
 * Something reported by REPORTS_TO_HIDE people is held (held = 1): only whoever made it sees it, until the email's
 * link is opened and someone decides. Leaving it up starts the count again; hiding it keeps it held for good.
 */
require_once __DIR__ . '/mailer.php';

const REPORTS_TO = 'support@colinmatti.com';
const REPORTS_TO_HIDE = 3;
const REPORTS_PER_DAY = 30;     // one person can make
const REPORTS_KEPT_DAYS = 365;
const REPORT_REASONS = [
    'spam' => 'Spam', 'harassment' => 'Harassment or bullying', 'hate' => 'Hate or threats', 'sexual' => 'Sexual or graphic',
    'private' => 'Someone’s private information', 'other' => 'Something else',
];
/** What can be reported, and the table that's in (a person isn't in one that can be held). */
const REPORT_TABLES = ['rating' => 'concerts', 'comment' => 'rating_comments', 'stub_comment' => 'stub_comments', 'media' => 'stub_media', 'festival_post' => 'festival_posts', 'person' => null];

/** Everyone who blocked this person or whom they blocked. */
function blocked_ids(int $userId): array
{
    static $known = [];
    if (!isset($known[$userId])) {
        $stmt = db()->prepare('SELECT IF(user_id = ?, blocked_id, user_id) FROM blocks WHERE ? IN (user_id, blocked_id)');
        $stmt->execute([$userId, $userId]);
        $known[$userId] = array_values(array_unique(array_map('intval', $stmt->fetchAll(PDO::FETCH_COLUMN))));
    }
    return $known[$userId];
}

function is_blocked(int $a, int $b): bool
{
    return in_array($b, blocked_ids($a), true);
}

/** Ids for "NOT IN (...)": everyone $userId is blocked from; 0 if nobody. Safe to put in SQL. */
function blocked_sql(int $userId): string
{
    return implode(',', blocked_ids($userId) ?: [0]);
}

/** Neither hears of the other's new ratings any more (see push.php). */
function drop_alerts(int $a, int $b): void
{
    db()->prepare('DELETE FROM friend_alerts WHERE (user_id = ? AND friend_id = ?) OR (user_id = ? AND friend_id = ?)')->execute([$a, $b, $b, $a]);
}

/** Ends what's between two people: the friendship or request, and invites to shows. */
function part_ways(int $a, int $b): void
{
    $pair = '((from_user = ? AND to_user = ?) OR (from_user = ? AND to_user = ?))';
    db()->prepare("UPDATE friendships SET status = 'removed', responded_at = ? WHERE status IN ('accepted', 'pending') AND $pair")->execute([utc_now(), $a, $b, $b, $a]);
    db()->prepare("UPDATE stub_invites SET status = 'cancelled', responded_at = ? WHERE status = 'pending' AND $pair")->execute([utc_now(), $a, $b, $b, $a]);
    drop_alerts($a, $b);
}

/** Emails a report, with the link to decide about it. */
function send_report_email(array $report, string $token, int $count): bool
{
    $what = REPORT_LABELS[$report['kind']];
    $held = $count >= REPORTS_TO_HIDE && $report['kind'] !== 'person';
    $lines = [
        'Reported' => $report['owner'],
        'Reason' => REPORT_REASONS[$report['reason']],
        'Reported by' => $report['reporter'],
        'They added' => $report['details'],
        'What it says' => $report['snapshot'],
    ];
    $text = '';
    $html = '';
    foreach ($lines as $label => $value) {
        if ($value !== '') {
            $value = mail_line($value, 1500);
            $text .= "$label: $value\n";
            $html .= '<p style="margin:0 0 12px;font-size:15px;line-height:1.5;color:#e6e9f7"><strong style="color:#a9b8f3">' . $label . '</strong><br>' . htmlspecialchars($value, ENT_QUOTES) . '</p>';
        }
    }
    $lead = "Someone reported $what on CrowdNote." . ($held ? " $count people have now reported it, so it’s hidden from everyone until you decide." : '');
    return send_page(
        REPORTS_TO, ($held ? 'Hidden after ' . $count . ' reports: ' : 'Reported: ') . "$what by {$report['owner']}", $lead, trim($text),
        '<div style="margin:0 0 24px;padding:18px 20px 8px;background:#20234a;border-radius:18px">' . $html . '</div>',
        'Look at it', mail_site() . "/report#$token", 'Anyone with this link can decide, so don’t forward it.', 'You get these because you run CrowdNote.'
    );
}

const REPORT_LABELS = ['rating' => 'a rating', 'comment' => 'a comment', 'stub_comment' => 'a comment', 'media' => 'a photo or video', 'festival_post' => 'something on a festival or show page', 'person' => 'a person'];

/** The text of something reported, now: null if it's gone. */
function reported_text(string $kind, int $id): ?string
{
    $sql = [
        'rating' => "SELECT CONCAT(artist, ', ', date, ': ', rating, ' stars. ', rating_note, IF(favourite_song = '', '', CONCAT(' Favourite song: ', favourite_song))) FROM concerts WHERE id = ? AND rating IS NOT NULL",
        'comment' => 'SELECT body FROM rating_comments WHERE id = ?',
        'stub_comment' => 'SELECT body FROM stub_comments WHERE id = ?',
        'media' => "SELECT IF(kind = 'video', 'A video', 'A photo') FROM stub_media WHERE id = ? AND status IN ('ready', 'processing')",
        'festival_post' => "SELECT CONCAT(IF(title = '', '', CONCAT(title, ': ')), body) FROM festival_posts WHERE id = ?",
        'person' => "SELECT CONCAT(fname, ' ', lname) FROM users WHERE id = ?",
    ][$kind];
    $stmt = db()->prepare($sql);
    $stmt->execute([$id]);
    $text = $stmt->fetchColumn();
    return $text === false ? null : trim((string) $text);
}
