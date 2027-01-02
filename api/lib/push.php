<?php
/**
 * Telling people when something happens: on the iPhone app, through Apple's push service (APNs), on the Android app
 * (fcm.php), in browsers
 * (web-push.php), and by email if they don't come and see it (notify-email.php). It's likes and comments on what's
 * yours, photos and videos on your shows, friend requests (and yours being accepted), being added to a show, replies in
 * the forum, the chat, and a friend rating a show, for the friends you've turned that on for. What nobody did, such as
 * a price that dropped, comes from notify.php.
 *
 * They're worked out and sent after the answer has gone back (push_later), so nobody waits for Apple. Each opens
 * something in the app ("open"): one of those in notifications().
 * As everywhere, blocked people don't reach each other, and only friends (and people on the same show) are named.
 *
 * Config ([crowdnote] group):
 *   apns_key_id, apns_private_key_file   a key with "Apple Push Notifications service" from developer.apple.com, outside the web root
 *   apple_team_id, apple_app_id          as for signing in (see oauth.php)
 *   push_dir                             instead of sending, write each one into this folder as .json (development, tests)
 *   apns_url, apns_sandbox_url           somewhere else than Apple, only for tests
 */
require_once __DIR__ . '/fcm.php';
require_once __DIR__ . '/friends.php';
require_once __DIR__ . '/jwt.php';
require_once __DIR__ . '/limits.php';
require_once __DIR__ . '/notify-email.php';
require_once __DIR__ . '/web-push.php';

/** What someone can turn off, each a column of push_settings. All are on to start with. */
const PUSH_SETTINGS = ['likes', 'comments', 'photos', 'requests', 'invites', 'forum', 'chat', 'prices', 'reminders', 'shows'];
const PUSH_DEVICES = 10; // kept for one person, the latest
const PUSH_CHAT = 1800; // between two about the same chat
const PUSH_BURST = 3600; // several things by one person within this long become one notification

/** Whether the iPhone app can get them. */
function push_ready(): bool
{
    return config('crowdnote', 'push_dir') !== null
        || (config('crowdnote', 'apns_key_id') !== null && config('crowdnote', 'apple_team_id') !== null && is_readable((string) config('crowdnote', 'apns_private_key_file')));
}

/** Does this once the answer has been sent, or straight away in a command. If it goes wrong, only the log hears of it. */
function push_later(Closure $work): void
{
    static $waiting = [];
    $safely = function () use ($work): void {
        try {
            $work();
        } catch (Throwable $e) {
            error_log('[crowdnote api] notification: ' . $e);
        }
    };
    if (PHP_SAPI === 'cli') {
        $safely();
        return;
    }
    if (!$waiting) {
        register_shutdown_function(function () use (&$waiting): void {
            ignore_user_abort(true);
            if (function_exists('fastcgi_finish_request')) {
                fastcgi_finish_request();
            } elseif (function_exists('litespeed_finish_request')) {
                litespeed_finish_request();
            }
            foreach ($waiting as $one) {
                $one();
            }
        });
    }
    $waiting[] = $safely;
}

/** {likes: bool, ...} for phones and browsers. */
function push_settings(int $userId): array
{
    $stmt = db()->prepare('SELECT ' . implode(', ', PUSH_SETTINGS) . ' FROM push_settings WHERE user_id = ?');
    $stmt->execute([$userId]);
    return array_map('boolval', $stmt->fetch() ?: array_fill_keys(PUSH_SETTINGS, 1));
}

// What happened

