<?php
/**
 * Comments on someone's rating of a show, from the feed. The rating's owner and their friends can
 * read and comment.
 *   GET ?id=<concert id>               → {"comments": [...]}
 *   POST ?id=<concert id> {"body"}     → adds a comment; {"comments": [...]} (the whole thread)
 *   DELETE ?id=<comment id>            → deletes your comment, or any comment on your rating; {"comments": [...]}
 */
require __DIR__ . '/../lib/bootstrap.php';
require __DIR__ . '/../lib/feed.php';
require __DIR__ . '/../lib/push.php';

$method = method('GET', 'POST', 'DELETE');
$userId = require_user();
$id = query_id();

/** Answers with the thread on a rating. */
function thread(int $concertId, int $ownerId, int $userId, int $code = 200): never
{
    respond(['status' => 1, 'comments' => rating_comments([$concertId => $ownerId], $userId)[$concertId]], $code);
}

if ($method === 'DELETE') {
    $stmt = db()->prepare(
        'SELECT rc.concert_id, c.user_id AS owner FROM rating_comments rc JOIN concerts c ON c.id = rc.concert_id
          WHERE rc.id = ? AND (rc.user_id = ? OR c.user_id = ?)'
    );
    $stmt->execute([$id, $userId, $userId]);
    $comment = $stmt->fetch();
    if (!$comment) {
        respond(['status' => 0, 'message' => 'Comment not found'], 404);
    }
    drop_likes('comment', '?', [$id]);
    db()->prepare('DELETE FROM rating_comments WHERE id = ?')->execute([$id]);
    if (!open_rating((int) $comment['concert_id'], $userId)) { // taken back a comment on a rating that's since been closed to them
        respond(['status' => 1, 'comments' => []]);
    }
    thread((int) $comment['concert_id'], (int) $comment['owner'], $userId);
}

$rating = open_rating($id, $userId);
if (!$rating) {
    respond(['status' => 0, 'message' => 'That rating isn’t there any more.'], 404);
}

if ($method === 'POST') {
    $body = trim((string) (json_body()['body'] ?? ''));
    if ($body === '' || mb_strlen($body) > 2000) {
        respond(['status' => 0, 'message' => 'A comment needs some text (up to 2000 characters).'], 422);
    }
    db()->prepare('INSERT INTO rating_comments (concert_id, user_id, body, created_at) VALUES (?, ?, ?, ?)')
        ->execute([$id, $userId, $body, utc_now()]);
    push_rating_comment($id, $rating['user_id'], $userId, $body);
    thread($id, $rating['user_id'], $userId, 201);
}

thread($id, $rating['user_id'], $userId);
