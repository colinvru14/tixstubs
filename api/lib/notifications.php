<?php
/**
 * What's in the bell: what other people did that's about you, in the last BELL_DAYS days, the latest first, and what
 * the site has to tell you, such as a price that dropped (user_alerts, made in notify.php). What people did isn't
 * stored for it. It's read from the likes, comments, photos, friendships and invites themselves, so what's been deleted,
 * hidden or blocked is gone from here too. What's new is what happened since users.bell_seen_at.
 *
 * As elsewhere, someone who isn't your friend is only named if you're on the same show.
 */
require_once __DIR__ . '/feed.php';

const BELL_DAYS = 30;
const BELL_ITEMS = 40;
const BELL_ROWS = 300; // read of each kind
const BELL_NAMES = 2;  // people named on one
const BELL_TEXT = 140; // of a comment

/**
 * Each: {key: the same one next time, kind, at: ISO time, new, people: up to BELL_NAMES of them, others: how many more,
 *   title: the artist or festival, text: what the comment says, count: how many photos and videos, open}
 * kind: like_rating, like_comment, comment (on your rating), reply (on a friend's rating you commented on; owner is whose),
 *   stub_comment, media (media: photo, video or both), friends (you are now), request, invite (to a show), joined (your invite was accepted),
 *   festival_reply (to your topic on a festival's page; text is the reply, title the topic), like_post (of yours on one; text is what it says),
 *   forum_also (to a topic you replied to), and with nobody in people, others 0 and the whole sentence in title: price_drop (credit: {name, url} of who
 *   the price is from, to be shown with it), new_shows (your artists, near you), show_day (today), rate_show (yesterday's)
 * open: {post: id}, {concert: id, date}, {festival: id}, {person: username}, {festival_page: id, topic: id or null} (with show: true if it's a single
 *   show's page, and chat: true for its chat), {discover: true} or {friends: true}, the page with requests and invites
 */