/** Someone liked a rating, or a comment on a rating or a stub. Liking it again the same day says nothing. */
function push_liked(string $kind, int $id, int $owner, int $by): void
{
    push_later(function () use ($kind, $id, $owner, $by): void {
        $sql = [
            'rating' => 'SELECT id AS post, artist, NULL AS stub_id FROM concerts WHERE id = ?',
            'comment' => 'SELECT c.id AS post, c.artist, NULL AS stub_id FROM rating_comments rc JOIN concerts c ON c.id = rc.concert_id WHERE rc.id = ?',
            'stub_comment' => "SELECT 0 AS post, '' AS artist, stub_id FROM stub_comments WHERE id = ?",
            'festival_post' => "SELECT 0 AS post, IF(title <> '', title, body) AS artist, NULL AS stub_id, page_id, IF(kind = 'topic', id, parent_id) AS topic FROM festival_posts WHERE id = ?",
        ][$kind];
        $stmt = db()->prepare($sql);
        $stmt->execute([$id]);
        $what = $stmt->fetch();
        $place = $what && $what['stub_id'] ? (push_stub((int) $what['stub_id'])[$owner] ?? null) : ($what ? ['open' => ['post' => (int) $what['post']], 'title' => $what['artist']] : null);
        if (isset($what['page_id'])) {
            $place['open'] = push_page((int) $what['page_id'], $what['topic']);
        }
        if (!$place || is_blocked($owner, $by) || take_attempt('push-like', "$kind|$id|$by", 1, 86400) === null) {
            return;
        }
        // people who aren't friends don't get each other's names from a like, unless they're on the same show
        $name = $kind === 'stub_comment' || are_friends($owner, $by) ? push_name($by) : 'Someone';
        push_send([$owner => $place['open']], 'likes', "$name liked your " . (['rating' => 'rating', 'festival_post' => 'post'][$kind] ?? 'comment'), $place['title'], "like-$kind-$id-$by");
    });
}

/** Someone commented on a rating: its owner hears of it, and whoever commented before and can still see it. */
function push_rating_comment(int $concertId, int $owner, int $by, string $body): void
{
    push_later(function () use ($concertId, $owner, $by, $body): void {
        $stmt = db()->prepare('SELECT artist, visibility, held FROM concerts WHERE id = ?');
        $stmt->execute([$concertId]);
        $rating = $stmt->fetch();
        if (!$rating) {
            return;
        }
        if ($owner !== $by) {
            push_send([$owner => ['post' => $concertId]], 'comments', push_name($by) . " commented on your rating of {$rating['artist']}", $body);
        }
        if ($rating['visibility'] === 'private' || $rating['held']) {
            return;
        }
        $stmt = db()->prepare('SELECT DISTINCT user_id FROM rating_comments WHERE concert_id = ? AND user_id NOT IN (?, ?)');
        $stmt->execute([$concertId, $owner, $by]);
        $others = array_filter(array_map('intval', $stmt->fetchAll(PDO::FETCH_COLUMN)), fn ($id) => are_friends($id, $owner) && !is_blocked($id, $by));
        push_send(array_fill_keys($others, ['post' => $concertId]), 'comments',
            push_name($by) . ($owner === $by ? ' replied on their' : ' also commented on ' . push_name($owner) . '’s') . " rating of {$rating['artist']}", $body);
    });
}

/** Someone commented on a stub: everyone else on it hears of it. */
function push_stub_comment(int $stubId, int $by, string $body): void
{
    push_later(function () use ($stubId, $by, $body): void {
        foreach (push_stub($stubId) as $id => $place) {
            if ($id !== $by && !is_blocked($id, $by)) {
                push_send([$id => $place['open']], 'comments', push_name($by) . " commented on {$place['title']}", $body);
            }
        }
    });
}

