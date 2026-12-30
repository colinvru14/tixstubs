<?php
/**
 * What the site tells people by itself (user_alerts, which the bell shows too): a price that dropped on a show they
 * track, a show today, rating yesterday's, and artists of theirs coming near them. And sending the emails that wait,
 * and the one about what broke (errors.php).
 *
 * This is background work (notify_run), done by notify-worker.php. A scheduled job on the server should start it every
 * 15 minutes; it also starts itself when someone has CrowdNote open (notify_wake), so it isn't lost without one.
 * Running it more often does no harm.
 *
 * Config ([crowdnote] group), only for tests:
 *   notify_auto=0       leaves out notify_wake
 *   notify_users        only people whose username starts with this
 */
require_once __DIR__ . '/notifications.php';
require_once __DIR__ . '/push.php';
require_once __DIR__ . '/show-pages.php';
require_once __DIR__ . '/media-queue.php';
require_once __DIR__ . '/discover.php';

const NOTIFY_EVERY = 10 * 60;
const DROP_SHARE = 0.10;         // of the price: less isn't worth hearing of. Say the same in FestivalPage.tsx
const DROP_QUIET = 20 * 3600;    // between two about the same show
const DROP_CHECK_HOURS = 3;      // after a price went stale; each show is asked about every 4 hours
const DROP_PAGES = 8;            // asked about in one run: NeedATicket allows 60 searches an hour, and visitors need some
const NEAR_EVERY = 20 * 3600;    // for one person
const NEAR_PEOPLE = 5;           // in one run: each takes a few of Ticketmaster's searches
const NEAR_FORGET = 21 * 86400;  // an artist who hasn't been on the list this long is news again
const DAY_FROM = 10;             // o'clock where they are
const DAY_UNTIL = 21;
const DEFAULT_ZONE = 'America/Toronto';

/** Starts the background work if it's been a while. Quick: nobody waits for the work itself. */
function notify_wake(): void
{
    if (config('crowdnote', 'notify_auto') === '0' || !function_exists('exec') || (int) site_state('notify_ran') > time() - NOTIFY_EVERY) {
        return;
    }
    $php = media_php();
    if (!$php) {
        return;
    }
    set_site_state('notify_ran', (string) time()); // so the next visitor doesn't start another
    $close = implode(' ', array_map(fn ($fd) => "$fd>&-", range(3, 9))); // as in media_wake()
    exec('nohup nice -n 19 ' . escapeshellarg($php) . ' ' . escapeshellarg(__DIR__ . '/notify-worker.php') . " </dev/null >/dev/null 2>&1 $close &");
}

const NOTIFY_WORK = ['prices', 'reminders', 'shows', 'emails', 'errors'];

/** Everything that's due. $only: some of it (tests). Returns what it did, or null if another is at it. */
function notify_run(array $only = NOTIFY_WORK): ?array
{
    $lock = db()->quote('notify-' . db()->query('SELECT DATABASE()')->fetchColumn());
    if (!db()->query("SELECT GET_LOCK($lock, 0)")->fetchColumn()) {
        return null;
    }
    set_site_state('notify_ran', (string) time());
    $did = [];
    $work = ['prices' => 'tell_price_drops', 'reminders' => 'tell_reminders', 'shows' => 'tell_new_shows', 'emails' => fn () => send_waiting_emails(notify_only_sql()), 'errors' => 'send_error_summary'];
    foreach (array_intersect_key($work, array_flip($only)) as $name => $do) {
        try {
            $did[$name] = $do();
        } catch (Throwable $e) { // the rest still goes on
            error_log("[crowdnote api] notify $name: $e");
            record_exception($e);
            $did[$name] = 'failed';
        }
    }
    db()->prepare('DELETE FROM user_alerts WHERE created_at < ?')->execute([gmdate('Y-m-d H:i:s', time() - BELL_DAYS * 86400)]);
    db()->query("SELECT RELEASE_LOCK($lock)")->fetchColumn();
    return $did;
}

/** SQL: whether a user (u, with push_settings ps and email_settings es joined) wants a kind of alert anywhere at all. */
function wants_sql(string $setting): string
{
    return "(COALESCE(ps.$setting, 1) = 1 OR COALESCE(es.$setting, " . EMAIL_SETTINGS[$setting] . ') = 1)';
}

