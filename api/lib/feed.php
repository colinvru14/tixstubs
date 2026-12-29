<?php
/**
 * The feed: rated concerts, newest rating first, and the comments friends leave on a rating. Unrated
 * shows never appear. Everyone on CrowdNote can see a public rating (stars, note, favourite song and who wrote
 * it); its comments are between its owner and their friends. People who aren't friends don't get each
 * other's username: that's what finds and adds someone.
 */
require_once __DIR__ . '/stubs.php';
require_once __DIR__ . '/friends.php';
require_once __DIR__ . '/bands.php';

const FEED_PAGE = 20;

/** Orders the feed: when it was rated, or for ratings older than rated_at, midday on the show's date. */
const FEED_SORT_SQL = "COALESCE(c.rated_at, TIMESTAMP(c.date, '12:00:00'))";

/** The ids of a user's friends. */
function friend_ids(int $userId): array
{
    $stmt = db()->prepare(FRIEND_IDS_SQL);
    $stmt->execute([$userId, $userId]);
    return array_map('intval', $stmt->fetchAll(PDO::FETCH_COLUMN));
}

/** SQL for which concerts (c) someone may see: public ones, their own, and their friends' unless they're private. Not blocked people's, or what's held after reports. */
function visible_to(int $userId, array $friends): string
{
    $ids = implode(',', array_map('intval', $friends ?: [0]));
    return "(c.visibility = 'public' OR c.user_id = $userId OR (c.visibility = 'friends' AND c.user_id IN ($ids)))
        AND (c.user_id = $userId OR (c.held = 0 AND c.user_id NOT IN (" . blocked_sql($userId) . ')))';
}

/** A rated concert whose comments you may read and add to (yours or a friend's, if you can see it), or null. */
function open_rating(int $concertId, int $userId): ?array
{
    $stmt = db()->prepare('SELECT id, user_id, rating, visibility, held FROM concerts WHERE id = ? AND rating IS NOT NULL');
    $stmt->execute([$concertId]);
    $row = $stmt->fetch();
    if (!$row) {
        return null;
    }
    $row['user_id'] = (int) $row['user_id'];
    return $row['user_id'] === $userId || ($row['visibility'] !== 'private' && !$row['held'] && are_friends($row['user_id'], $userId)) ? $row : null;
}

/** Who posted this, if you can see it; 0 if not. $kind is a rating, comment, stub_comment, media or festival_post (see REPORT_TABLES). */
function post_owner(string $kind, int $id, int $userId): int
{
    if ($kind === 'rating') {
        $stmt = db()->prepare('SELECT c.user_id FROM concerts c WHERE c.id = ? AND c.rating IS NOT NULL AND ' . visible_to($userId, friend_ids($userId)));
        $stmt->execute([$id]);
        return (int) $stmt->fetchColumn();
    }
    $shown = "id = ? AND (user_id = $userId OR (held = 0 AND user_id NOT IN (" . blocked_sql($userId) . ')))';
    if ($kind === 'comment') {
        $stmt = db()->prepare("SELECT concert_id, user_id FROM rating_comments WHERE $shown");
        $stmt->execute([$id]);
        $row = $stmt->fetch();
        return $row && open_rating((int) $row['concert_id'], $userId) ? (int) $row['user_id'] : 0;
    }
    if ($kind === 'festival_post') {
        require_once __DIR__ . '/festival-pages.php';
        return (int) (festival_post($id, $userId)['user_id'] ?? 0);
    }
    $stmt = db()->prepare('SELECT stub_id, user_id FROM ' . REPORT_TABLES[$kind] . " WHERE $shown" . ($kind === 'media' ? " AND status = 'ready'" : ''));
    $stmt->execute([$id]);
    $row = $stmt->fetch();
    return $row && is_on_stub((int) $row['stub_id'], $userId) ? (int) $row['user_id'] : 0;
}

/** SQL for which comments (rc) someone gets: not blocked people's, or held ones that aren't theirs. */
function comments_for(int $userId): string
{
    return "(rc.user_id = $userId OR (rc.held = 0 AND rc.user_id NOT IN (" . blocked_sql($userId) . ')))';
}

/**
 * The comments on some ratings, oldest first, keyed by concert id. $ownerOf maps concert id to the
 * rating's owner, who may delete any comment on it.
 */
function rating_comments(array $ownerOf, int $userId): array
{
    if (!$ownerOf) {
        return [];
    }
    $ids = array_keys($ownerOf);
    $marks = implode(',', array_fill(0, count($ids), '?'));
    $stmt = db()->prepare(
        "SELECT rc.id, rc.concert_id, rc.user_id, rc.body, rc.created_at, u.username, u.fname, u.lname, u.photo
           FROM rating_comments rc JOIN users u ON u.id = rc.user_id
          WHERE rc.concert_id IN ($marks) AND " . comments_for($userId) . ' ORDER BY rc.created_at, rc.id'
    );
    $stmt->execute($ids);
    $out = array_fill_keys($ids, []);
    $rows = $stmt->fetchAll();
    $likes = likes_of('comment', array_map(fn ($r) => (int) $r['id'], $rows), $userId);
    foreach ($rows as $row) {
        $mine = (int) $row['user_id'] === $userId;
        $out[(int) $row['concert_id']][] = [
            'id' => (int) $row['id'],
            'body' => $row['body'],
            'created_at' => utc_iso($row['created_at']),
            'mine' => $mine,
            'can_delete' => $mine || $ownerOf[(int) $row['concert_id']] === $userId,
        ] + $likes[(int) $row['id']] + person($row);
    }
    return $out;
}

/** The columns a feed post is built from (concerts c joined with users u). */
const FEED_COLUMNS = 'c.id, c.artist, c.shared_with, c.date, c.location, c.cover_img, c.rating, c.rating_note, c.favourite_song, c.visibility, c.held, c.stub_id,
    c.rated_at, c.user_id, u.username, u.fname, u.lname, u.photo, ' . FEED_SORT_SQL . ' AS sort_at';

/** How many comments each rating has, keyed by concert id. */
function comment_counts(array $concertIds, int $userId): array
{
    if (!$concertIds) {
        return [];
    }
    $marks = implode(',', array_fill(0, count($concertIds), '?'));
    $stmt = db()->prepare("SELECT concert_id, COUNT(*) FROM rating_comments rc WHERE concert_id IN ($marks) AND " . comments_for($userId) . ' GROUP BY concert_id');
    $stmt->execute($concertIds);
    return array_map('intval', $stmt->fetchAll(PDO::FETCH_KEY_PAIR));
}

/**
 * Feed rows (FEED_COLUMNS) as posts:
 *   {id, artist, shared_with, date, location, cover_img, rating, rating_note, favourite_song, visibility,
 *    rated_at: ISO time or null (rated before that was kept), by: {username, fname, lname, me},
 *    you_were_there: you're on its stub too, went_with: your friends on its stub (not the poster or you),
 *    held: hidden from others after reports (only you get these),
 *    likes: how many, liked: you're one of them, liked_by: a couple of your friends who are,
 *    can_comment: it's yours or a friend's, comment_count (0 unless can_comment)}
 * "by" has an empty username when they aren't you or a friend.
 */
function feed_posts(array $rows, int $userId, array $friends): array
{
    $stubIds = array_values(array_unique(array_filter(array_map(fn ($r) => $r['stub_id'], $rows))));
    $onStub = [];
    if ($stubIds) {
        $marks = implode(',', array_fill(0, count($stubIds), '?'));
        $stmt = db()->prepare(
            "SELECT c.stub_id, c.user_id, (c.visibility = 'private' OR (c.rating IS NULL AND u.hide_unrated = 1)) AS hidden, u.username, u.fname, u.lname, u.photo
               FROM concerts c JOIN users u ON u.id = c.user_id WHERE c.stub_id IN ($marks) ORDER BY c.id"
        );
        $stmt->execute($stubIds);
        foreach ($stmt->fetchAll() as $m) {
            $onStub[(int) $m['stub_id']][] = $m;
        }
    }
    $counts = comment_counts(array_map(fn ($r) => (int) $r['id'], $rows), $userId);
    $likes = likes_of('rating', array_map(fn ($r) => (int) $r['id'], $rows), $userId);

    return array_map(function (array $r) use ($userId, $friends, $onStub, $counts, $likes): array {
        $poster = (int) $r['user_id'];
        $members = $r['stub_id'] ? ($onStub[(int) $r['stub_id']] ?? []) : [];
        $wentWith = [];
        $youWereThere = false;
        $youAreOn = in_array($userId, array_map(fn ($m) => (int) $m['user_id'], $members), true);
        foreach ($members as $m) {
            $id = (int) $m['user_id'];
            if ($id === $userId && $poster !== $userId) {
                $youWereThere = true;
            } elseif ($id !== $poster && $id !== $userId && in_array($id, $friends, true) && ($youAreOn || !$m['hidden'])) {
                $wentWith[] = person($m);
            }
        }
        $open = $poster === $userId || in_array($poster, $friends, true);
        $canComment = $open && $r['rating'] !== null;
        return [
            'id' => (int) $r['id'],
            'artist' => $r['artist'],
            'shared_with' => $r['shared_with'],
            'date' => $r['date'],
            'location' => $r['location'],
            'cover_img' => $r['cover_img'],
            'rating' => $r['rating'] === null ? null : (float) $r['rating'],
            'rating_note' => $r['rating_note'],
            'favourite_song' => $r['favourite_song'],
            'rated_at' => $r['rated_at'] ? utc_iso($r['rated_at']) : null,
            'by' => ($open ? [] : ['username' => '']) + person($r) + ['me' => $poster === $userId],
            'visibility' => $r['visibility'],
            'held' => (bool) $r['held'],
            'you_were_there' => $youWereThere,
            'went_with' => $wentWith,
            'likes' => $likes[(int) $r['id']]['likes'],
            'liked' => $likes[(int) $r['id']]['liked'],
            'liked_by' => $likes[(int) $r['id']]['liked_by'],
            'can_comment' => $canComment,
            'comment_count' => $canComment ? ($counts[(int) $r['id']] ?? 0) : 0,
        ];
    }, $rows);
}

/** Which of someone's concerts (c) their profile shows: rated ones, and past ones they haven't rated unless they hide those. Never private ones, even to themselves: it's what friends see. $c: what the query calls them. */
function profile_shows(int $userId, string $c = 'c'): string
{
    $stmt = db()->prepare('SELECT hide_unrated FROM users WHERE id = ?');
    $stmt->execute([$userId]);
    return "$c.visibility <> 'private' AND $c.held = 0 AND " . ($stmt->fetchColumn() ? "$c.rating IS NOT NULL" : "($c.rating IS NOT NULL OR $c.date < CURDATE())");
}

/** SQL for only the latest of someone's shows from each festival, to stand for the rest of them on their profile (see profile_stacks). */
function one_per_festival(int $userId): string
{
    return 'NOT EXISTS (SELECT 1 FROM concerts later WHERE later.user_id = c.user_id AND later.festival_id = c.festival_id AND ' . profile_shows($userId, 'later') . '
        AND (later.date > c.date OR (later.date = c.date AND later.id > c.id)))';
}

/**
 * Gives posts from someone's profile that stand for several shows at a festival their "stack": {festival_id, name,
 * count, names: the two best rated artists, start and end: the first and last day they saw someone, location, cover_img}.
 * Null for any other post. Only counts shows their profile has.
 */
function profile_stacks(array $posts, int $userId): array
{
    $marks = implode(',', array_fill(0, count($posts), '?')) ?: '0';
    $stmt = db()->prepare(
        "SELECT p.id AS post_id, f.id, f.festival, f.location, f.cover_img, c.artist, c.date, c.cover_img AS photo
           FROM concerts p JOIN festivals f ON f.id = p.festival_id JOIN concerts c ON c.festival_id = f.id AND c.user_id = p.user_id
          WHERE p.id IN ($marks) AND p.user_id = ? AND " . profile_shows($userId) . ' ORDER BY c.rating IS NULL, c.rating DESC, c.date, c.id'
    );
    $stmt->execute([...array_column($posts, 'id'), $userId]);
    $shows = [];
    foreach ($stmt->fetchAll() as $row) {
        $shows[(int) $row['post_id']][] = $row;
    }
    return array_map(function (array $post) use ($shows): array {
        $at = $shows[$post['id']] ?? [];
        $dates = array_column($at, 'date');
        return $post + ['stack' => count($at) < 2 ? null : [
            'festival_id' => (int) $at[0]['id'],
            'name' => $at[0]['festival'],
            'count' => count($at),
            'names' => array_column(array_slice($at, 0, 2), 'artist'),
            'start' => min($dates),
            'end' => max($dates),
            'location' => $at[0]['location'],
            'cover_img' => $at[0]['cover_img'] ?: (array_values(array_filter(array_column($at, 'photo')))[0] ?? ''),
        ]];
    }, $posts);
}

/**
 * A page of rated concerts (FEED_PAGE of them) that match $where, newest rating first: {posts, next}.
 * $before is the "next" of the page before, or ''. $sort is the SQL time to go by instead of when it was rated.
 * $shown is which concerts may be in it: rated ones, unless it's a friend's profile (see profile_shows).
 */
function feed_page(string $where, array $params, mixed $before, int $userId, array $friends, string $sort = FEED_SORT_SQL, string $shown = 'c.rating IS NOT NULL'): array
{
    $after = '';
    if ($before !== '') {
        if (!is_string($before) || !preg_match('/^(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2})\|(\d+)$/', $before, $m)) {
            respond(['status' => 0, 'message' => 'Bad cursor'], 422);
        }
        $after = " AND ($sort < ? OR ($sort = ? AND c.id < ?))";
        array_push($params, $m[1], $m[1], (int) $m[2]);
    }
    $stmt = db()->prepare(
        'SELECT ' . FEED_COLUMNS . ", $sort AS page_at FROM concerts c JOIN users u ON u.id = c.user_id
          WHERE $shown AND " . visible_to($userId, $friends) . " AND ($where)$after
          ORDER BY page_at DESC, c.id DESC
          LIMIT " . (FEED_PAGE + 1)
    );
    $stmt->execute($params);
    $rows = $stmt->fetchAll();
    $next = null;
    if (count($rows) > FEED_PAGE) {
        array_pop($rows);
        $last = end($rows);
        $next = $last['page_at'] . '|' . $last['id'];
    }
    return ['posts' => feed_posts($rows, $userId, $friends), 'next' => $next];
}