/** Someone's photo or video is ready on a stub. Twenty at once make one notification that counts up, and only the first makes a sound. */
function push_media(int $stubId, int $by): void
{
    push_later(function () use ($stubId, $by): void {
        $stmt = db()->prepare("SELECT kind, COUNT(*) FROM stub_media WHERE stub_id = ? AND user_id = ? AND status = 'ready' AND held = 0 AND ready_at > ? GROUP BY kind");
        $stmt->execute([$stubId, $by, gmdate('Y-m-d H:i:s', time() - PUSH_BURST)]);
        $new = array_map('intval', $stmt->fetchAll(PDO::FETCH_KEY_PAIR));
        $count = array_sum($new);
        if (!$count) {
            return;
        }
        $what = count($new) > 1 ? "$count photos and videos" : ($count === 1 ? 'a ' . key($new) : "$count " . key($new) . 's');
        foreach (push_stub($stubId) as $id => $place) {
            if ($id !== $by && !is_blocked($id, $by)) {
                push_send([$id => $place['open']], 'photos', push_name($by) . " added $what", $place['title'], "media-$stubId-$by", $count > 1);
            }
        }
    });
}

/** Someone rated a show for the first time: friends who asked to know do. Several within the hour make one notification. */
function push_rated(int $concertId, int $by): void
{
    push_later(function () use ($concertId, $by): void {
        $shown = "user_id = ? AND rating IS NOT NULL AND visibility <> 'private' AND held = 0";
        $stmt = db()->prepare("SELECT artist FROM concerts WHERE id = ? AND $shown");
        $stmt->execute([$concertId, $by]);
        $artist = $stmt->fetchColumn();
        $stmt = db()->prepare('SELECT user_id FROM friend_alerts WHERE friend_id = ?');
        $stmt->execute([$by]);
        $friends = array_filter(array_map('intval', $stmt->fetchAll(PDO::FETCH_COLUMN)), fn ($id) => are_friends($id, $by));
        // clearing a rating and giving it again isn't news
        if ($artist === false || !$friends || take_attempt('push-rated', (string) $concertId, 1, 86400) === null) {
            return;
        }
        $stmt = db()->prepare("SELECT COUNT(*) FROM concerts WHERE $shown AND rated_at > ?");
        $stmt->execute([$by, gmdate('Y-m-d H:i:s', time() - PUSH_BURST)]);
        $count = (int) $stmt->fetchColumn();
        $name = push_name($by);
        if ($count > 1) {
            $stmt = db()->prepare('SELECT username FROM users WHERE id = ?');
            $stmt->execute([$by]);
            push_send(array_fill_keys($friends, ['person' => $stmt->fetchColumn()]), '', "$name rated $count shows", "$artist and more", "rated-$by", true);
        } else {
            push_send(array_fill_keys($friends, ['post' => $concertId]), '', "$name rated $artist", 'See what they thought.', "rated-$by");
        }
    });
}

/** Someone asked to be friends. Asking again the same day (after taking it back) says nothing. */
function push_friend_request(int $to, int $by): void
{
    push_later(function () use ($to, $by): void {
        $pending = pending_request($to, $by);
        if (!$pending || (int) $pending['from_user'] !== $by || is_blocked($to, $by) || take_attempt('push-request', "$by|$to", 1, 86400) === null) {
            return;
        }
        push_send([$to => ['friends' => true]], 'requests', push_name($by) . ' wants to be friends', 'Accept or decline on the You tab.', "request-$by");
    });
}

/** Someone said yes to being friends: whoever asked, or invited them, hears of it. $to: 'friend request' or 'invite'. */
function push_befriended(int $asker, int $by, string $to = 'friend request'): void
{
    push_later(function () use ($asker, $by, $to): void {
        if (!are_friends($asker, $by) || take_attempt('push-friends', "$by|$asker", 1, 86400) === null) {
            return;
        }
        $stmt = db()->prepare('SELECT username FROM users WHERE id = ?');
        $stmt->execute([$by]);
        push_send([$asker => ['person' => $stmt->fetchColumn()]], 'requests', push_name($by) . " accepted your $to", "You're now friends.", "request-$by");
    });
}

