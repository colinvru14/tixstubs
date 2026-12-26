<?php
/**
 * GET [?who=friends|everyone|me] [&before=<next from the last page>]
 *   → {"posts": [...], "next": "<cursor>" | null}
 *   Rated concerts, newest rating first, FEED_PAGE at a time: your friends' (the default), anyone's of
 *   bands you've seen (everyone), or your own (me). Posts carry a comment_count, not the comments
 *   (see feed_posts).
 *
 * GET ?id=<concert id>
 *   → {"post": {...}, "comments": [{id, body, created_at, mine, can_delete, username, fname, lname}]}
 *   One post, with its whole conversation if it's yours or a friend's (post.can_comment).
 */
require __DIR__ . '/../lib/bootstrap.php';
require __DIR__ . '/../lib/feed.php';

method('GET');
$userId = require_user();
$friends = friend_ids($userId);

if (isset($_GET['id'])) {
    $id = query_id();
    $stmt = db()->prepare('SELECT ' . FEED_COLUMNS . ' FROM concerts c JOIN users u ON u.id = c.user_id WHERE c.id = ? AND c.rating IS NOT NULL AND ' . visible_to($userId, $friends));
    $stmt->execute([$id]);
    $row = $stmt->fetch();
    if (!$row) {
        respond(['status' => 0, 'message' => 'That rating isn’t there any more.'], 404);
    }
    $post = feed_posts([$row], $userId, $friends)[0];
    respond(['post' => $post, 'comments' => $post['can_comment'] ? rating_comments([$id => (int) $row['user_id']], $userId)[$id] : []]);
}

$who = $_GET['who'] ?? 'friends';
$before = $_GET['before'] ?? '';
if ($who === 'everyone') {
    fill_band_keys();
    respond(feed_page(
        "c.visibility = 'public' AND c.user_id <> ? AND c.artist_key IN (SELECT artist_key FROM concerts WHERE user_id = ? AND date <= CURDATE() AND artist_key <> '')",
        [$userId, $userId], $before, $userId, $friends
    ));
}
$authors = $who === 'me' ? [$userId] : $friends;
if (!$authors) {
    respond(['posts' => [], 'next' => null]);
}
respond(feed_page('c.user_id IN (' . implode(',', array_fill(0, count($authors), '?')) . ')', $authors, $before, $userId, $friends));