/** SQL about users (u): see notify_users in the config. */
function notify_only_sql(): string
{
    $start = config('crowdnote', 'notify_users');
    return $start === null ? '1' : 'u.username LIKE ' . db()->quote("$start%");
}

const SETTINGS_JOIN = 'LEFT JOIN push_settings ps ON ps.user_id = u.id LEFT JOIN email_settings es ON es.user_id = u.id';

/** Tells someone, once for each $key. $about: {concert_id, festival_id or page_id}, whose going takes it from the bell. Returns whether it was new. */
function add_alert(int $userId, string $key, string $kind, string $title, string $text, array $open, array $about = [], ?array $credit = null): bool
{
    $stmt = db()->prepare('INSERT IGNORE INTO user_alerts (user_id, alert_key, kind, concert_id, festival_id, page_id, title, text, open, credit, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
    $stmt->execute([$userId, $key, $kind, $about['concert_id'] ?? null, $about['festival_id'] ?? null, $about['page_id'] ?? null, mb_substr($title, 0, 300), mb_substr($text, 0, 500),
        json_encode($open), $credit ? json_encode($credit, JSON_UNESCAPED_SLASHES) : '', utc_now()]);
    if (!$stmt->rowCount()) {
        return false;
    }
    push_send([$userId => $open], BELL_SETTINGS[$kind], $title, $text . ($credit ? " Price from {$credit['name']}." : ''), $key);
    return true;
}

// Prices

/** "$84 USD", as a bare $ could be anyone's. The website writes them the same (money.ts). */
function money_text(float $amount, string $currency): string
{
    $sign = ['USD' => '$', 'CAD' => '$', 'AUD' => '$', 'NZD' => '$', 'MXN' => '$', 'GBP' => '£', 'EUR' => '€', 'JPY' => '¥', 'BRL' => 'R$'][$currency] ?? '';
    return $sign . number_format($amount, fmod($amount, 1.0) === 0.0 ? 0 : 2) . " $currency";
}

/** Asks again about tracked shows, and tells whoever tracks one that's dropped. */
function tell_price_drops(): int
{
    $today = gmdate('Y-m-d');
    $stmt = db()->prepare('SELECT p.id FROM festival_pages p WHERE p.date >= ? AND (p.prices_until IS NULL OR p.prices_until <= ?)
        AND EXISTS (SELECT 1 FROM show_watches w JOIN users u ON u.id = w.user_id WHERE w.page_id = p.id AND ' . notify_only_sql() . ') ORDER BY p.prices_until, p.id LIMIT ' . DROP_PAGES);
    $stmt->execute([$today, gmdate('Y-m-d H:i:s', time() - DROP_CHECK_HOURS * 3600)]);
    foreach (festival_page_facts($stmt->fetchAll(PDO::FETCH_COLUMN), 0) as $page) {
        show_prices($page);
    }

    $stmt = db()->prepare('SELECT w.*, p.prices, ' . wants_sql('prices') . " AS wanted FROM show_watches w JOIN festival_pages p ON p.id = w.page_id JOIN users u ON u.id = w.user_id " . SETTINGS_JOIN . '
        WHERE p.date >= ? AND p.prices IS NOT NULL AND ' . notify_only_sql() . ' ORDER BY w.page_id');
    $stmt->execute([$today]);
    $watches = $stmt->fetchAll();
    $facts = festival_page_facts(array_unique(array_column($watches, 'page_id')), 0);
    $told = 0;
    foreach ($watches as $w) {
        $prices = json_decode($w['prices'], true);
        $source = $prices['sources'][0] ?? null;
        $page = $facts[(int) $w['page_id']] ?? null;
        if (!$source || !$page || ($prices['at'] ?? 0) < time() - 86400) {
            continue;
        }
        $fees = $source['with_fees'] !== null;
        $now = (float) ($source['with_fees'] ?? $source['price']);
        $then = $w['price'] === null ? null : (float) $w['price'];
        // only the same thing is compared, and nothing older than we may keep
        $same = $then !== null && $w['currency'] === $source['currency'] && (bool) $w['with_fees'] === $fees && $w['price_at'] > gmdate('Y-m-d H:i:s', time() - PRICE_HISTORY_DAYS * 86400);
        $keep = function (bool $telling) use ($w, $now, $source, $fees): void {
            db()->prepare('UPDATE show_watches SET price = ?, currency = ?, with_fees = ?, price_at = ?' . ($telling ? ', told_at = UTC_TIMESTAMP()' : '') . ' WHERE user_id = ? AND page_id = ?')
                ->execute([$now, $source['currency'], (int) $fees, gmdate('Y-m-d H:i:s'), $w['user_id'], $w['page_id']]);
        };
        if (!$same || $now > $then) {
            $keep(false); // from here on, a drop is counted from this
        } elseif ($now <= $then * (1 - DROP_SHARE) && ($w['told_at'] === null || $w['told_at'] < gmdate('Y-m-d H:i:s', time() - DROP_QUIET))) {
            $keep(true);
            $stmt = db()->prepare('SELECT 1 FROM concerts WHERE user_id = ? AND page_id = ?');
            $stmt->execute([$w['user_id'], $w['page_id']]);
            if ($w['wanted'] && !$stmt->fetchColumn()) { // whoever has added it has their ticket
                $day = (new DateTime($page['start_date']))->format('M j');
                $told += (int) add_alert((int) $w['user_id'], "price-{$w['page_id']}-" . gmdate('YmdH'), 'price_drop',
                    "{$page['name']} tickets dropped to " . money_text($now, $source['currency']),
                    'Down ' . round(100 * (1 - $now / $then)) . '% from ' . money_text($then, $source['currency']) . " on {$source['name']}, for $day" . ($page['location'] !== '' ? " at {$page['location']}" : '') . '.',
                    ['festival_page' => (int) $w['page_id'], 'topic' => null, 'show' => true], ['page_id' => (int) $w['page_id']], ['name' => $source['by'], 'url' => $source['url']]);
            }
        }
    }
    return $told;
}

// Your own shows

function local_time(string $zone, ?int $now = null): DateTime
{
    try {
        $tz = new DateTimeZone($zone ?: DEFAULT_ZONE);
    } catch (Throwable) {
        $tz = new DateTimeZone(DEFAULT_ZONE);
    }
    return (new DateTime('@' . ($now ?? time())))->setTimezone($tz);
}

/** During the day where they are: a show today, and rating yesterday's. */
function tell_reminders(): int
{
    $near = [gmdate('Y-m-d', time() - 2 * 86400), gmdate('Y-m-d', time() + 86400)];
    $who = "COALESCE(n.time_zone, '') AS zone";
    $join = 'JOIN users u ON u.id = x.user_id LEFT JOIN notify_state n ON n.user_id = u.id ' . SETTINGS_JOIN . ' WHERE ' . notify_only_sql() . ' AND ' . wants_sql('reminders');
    $stmt = db()->prepare("SELECT x.id, x.user_id, x.artist, x.date, x.location, x.rating, $who FROM concerts x $join AND x.festival_id IS NULL AND x.date BETWEEN ? AND ?");
    $stmt->execute($near);
    $told = 0;
    foreach ($stmt->fetchAll() as $c) {
        $now = local_time($c['zone']);
        $hour = (int) $now->format('G');
        $id = (int) $c['id'];
        $open = ['concert' => $id, 'date' => $c['date']];
        $venue = trim(explode(',', $c['location'])[0]);
        if ($hour < DAY_FROM || $hour >= DAY_UNTIL) {
            continue;
        }
        if ($c['date'] === $now->format('Y-m-d')) {
            $told += (int) add_alert((int) $c['user_id'], "day-c$id-{$c['date']}", 'show_day', "{$c['artist']} tonight", $venue !== '' ? "At $venue. Have a great show!" : 'Have a great show!', $open, ['concert_id' => $id]);
        } elseif ($c['date'] === $now->modify('-1 day')->format('Y-m-d') && $c['rating'] === null) {
            $told += (int) add_alert((int) $c['user_id'], "rate-c$id-{$c['date']}", 'rate_show', "How was {$c['artist']}?", 'Rate it while it’s still ringing in your ears.', $open, ['concert_id' => $id]);
        }
    }
    $stmt = db()->prepare("SELECT x.id, x.user_id, x.festival, x.start_date, x.end_date, $who FROM festivals x $join AND (x.start_date BETWEEN ? AND ? OR x.end_date BETWEEN ? AND ?)");
    $stmt->execute([...$near, ...$near]);
    foreach ($stmt->fetchAll() as $f) {
        $now = local_time($f['zone']);
        $hour = (int) $now->format('G');
        $id = (int) $f['id'];
        if ($hour < DAY_FROM || $hour >= DAY_UNTIL) {
            continue;
        }
        if ($f['start_date'] === $now->format('Y-m-d')) {
            $told += (int) add_alert((int) $f['user_id'], "day-f$id-{$f['start_date']}", 'show_day', "{$f['festival']} starts today", 'Your packing list, the forecast and the chat are on its page.', ['festival' => $id], ['festival_id' => $id]);
        } elseif ($f['end_date'] === $now->modify('-1 day')->format('Y-m-d')) {
            $told += (int) add_alert((int) $f['user_id'], "rate-f$id-{$f['end_date']}", 'rate_show', "How was {$f['festival']}?", 'Pick the artists you saw, and rate them.', ['festival' => $id], ['festival_id' => $id]);
        }
    }
    return $told;
}

// New shows

/** Once a day for each person with an area on Discover: which of their artists have a show near them that they haven't heard of. */
function tell_new_shows(): int
{
    if (!config('crowdnote', 'ticketmaster_key')) {
        return 0;
    }
    $stmt = db()->prepare("SELECT u.id, a.label, n.shows_checked_at, COALESCE(n.time_zone, '') AS zone FROM user_areas a JOIN users u ON u.id = a.user_id LEFT JOIN notify_state n ON n.user_id = u.id " . SETTINGS_JOIN . '
        WHERE ' . notify_only_sql() . ' AND ' . wants_sql('shows') . ' AND (n.shows_checked_at IS NULL OR n.shows_checked_at < ?) ORDER BY n.shows_checked_at LIMIT 200');
    $stmt->execute([gmdate('Y-m-d H:i:s', time() - NEAR_EVERY)]);
    $told = $asked = 0;
    foreach ($stmt->fetchAll() as $u) {
        $hour = (int) local_time($u['zone'])->format('G');
        if ($asked >= NEAR_PEOPLE) {
            break;
        }
        if ($hour < DAY_FROM || $hour >= DAY_UNTIL) {
            continue;
        }
        $asked++;
        $id = (int) $u['id'];
        $page = discover_page($id, user_area($id), false);
        db()->prepare('INSERT INTO notify_state (user_id, shows_checked_at) VALUES (?, UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE shows_checked_at = UTC_TIMESTAMP()')->execute([$id]);
        db()->prepare('DELETE FROM known_shows WHERE user_id = ? AND seen_at < ?')->execute([$id, gmdate('Y-m-d H:i:s', time() - NEAR_FORGET)]);
        $stmt = db()->prepare('SELECT artist_key FROM known_shows WHERE user_id = ?');
        $stmt->execute([$id]);
        $known = array_flip($stmt->fetchAll(PDO::FETCH_COLUMN));
        $save = db()->prepare('REPLACE INTO known_shows (user_id, artist_key, seen_at) VALUES (?, ?, UTC_TIMESTAMP())');
        $new = [];
        foreach ($page['sections']['favorites'] as $show) {
            $key = mb_substr($show['key'], 0, 200);
            if (!isset($known[$key])) {
                $new[$key] = $show;
            }
            $save->execute([$id, $key]);
        }
        if ($u['shows_checked_at'] === null || !$new) {
            continue; // the first time, everything is new, and it's all on Discover
        }
        $new = array_values($new);
        $names = array_column($new, 'artist');
        $where = fn (array $s) => (new DateTime($s['date']))->format('F j') . ($s['venue'] !== '' ? " at {$s['venue']}" : '') . ($s['city'] !== '' ? ", {$s['city']}" : '');
        $told += count($new) === 1
            ? (int) add_alert($id, 'near-' . gmdate('Ymd'), 'new_shows', "{$names[0]} is coming near you", $where($new[0]) . '.', ['discover' => true])
            : (int) add_alert($id, 'near-' . gmdate('Ymd'), 'new_shows', count($new) . ' of your artists are coming near you',
                implode(', ', array_slice($names, 0, 4)) . (count($names) > 4 ? ' and ' . (count($names) - 4) . ' more' : '') . '.', ['discover' => true]);
    }
    return $told;
}