/** Someone added a friend to a show or festival. Several within the hour make one notification that counts up, and only the first makes a sound. */
function push_stub_invite(int $stubId, int $to, int $by): void
{
    push_later(function () use ($stubId, $to, $by): void {
        $stmt = db()->prepare("SELECT stub_id FROM stub_invites WHERE from_user = ? AND to_user = ? AND status = 'pending' AND created_at > ?");
        $stmt->execute([$by, $to, gmdate('Y-m-d H:i:s', time() - PUSH_BURST)]);
        $stubs = array_unique(array_map('intval', $stmt->fetchAll(PDO::FETCH_COLUMN)));
        $title = push_stub($stubId)[$by]['title'] ?? null;
        // adding them again after taking it back isn't news
        if ($title === null || !in_array($stubId, $stubs, true) || is_blocked($to, $by) || take_attempt('push-invite', "$stubId|$to", 1, 86400) === null) {
            return;
        }
        $count = count($stubs);
        push_send([$to => ['friends' => true]], 'invites', push_name($by) . ' added you to ' . ($count > 1 ? "$count shows" : $title),
            $count > 1 ? "$title and more" : 'Accept it on the You tab to put it with your shows.', "invite-$by", $count > 1);
    });
}

/** Someone accepted an invite to a show or festival: whoever added them hears of it. */
function push_joined(int $stubId, int $asker, int $by): void
{
    push_later(function () use ($stubId, $asker, $by): void {
        $place = push_stub($stubId)[$asker] ?? null;
        if ($place && !is_blocked($asker, $by) && take_attempt('push-joined', "$stubId|$by", 1, 86400) !== null) {
            push_send([$asker => $place['open']], 'invites', push_name($by) . " accepted your invite to {$place['title']}", 'It’s on both your stubs now.', "joined-$stubId-$by");
        }
    });
}

/** Someone replied to a topic on a festival's or show's page: whoever started it hears of it, and whoever replied before. */
function push_topic_reply(int $topicId, int $by, string $body): void
{
    push_later(function () use ($topicId, $by, $body): void {
        $stmt = db()->prepare('SELECT user_id, page_id, title, held FROM festival_posts WHERE id = ?');
        $stmt->execute([$topicId]);
        $topic = $stmt->fetch();
        if (!$topic) {
            return;
        }
        $owner = (int) $topic['user_id'];
        $open = push_page((int) $topic['page_id'], $topicId);
        if ($owner !== $by && !is_blocked($owner, $by)) {
            push_send([$owner => $open], 'forum', push_name($by) . " replied to “{$topic['title']}”", $body, "topic-$topicId");
        }
        $stmt = db()->prepare('SELECT DISTINCT user_id FROM festival_posts WHERE parent_id = ? AND user_id NOT IN (?, ?) LIMIT 200');
        $stmt->execute([$topicId, $owner, $by]);
        $others = $topic['held'] ? [] : array_filter(array_map('intval', $stmt->fetchAll(PDO::FETCH_COLUMN)), fn ($id) => !is_blocked($id, $by) && !is_blocked($id, $owner));
        push_send(array_fill_keys($others, $open), 'forum', push_name($by) . " also replied to “{$topic['title']}”", $body, "topic-$topicId");
    });
}

/**
 * A chat message on a festival's or show's page: whoever has used the chat and had read everything before it hears of
 * it, so there's one for the first unread message and then quiet until they've looked.
 */
