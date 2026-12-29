<?php
/**
 * GET ?username=<a friend's, or yours> → {"person": {username, fname, lname, photo, me, since: friends since, or null, alerts: whether you're told when they rate a show},
 *   "stats": {shows, rated, artists, venues, this_year, average, spread: [ratings of up to 1, 2, 3, 4, 5 stars]},
 *   "top_artists": [{name, image, count, average}], "together": [{id, artist, date, location, cover_img}],
 *   "together_count": n, "posts": [...], "next": "<cursor>" | null}
 *   A profile is made of the shows they've been to, latest first (posts as in feed/, with a null rating if they haven't
 *   rated it). Someone can keep the unrated ones to themselves (account/privacy/): then they aren't in the stats either.
 *   Upcoming shows are never here. "together" is the past shows you share a stub for; the ids are yours.
 *   404 for anyone who isn't your friend, as for a username nobody has. &before=<next> → just the next page of posts.
 * &stacks=1 → posts has one show for each festival, the latest, with a "stack" if there are more (see profile_stacks), and
 *   &festival=<its festival_id> → just a page of posts with all of them.
 * &q=<artist> → {"found": {count, rated, average}, "posts", "next"}: their shows with an artist like that, on the bill too.
 */
require __DIR__ . '/../lib/bootstrap.php';
require __DIR__ . '/../lib/feed.php';

method('GET');
$userId = require_user();
$username = $_GET['username'] ?? '';
$person = is_string($username) ? user_by_username($username) : null;
$theirId = (int) ($person['id'] ?? 0);
$me = $theirId === $userId;
if (!$person || (!$me && !are_friends($userId, $theirId))) {
    respond(['status' => 0, 'message' => 'You can only see the profiles of your friends.'], 404);
}

fill_band_keys();
$before = $_GET['before'] ?? '';
$shown = profile_shows($theirId);
$where = 'c.user_id = ?';
$params = [$theirId];
$q = is_string($_GET['q'] ?? null) ? trim($_GET['q']) : '';
if ($q !== '') {
    if (mb_strlen($q) > 100) {
        respond(['status' => 0, 'message' => 'That’s too long to search for.'], 422);
    }
    $where .= ' AND (c.artist_key LIKE ? OR c.shared_with LIKE ?)';
    array_push($params, '%' . addcslashes(band_key($q), '%_\\') . '%', '%' . addcslashes($q, '%_\\') . '%');
}
$festival = (int) ($_GET['festival'] ?? 0);
if ($festival) {
    $where .= ' AND c.festival_id = ?';
    $params[] = $festival;
}
$stacks = ($_GET['stacks'] ?? '') === '1' && $q === '' && !$festival;
if ($stacks) {
    $where .= ' AND (c.festival_id IS NULL OR ' . one_per_festival($theirId) . ')';
}
$page = feed_page($where, $params, $before, $userId, friend_ids($userId), "TIMESTAMP(c.date, '12:00:00')", $shown);
if ($stacks) {
    $page['posts'] = profile_stacks($page['posts'], $theirId);
}
if ($before !== '' || $festival) {
    respond($page);
}
if ($q !== '') {
    $stmt = db()->prepare("SELECT COUNT(*) AS n, COUNT(c.rating) AS rated, AVG(c.rating) AS average FROM concerts c WHERE $shown AND ($where)");
    $stmt->execute($params);
    $found = $stmt->fetch();
    respond(['found' => ['count' => (int) $found['n'], 'rated' => (int) $found['rated'], 'average' => $found['average'] === null ? null : round((float) $found['average'], 1)]] + $page);
}

$stmt = db()->prepare(
    "SELECT COUNT(*) AS shows, COUNT(rating) AS rated, COUNT(DISTINCT artist_key) AS artists, COUNT(DISTINCT NULLIF(location, '')) AS venues,
            COALESCE(SUM(YEAR(date) = YEAR(CURDATE())), 0) AS this_year, AVG(rating) AS average,
            COALESCE(SUM(rating <= 1), 0) AS s1, COALESCE(SUM(rating > 1 AND rating <= 2), 0) AS s2,
            COALESCE(SUM(rating > 2 AND rating <= 3), 0) AS s3, COALESCE(SUM(rating > 3 AND rating <= 4), 0) AS s4,
            COALESCE(SUM(rating > 4), 0) AS s5
       FROM concerts c WHERE user_id = ? AND $shown"
);
$stmt->execute([$theirId]);
$s = $stmt->fetch();

$stmt = db()->prepare(
    "SELECT MAX(artist) AS name, MAX(cover_img) AS image, COUNT(*) AS shows, AVG(rating) AS average
       FROM concerts c WHERE user_id = ? AND $shown AND artist_key <> ''
      GROUP BY artist_key ORDER BY shows DESC, average DESC, MAX(date) DESC LIMIT 5"
);
$stmt->execute([$theirId]);
$top = array_map(fn ($a) => [
    'name' => $a['name'], 'image' => $a['image'], 'count' => (int) $a['shows'], 'average' => $a['average'] === null ? null : round((float) $a['average'], 1),
], $stmt->fetchAll());

$since = null;
$together = [];
$alerts = false; // whether you're told when they rate a show (push/friend/)
if (!$me) {
    $stmt = db()->prepare('SELECT 1 FROM friend_alerts WHERE user_id = ? AND friend_id = ?');
    $stmt->execute([$userId, $theirId]);
    $alerts = (bool) $stmt->fetchColumn();
    $stmt = db()->prepare(
        "SELECT COALESCE(responded_at, created_at) FROM friendships WHERE status = 'accepted'
          AND ((from_user = ? AND to_user = ?) OR (from_user = ? AND to_user = ?)) ORDER BY id DESC LIMIT 1"
    );
    $stmt->execute([$userId, $theirId, $theirId, $userId]);
    $since = utc_iso($stmt->fetchColumn());
    $stmt = db()->prepare(
        'SELECT DISTINCT mine.id, mine.artist, mine.date, mine.location, mine.cover_img
           FROM concerts mine JOIN concerts theirs ON theirs.stub_id = mine.stub_id AND theirs.user_id = ?
          WHERE mine.user_id = ? AND mine.date < CURDATE() ORDER BY mine.date DESC, mine.id DESC'
    );
    $stmt->execute([$theirId, $userId]);
    $together = array_map(fn ($c) => ['id' => (int) $c['id']] + $c, $stmt->fetchAll());
}

respond([
    'person' => person($person) + ['me' => $me, 'since' => $since, 'alerts' => $alerts],
    'stats' => [
        'shows' => (int) $s['shows'],
        'rated' => (int) $s['rated'],
        'artists' => (int) $s['artists'],
        'venues' => (int) $s['venues'],
        'this_year' => (int) $s['this_year'],
        'average' => $s['average'] === null ? null : round((float) $s['average'], 1),
        'spread' => array_map(fn ($n) => (int) $s["s$n"], [1, 2, 3, 4, 5]),
    ],
    'top_artists' => $top,
    'together' => array_slice($together, 0, 5),
    'together_count' => count($together),
] + $page);
