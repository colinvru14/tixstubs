<?php
/**
 * GET ?name=<band> → {"band": {...}, "friends": {average, count, posts, next}, "posts": [...], "next": "<cursor>" | null}
 *   The band's average rating, favourite songs and your own shows (band_summary), and everyone's ratings
 *   of it, newest first (posts as in feed/). &before=<next> → just the next page of ratings.
 *   "friends" is the same for only your friends' ratings, with their friends-only ones (everything else is public ones); &who=friends&before=<next> → its next page.
 *   Any name answers: a band nobody has rated just has no ratings.
 */
require __DIR__ . '/../lib/bootstrap.php';
require __DIR__ . '/../lib/feed.php';

method('GET');
$userId = require_user();
$name = is_string($_GET['name'] ?? null) ? trim($_GET['name']) : '';
if ($name === '' || mb_strlen($name) > 200 || band_key($name) === '') {
    respond(['status' => 0, 'message' => 'Which band?'], 422);
}
fill_band_keys();
$key = band_key($name);
$friends = friend_ids($userId);
$before = $_GET['before'] ?? '';
$friendsWhere = 'c.artist_key = ? AND c.user_id IN (' . implode(',', array_fill(0, max(1, count($friends)), '?')) . ')';
$friendsParams = [$key, ...($friends ?: [0])];
if ($before !== '') {
    respond(($_GET['who'] ?? '') === 'friends'
        ? feed_page($friendsWhere, $friendsParams, $before, $userId, $friends)
        : feed_page("c.visibility = 'public' AND c.held = 0 AND c.artist_key = ?", [$key], $before, $userId, $friends));
}
$stmt = db()->prepare("SELECT COUNT(*) AS n, AVG(c.rating) AS average FROM concerts c WHERE c.rating IS NOT NULL AND c.visibility <> 'private' AND c.held = 0 AND $friendsWhere");
$stmt->execute($friendsParams);
$theirs = $stmt->fetch();
respond([
    'band' => band_summary($name, $userId),
    'friends' => ['average' => $theirs['average'] === null ? null : round((float) $theirs['average'], 1), 'count' => (int) $theirs['n']]
        + feed_page($friendsWhere, $friendsParams, '', $userId, $friends),
] + feed_page("c.visibility = 'public' AND c.held = 0 AND c.artist_key = ?", [$key], '', $userId, $friends));
