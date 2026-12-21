<?php
/**
 * GET [?who=friends|me] [&before=<next from the last page>]
 *   → {"posts": [...], "next": "<cursor>" | null}
 *   Concerts rated by your friends (who=friends, the default) or by you (who=me), newest rating first,
 *   FEED_PAGE at a time. Posts carry a comment_count, not the comments (see feed_posts).
 *
 * GET ?id=<concert id>
 *   → {"post": {...}, "comments": [{id, body, created_at, mine, can_delete, username, fname, lname}]}
 *   One post with its whole conversation; 404 unless it's a rating you may see (yours or a friend's).
 */
require __DIR__ . '/../lib/bootstrap.php';
require __DIR__ . '/../lib/feed.php';

method('GET');
$userId = require_user();
$friends = friend_ids($userId);

if (isset($_GET['id'])) {
    $id = query_id();
    $rating = visible_rating($id, $userId);
    if (!$rating) {
        respond(['status' => 0, 'message' => 'That rating isn’t there any more.'], 404);
    }
    $stmt = db()->prepare('SELECT ' . FEED_COLUMNS . ' FROM concerts c JOIN users u ON u.id = c.user_id WHERE c.id = ?');
    $stmt->execute([$id]);
    $post = feed_posts([$stmt->fetch()], $userId, $friends)[0];
    respond(['post' => $post, 'comments' => rating_comments([$id => $rating['user_id']], $userId)[$id]]);
}

$who = ($_GET['who'] ?? 'friends') === 'me' ? 'me' : 'friends';
$authors = $who === 'me' ? [$userId] : $friends;
if (!$authors) {
    respond(['posts' => [], 'next' => null]);
}

$params = $authors;
$after = '';
$before = (string) ($_GET['before'] ?? '');
if ($before !== '') {
    if (!preg_match('/^(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2})\|(\d+)$/', $before, $m)) {
        respond(['status' => 0, 'message' => 'Bad cursor'], 422);
    }
    $after = ' AND (' . FEED_SORT_SQL . ' < ? OR (' . FEED_SORT_SQL . ' = ? AND c.id < ?))';
    array_push($params, $m[1], $m[1], (int) $m[2]);
}

$marks = implode(',', array_fill(0, count($authors), '?'));
$stmt = db()->prepare(
    'SELECT ' . FEED_COLUMNS . " FROM concerts c JOIN users u ON u.id = c.user_id
      WHERE c.rating IS NOT NULL AND c.user_id IN ($marks)$after
      ORDER BY sort_at DESC, c.id DESC
      LIMIT " . (FEED_PAGE + 1)
);
$stmt->execute($params);
$rows = $stmt->fetchAll();
$next = null;
if (count($rows) > FEED_PAGE) {
    array_pop($rows);
    $last = end($rows);
    $next = $last['sort_at'] . '|' . $last['id'];
}

respond(['posts' => feed_posts($rows, $userId, $friends), 'next' => $next]);