function push_chat(array $page, int $messageId, int $by, string $body): void
{
    push_later(function () use ($page, $messageId, $by, $body): void {
        $table = $page['kind'] === 'show' ? 'concerts' : 'festivals';
        $stmt = db()->prepare("SELECT user_id, MAX(chat_seen_id) FROM $table WHERE page_id = ? AND user_id <> ? GROUP BY user_id HAVING MAX(chat_seen_id) > 0");
        $stmt->execute([$page['id'], $by]);
        $people = [];
        foreach ($stmt->fetchAll(PDO::FETCH_KEY_PAIR) as $id => $seen) {
            $id = (int) $id;
            $unread = db()->prepare("SELECT 1 FROM festival_posts WHERE page_id = ? AND kind = 'chat' AND held = 0 AND id > ? AND id < ? AND user_id <> ? AND user_id NOT IN (" . blocked_sql($id) . ') LIMIT 1');
            $unread->execute([$page['id'], $seen, $messageId, $id]);
            if (!$unread->fetchColumn() && !is_blocked($id, $by) && take_attempt('push-chat', "{$page['id']}|$id", 1, PUSH_CHAT) !== null) {
                $people[$id] = push_page($page['id'], null) + ['chat' => true];
            }
        }
        push_send($people, 'chat', push_name($by) . " in the {$page['name']} chat", $body, "chat-{$page['id']}");
    });
}

// Who, and how

/** What opens a festival's or show's page, or a topic in its forum. */
function push_page(int $pageId, ?int $topic): array
{
    $stmt = db()->prepare('SELECT kind FROM festival_pages WHERE id = ?');
    $stmt->execute([$pageId]);
    return ['festival_page' => $pageId, 'topic' => $topic] + ($stmt->fetchColumn() === 'show' ? ['show' => true] : []);
}

function push_name(int $userId): string
{
    $stmt = db()->prepare("SELECT TRIM(CONCAT(fname, ' ', lname)) FROM users WHERE id = ?");
    $stmt->execute([$userId]);
    return (string) $stmt->fetchColumn();
}

/** Everyone on a stub: [user id => {open: their own concert or festival, title: what they call it}]. */
function push_stub(int $stubId): array
{
    $stmt = db()->prepare("SELECT user_id, 'concert' AS kind, id, artist AS title, date FROM concerts WHERE stub_id = ? UNION ALL SELECT user_id, 'festival', id, festival, NULL FROM festivals WHERE stub_id = ?");
    $stmt->execute([$stubId, $stubId]);
    $out = [];
    foreach ($stmt->fetchAll() as $row) {
        $out[(int) $row['user_id']] = ['open' => [$row['kind'] => (int) $row['id']] + ($row['date'] ? ['date' => $row['date']] : []), 'title' => $row['title']];
    }
    return $out;
}

/**
 * Sends it to every phone and browser of these people ([user id => what it opens]) who haven't turned $setting off
 * ('' if it isn't one), and sees that they're emailed if they don't come and look.
 * A later one with the same $replaces takes the earlier one's place on the phone. A $quiet one makes no sound.
 */