function notifications(int $userId): array
{
    $since = gmdate('Y-m-d H:i:s', time() - BELL_DAYS * 86400);
    $blocked = blocked_sql($userId);
    $friends = friend_ids($userId);
    $friendSql = implode(',', $friends ?: [0]);
    $who = 'u.id AS person_id, u.username, u.fname, u.lname, u.photo';
    $rows = function (string $sql, array $params): array {
        $stmt = db()->prepare("$sql LIMIT " . BELL_ROWS);
        $stmt->execute($params);
        return $stmt->fetchAll();
    };

    $items = [];
    /** Adds a row to the item it belongs to. Rows come the latest first. */
    $add = function (string $key, string $kind, array $row, array $more, bool $named = true) use (&$items): void {
        $items[$key] ??= ['key' => $key, 'kind' => $kind, 'at' => $row['at'], 'people' => [], 'ids' => [], 'title' => '', 'text' => '', 'count' => 0] + $more;
        $item = &$items[$key];
        $item = $more + $item;
        $item['count']++;
        if (!isset($item['ids'][$row['person_id']])) {
            $item['ids'][$row['person_id']] = true;
            if ($named && count($item['people']) < BELL_NAMES) {
                $item['people'][] = person($row);
            }
        }
    };
    $cut = fn (string $s) => mb_strlen($s) > BELL_TEXT ? rtrim(mb_substr($s, 0, BELL_TEXT - 1)) . '…' : $s;

    // likes of your ratings, and of your comments on ratings you can still open
    $liked = "FROM likes l JOIN users u ON u.id = l.user_id AND u.id NOT IN ($blocked) AND u.id <> $userId";
    foreach ($rows("SELECT l.created_at AS at, c.id, c.artist, $who $liked JOIN concerts c ON c.id = l.target_id
        WHERE l.kind = 'rating' AND c.user_id = ? AND c.rating IS NOT NULL AND l.created_at > ? ORDER BY l.created_at DESC, u.id", [$userId, $since]) as $r) {
        $add("like-rating-{$r['id']}", 'like_rating', $r, ['title' => $r['artist'], 'open' => ['post' => (int) $r['id']]], in_array((int) $r['person_id'], $friends, true));
    }
    $open = "c.rating IS NOT NULL AND (c.user_id = $userId OR (c.user_id IN ($friendSql) AND c.visibility <> 'private' AND c.held = 0))";
    foreach ($rows("SELECT l.created_at AS at, rc.id, rc.body, c.id AS post, c.artist, $who $liked JOIN rating_comments rc ON rc.id = l.target_id JOIN concerts c ON c.id = rc.concert_id
        WHERE l.kind = 'comment' AND rc.user_id = ? AND $open AND l.created_at > ? ORDER BY l.created_at DESC, u.id", [$userId, $since]) as $r) {
        $add("like-comment-{$r['id']}", 'like_comment', $r, ['title' => $r['artist'], 'text' => $cut($r['body']), 'open' => ['post' => (int) $r['post']]], in_array((int) $r['person_id'], $friends, true));
    }

    // comments on your ratings, and after yours on a friend's
    foreach ($rows("SELECT rc.created_at AS at, rc.id, rc.body, c.id AS post, c.artist, c.user_id AS owner, o.fname AS owner_name, $who
          FROM rating_comments rc JOIN users u ON u.id = rc.user_id JOIN concerts c ON c.id = rc.concert_id JOIN users o ON o.id = c.user_id
         WHERE rc.user_id <> $userId AND " . comments_for($userId) . " AND $open AND rc.created_at > ?
           AND (c.user_id = ? OR EXISTS (SELECT 1 FROM rating_comments mine WHERE mine.concert_id = c.id AND mine.user_id = ? AND mine.id < rc.id))
         ORDER BY rc.created_at DESC, rc.id DESC", [$since, $userId, $userId]) as $r) {
        $yours = (int) $r['owner'] === $userId;
        $add("comment-{$r['id']}", $yours ? 'comment' : 'reply', $r, ['title' => $r['artist'], 'text' => $cut($r['body']), 'open' => ['post' => (int) $r['post']]]
            + ($yours ? [] : ['owner' => $r['owner'] === $r['person_id'] ? '' : $r['owner_name']]));
    }

    // on the stubs you share
    $stmt = db()->prepare("SELECT stub_id, id, artist AS title, date, 'concert' AS kind FROM concerts WHERE user_id = ? AND stub_id IS NOT NULL
        UNION ALL SELECT stub_id, id, festival, NULL, 'festival' FROM festivals WHERE user_id = ? AND stub_id IS NOT NULL");
    $stmt->execute([$userId, $userId]);
    $stubs = [];
    foreach ($stmt->fetchAll() as $s) {
        $stubs[(int) $s['stub_id']] = ['title' => $s['title'], 'open' => [$s['kind'] => (int) $s['id']] + ($s['date'] ? ['date' => $s['date']] : [])];
    }
    if ($stubs) {
        $ids = implode(',', array_keys($stubs));
        foreach ($rows("SELECT l.created_at AS at, sc.id, sc.stub_id, sc.body, $who $liked JOIN stub_comments sc ON sc.id = l.target_id
            WHERE l.kind = 'stub_comment' AND sc.user_id = ? AND sc.stub_id IN ($ids) AND l.created_at > ? ORDER BY l.created_at DESC, u.id", [$userId, $since]) as $r) {
            $add("like-stub-{$r['id']}", 'like_comment', $r, ['text' => $cut($r['body'])] + $stubs[(int) $r['stub_id']]);
        }
        foreach ($rows("SELECT sc.created_at AS at, sc.id, sc.stub_id, sc.body, $who FROM stub_comments sc JOIN users u ON u.id = sc.user_id
            WHERE sc.stub_id IN ($ids) AND u.id <> ? AND sc.held = 0 AND u.id NOT IN ($blocked) AND sc.created_at > ? ORDER BY sc.created_at DESC, sc.id DESC", [$userId, $since]) as $r) {
            $add("stub-comment-{$r['id']}", 'stub_comment', $r, ['text' => $cut($r['body'])] + $stubs[(int) $r['stub_id']]);
        }
        $kinds = [];
        foreach ($rows("SELECT m.ready_at AS at, m.stub_id, m.kind, $who FROM stub_media m JOIN users u ON u.id = m.user_id
            WHERE m.stub_id IN ($ids) AND u.id <> ? AND m.status = 'ready' AND m.held = 0 AND u.id NOT IN ($blocked) AND m.ready_at > ? ORDER BY m.ready_at DESC, m.id DESC", [$userId, $since]) as $r) {
            $key = "media-{$r['stub_id']}-{$r['person_id']}-" . substr($r['at'], 0, 10); // a day's together
            $kinds[$key][$r['kind']] = true;
            $add($key, 'media', $r, ['media' => count($kinds[$key]) > 1 ? 'both' : $r['kind']] + $stubs[(int) $r['stub_id']]);
        }
        foreach ($rows("SELECT i.responded_at AS at, i.id, i.stub_id, $who FROM stub_invites i JOIN users u ON u.id = i.to_user
            WHERE i.from_user = ? AND i.status = 'accepted' AND i.stub_id IN ($ids) AND u.id NOT IN ($blocked) AND i.responded_at > ? ORDER BY i.responded_at DESC, i.id DESC", [$userId, $since]) as $r) {
            $add("joined-{$r['id']}", 'joined', $r, $stubs[(int) $r['stub_id']]);
        }
    }

    // on festival pages: replies to your topics, and likes of what you wrote. Posts there show everyone's name, but only friends' usernames.
    $unlinked = fn (array $r) => in_array((int) $r['person_id'], $friends, true) ? $r : ['username' => ''] + $r;
    foreach ($rows("SELECT r.created_at AS at, r.id, r.body, t.id AS topic, t.title, t.page_id, t.user_id AS owner, p.kind AS page_kind, $who
          FROM festival_posts t JOIN festival_posts r ON r.parent_id = t.id JOIN users u ON u.id = r.user_id JOIN festival_pages p ON p.id = t.page_id
         WHERE (t.user_id = ? OR (t.held = 0 AND t.user_id NOT IN ($blocked) AND EXISTS (SELECT 1 FROM festival_posts mine WHERE mine.parent_id = t.id AND mine.user_id = $userId AND mine.id < r.id)))
           AND t.kind = 'topic' AND u.id <> $userId AND r.held = 0 AND u.id NOT IN ($blocked) AND r.created_at > ? ORDER BY r.created_at DESC, r.id DESC", [$userId, $since]) as $r) {
        $add("festival-reply-{$r['id']}", (int) $r['owner'] === $userId ? 'festival_reply' : 'forum_also', $unlinked($r), ['title' => $r['title'], 'text' => $cut($r['body']), 'open' => ['festival_page' => (int) $r['page_id'], 'topic' => (int) $r['topic']] + ($r['page_kind'] === 'show' ? ['show' => true] : [])]);
    }
    foreach ($rows("SELECT l.created_at AS at, fp.id, fp.kind AS post_kind, fp.title AS post_title, fp.body, fp.parent_id, fp.page_id, p.kind AS page_kind, $who $liked JOIN festival_posts fp ON fp.id = l.target_id JOIN festival_pages p ON p.id = fp.page_id
        WHERE l.kind = 'festival_post' AND fp.user_id = ? AND l.created_at > ? ORDER BY l.created_at DESC, u.id", [$userId, $since]) as $r) {
        $topic = $r['post_kind'] === 'topic' ? (int) $r['id'] : ($r['parent_id'] ? (int) $r['parent_id'] : null);
        $add("like-post-{$r['id']}", 'like_post', $r, ['text' => $cut($r['post_title'] ?: $r['body']), 'open' => ['festival_page' => (int) $r['page_id'], 'topic' => $topic] + ($r['page_kind'] === 'show' ? ['show' => true] : [])], in_array((int) $r['person_id'], $friends, true));
    }

    // friends, and what's waiting for your answer
    foreach ($rows("SELECT f.responded_at AS at, f.id, $who FROM friendships f JOIN users u ON u.id = f.to_user
        WHERE f.from_user = ? AND f.status = 'accepted' AND f.responded_at > ? ORDER BY f.responded_at DESC", [$userId, $since]) as $r) {
        $add("friends-{$r['id']}", 'friends', $r, ['open' => ['person' => $r['username']]]);
    }
    foreach ($rows("SELECT f.created_at AS at, f.id, $who FROM friendships f JOIN users u ON u.id = f.from_user
        WHERE f.to_user = ? AND f.status = 'pending' AND f.created_at > ? ORDER BY f.created_at DESC", [$userId, $since]) as $r) {
        $add("request-{$r['id']}", 'request', $r, ['open' => ['friends' => true]]);
    }
    foreach ($rows("SELECT i.created_at AS at, i.id, $who,
            COALESCE((SELECT artist FROM concerts c WHERE c.stub_id = i.stub_id ORDER BY (c.id = i.concert_id) DESC, c.id LIMIT 1),
                     (SELECT festival FROM festivals f WHERE f.stub_id = i.stub_id ORDER BY (f.user_id = i.from_user) DESC, f.id LIMIT 1)) AS title
          FROM stub_invites i JOIN users u ON u.id = i.from_user
         WHERE i.to_user = ? AND i.status = 'pending' AND i.created_at > ? ORDER BY i.created_at DESC", [$userId, $since]) as $r) {
        if ($r['title'] !== null) { // everyone left it
            $add("invite-{$r['id']}", 'invite', $r, ['title' => $r['title'], 'open' => ['friends' => true]]);
        }
    }

    // what nobody did
    foreach ($rows("SELECT a.* FROM user_alerts a LEFT JOIN concerts c ON c.id = a.concert_id LEFT JOIN festivals f ON f.id = a.festival_id LEFT JOIN festival_pages p ON p.id = a.page_id
         WHERE a.user_id = ? AND a.created_at > ? AND (a.concert_id IS NULL OR c.user_id = a.user_id) AND (a.festival_id IS NULL OR f.user_id = a.user_id)
           AND (a.page_id IS NULL OR p.id IS NOT NULL) AND NOT (a.kind = 'rate_show' AND a.concert_id IS NOT NULL AND c.rating IS NOT NULL)
         ORDER BY a.created_at DESC, a.id DESC", [$userId, $since]) as $r) {
        $items["alert-{$r['id']}"] = ['key' => "alert-{$r['id']}", 'kind' => $r['kind'], 'at' => $r['created_at'], 'people' => [], 'ids' => [], 'title' => $r['title'], 'text' => $r['text'], 'count' => 1,
            'open' => json_decode($r['open'], true)] + ($r['credit'] !== '' ? ['credit' => json_decode($r['credit'], true)] : []);
    }

    $stmt = db()->prepare('SELECT bell_seen_at FROM users WHERE id = ?');
    $stmt->execute([$userId]);
    $seen = (string) $stmt->fetchColumn();
    usort($items, fn ($a, $b) => [$b['at'], $b['key']] <=> [$a['at'], $a['key']]);
    return array_map(function (array $item) use ($seen): array {
        $others = count($item['ids']) - count($item['people']);
        unset($item['ids']);
        return ['new' => $item['at'] > $seen, 'others' => $others, 'at' => utc_iso($item['at'])] + $item;
    }, array_slice($items, 0, BELL_ITEMS));
}