function push_send(array $people, string $setting, string $title, string $body, string $replaces = '', bool $quiet = false): void
{
    if (!$people) {
        return;
    }
    email_waits(array_keys($people), $setting);
    $marks = implode(',', array_fill(0, count($people), '?'));
    $on = in_array($setting, PUSH_SETTINGS, true) ? "COALESCE(s.$setting, 1) = 1" : '1';
    // phones and browsers that were logged in before the password changed aren't logged in any more
    $rows = function (string $table) use ($marks, $on, $people): array {
        $stmt = db()->prepare(
            "SELECT d.* FROM $table d
               JOIN users u ON u.id = d.user_id AND u.login_version = d.login_version
               LEFT JOIN push_settings s ON s.user_id = d.user_id
              WHERE d.user_id IN ($marks) AND $on ORDER BY d.id"
        );
        $stmt->execute(array_keys($people));
        return $stmt->fetchAll();
    };
    $cut = fn (string $text, int $max) => mb_strlen($text) > $max ? mb_substr($text, 0, $max - 1) . '…' : $text; // 4 KB at most, all together
    $dir = config('crowdnote', 'push_dir');
    if ($dir !== null && !is_dir($dir)) {
        mkdir($dir, 0700, true);
    }
    $byPerson = [];
    foreach ($rows('web_push') as $browser) {
        $byPerson[(int) $browser['user_id']][] = $browser;
    }
    foreach ($byPerson as $id => $browsers) {
        $payload = ['title' => $cut($title, 150), 'body' => $cut($body, 300), 'url' => notification_path($people[$id]), 'tag' => $replaces, 'quiet' => $quiet];
        if ($dir !== null) {
            foreach ($browsers as $browser) {
                file_put_contents("$dir/" . gmdate('Ymd-His') . '-' . bin2hex(random_bytes(3)) . '.json', json_encode(['browser' => $browser['endpoint']] + $payload, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
            }
        } else {
            web_push_deliver($browsers, json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE), $replaces, $quiet);
        }
    }
    if ($setting === 'reminders') {
        return; // the apps plan their own reminders, on the phone
    }
    $phones = $rows('push_devices');
    push_android(array_values(array_filter($phones, fn ($d) => $d['platform'] === 'android')), $people, $cut($title, 150), $cut($body, 300), $replaces, $quiet);
    if (!push_ready()) {
        return;
    }
    $phones = array_values(array_filter($phones, fn ($d) => $d['platform'] === 'ios'));
    $aps = ['alert' => ['title' => $cut($title, 150), 'body' => $cut($body, 300)], 'interruption-level' => $quiet ? 'passive' : 'active'] + ($quiet ? [] : ['sound' => 'default']);
    $sends = array_map(fn ($d) => $d + ['payload' => json_encode(
        ['aps' => $aps, 'open' => $people[(int) $d['user_id']]],
        JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE
    )], $phones);
    if ($dir !== null) {
        foreach ($sends as $send) {
            file_put_contents("$dir/" . gmdate('Ymd-His') . '-' . bin2hex(random_bytes(3)) . '.json', json_encode(['to' => $send['token'], 'replaces' => $replaces]
                + json_decode($send['payload'], true), JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
        }
        return;
    }
    // An app run from Xcode is known to Apple's test server, one from TestFlight or the App Store to the real one, and
    // the phone doesn't say which. So a new phone is tried with the real one first, then the other, and it's remembered.
    $again = [];
    foreach (push_deliver($sends, $replaces, $quiet) as $i => [$code, $reason]) {
        if ($code === 400 && $reason === 'BadDeviceToken' && $sends[$i]['environment'] === null) {
            $again[] = ['environment' => 'sandbox'] + $sends[$i];
        } else {
            push_result($sends[$i], $sends[$i]['environment'] ?? 'production', $code, $reason);
        }
    }
    foreach (push_deliver($again, $replaces, $quiet) as $i => [$code, $reason]) {
        push_result($again[$i], 'sandbox', $code, $reason);
    }
}

/** The same on phones with the Android app. */
function push_android(array $phones, array $people, string $title, string $body, string $replaces, bool $quiet): void
{
    // everything in it has to be text
    $sends = array_map(fn ($d) => $d + ['data' => [
        'title' => $title, 'body' => $body, 'open' => json_encode($people[(int) $d['user_id']]), 'replaces' => $replaces, 'quiet' => $quiet ? '1' : '',
    ]], $phones);
    $dir = config('crowdnote', 'push_dir');
    if ($dir === null) {
        fcm_deliver($sends, $quiet);
        return;
    }
    foreach ($sends as $send) {
        file_put_contents("$dir/" . gmdate('Ymd-His') . '-' . bin2hex(random_bytes(3)) . '.json', json_encode(['android' => $send['token']] + $send['data'], JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
    }
}

/** Remembers which server knows a phone, or forgets a phone that no longer has the app. */
function push_result(array $device, string $environment, int $code, string $reason): void
{
    if ($code === 200) {
        db()->prepare('UPDATE push_devices SET environment = ? WHERE id = ? AND environment IS NULL')->execute([$environment, $device['id']]);
    } elseif ($code === 410 || in_array($reason, ['BadDeviceToken', 'DeviceTokenNotForTopic', 'Unregistered'], true)) {
        // by its token too: it may have been given to someone else in the meantime
        db()->prepare('DELETE FROM push_devices WHERE id = ? AND user_id = ?')->execute([$device['id'], $device['user_id']]);
    } else {
        error_log("[crowdnote api] Apple didn't take a notification: $code $reason");
    }
}

/** Hands these to Apple, all at once. Returns [status code, reason] for each. */
function push_deliver(array $sends, string $replaces, bool $quiet): array
{
    $jwt = $sends ? push_token() : null;
    if ($jwt === null) {
        return [];
    }
    $hosts = ['production' => config('crowdnote', 'apns_url', 'https://api.push.apple.com'), 'sandbox' => config('crowdnote', 'apns_sandbox_url', 'https://api.sandbox.push.apple.com')];
    $calls = [];
    foreach ($sends as $i => $send) {
        $calls[$i] = curl_init($hosts[$send['environment'] ?? 'production'] . "/3/device/{$send['token']}");
        curl_setopt_array($calls[$i], [
            CURLOPT_POSTFIELDS => $send['payload'],
            CURLOPT_HTTP_VERSION => CURL_HTTP_VERSION_2TLS, // Apple only speaks HTTP/2
            CURLOPT_PIPEWAIT => true,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_CONNECTTIMEOUT => 5,
            CURLOPT_TIMEOUT => 10,
            CURLOPT_HTTPHEADER => [
                "authorization: bearer $jwt", 'apns-topic: ' . config('crowdnote', 'apple_app_id', 'com.colinmatti.crowdnote'), 'apns-push-type: alert',
                'apns-priority: ' . ($quiet ? 5 : 10), 'apns-expiration: ' . (time() + 2 * 86400), 'content-type: application/json',
                ...($replaces !== '' ? ["apns-collapse-id: $replaces"] : []),
            ],
        ]);
    }
    return array_map(function (array $answer): array {
        [$code, $body, $error] = $answer;
        return [$code, (string) (json_decode($body, true)['reason'] ?? $error)];
    }, push_run($calls));
}

/** Makes these requests all at once. Returns [status code, answer, what went wrong] for each. */
function push_run(array $calls): array
{
    $multi = curl_multi_init();
    curl_multi_setopt($multi, CURLMOPT_PIPELINING, CURLPIPE_MULTIPLEX);
    foreach ($calls as $call) {
        curl_multi_add_handle($multi, $call);
    }
    do {
        $status = curl_multi_exec($multi, $running);
        if ($running) {
            curl_multi_select($multi, 1);
        }
    } while ($running && $status === CURLM_OK);
    $out = [];
    foreach ($calls as $i => $call) {
        $out[$i] = [(int) curl_getinfo($call, CURLINFO_RESPONSE_CODE), (string) curl_multi_getcontent($call), curl_error($call)];
        curl_multi_remove_handle($multi, $call);
    }
    curl_multi_close($multi);
    return $out;
}

/** Our pass for Apple. It lasts an hour, and Apple refuses new ones made more often than every 20 minutes, so it's kept (outside the web root). */
function push_token(): ?string
{
    $keyId = (string) config('crowdnote', 'apns_key_id');
    $dir = config('crowdnote', 'session_dir');
    $file = $dir ? rtrim($dir, '/') . "/apns-$keyId.jwt" : null;
    if ($file && is_file($file) && time() - filemtime($file) < 40 * 60 && ($kept = (string) file_get_contents($file)) !== '') {
        return $kept;
    }
    $jwt = apple_jwt((string) config('crowdnote', 'apns_private_key_file'), $keyId, ['iss' => config('crowdnote', 'apple_team_id'), 'iat' => time()]);
    if ($file && $jwt) {
        $new = "$file." . bin2hex(random_bytes(4)); // swapped in whole, in case someone's reading it
        if (@file_put_contents($new, $jwt) !== false) {
            chmod($new, 0600);
            rename($new, $file);
        }
    }
    return $jwt;
}
