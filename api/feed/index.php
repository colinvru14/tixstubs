<?php
/**
 * GET [?who=friends|me] [&before=<next from the last page>]
 *   → {"posts": [...], "next": "<cursor>" | null}
 *
 * Concerts rated by your friends (who=friends, the default) or by you (who=me), newest rating first,
 * FEED_PAGE at a time. Each post:
 *   {id, artist, shared_with, date, location, cover_img, rating, rating_note,
 *    rated_at: ISO time or null (rated before that was kept), by: {username, fname, lname, me},
 *    you_were_there: you're on its stub too, went_with: your friends on its stub (not the poster or you),
 *    comments: [{id, body, created_at, mine, can_delete, username, fname, lname}]}
 */
require __DIR__ . '/../lib/bootstrap.php';
require __DIR__ . '/../lib/events.php';
require __DIR__ . '/../lib/feed.php';

method('GET');
$userId = require_user();
$who = ($_GET['who'] ?? 'friends') === 'me' ? 'me' : 'friends';
$friends = friend_ids($userId);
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
    'SELECT c.id, c.artist, c.shared_with, c.date, c.location, c.cover_img, c.rating, c.rating_note, c.stub_id,
            c.rated_at, c.user_id, u.username, u.fname, u.lname, ' . FEED_SORT_SQL . " AS sort_at
       FROM concerts c JOIN users u ON u.id = c.user_id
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

// who else is on each post's stub
$stubIds = array_values(array_unique(array_filter(array_map(fn ($r) => $r['stub_id'], $rows))));
$onStub = [];
if ($stubIds) {
    $stubMarks = implode(',', array_fill(0, count($stubIds), '?'));
    $s = db()->prepare(
        "SELECT c.stub_id, c.user_id, u.username, u.fname, u.lname
           FROM concerts c JOIN users u ON u.id = c.user_id WHERE c.stub_id IN ($stubMarks) ORDER BY c.id"
    );
    $s->execute($stubIds);
    foreach ($s->fetchAll() as $m) {
        $onStub[(int) $m['stub_id']][] = $m;
    }
}

$ownerOf = [];
foreach ($rows as $r) {
    $ownerOf[(int) $r['id']] = (int) $r['user_id'];
}
$comments = rating_comments($ownerOf, $userId);

$posts = array_map(function (array $r) use ($userId, $friends, $onStub, $comments): array {
    $poster = (int) $r['user_id'];
    $members = $r['stub_id'] ? ($onStub[(int) $r['stub_id']] ?? []) : [];
    $youWereThere = $poster !== $userId && in_array($userId, array_map(fn ($m) => (int) $m['user_id'], $members), true);
    $wentWith = [];
    foreach ($members as $m) {
        $id = (int) $m['user_id'];
        if ($id !== $poster && $id !== $userId && in_array($id, $friends, true)) {
            $wentWith[] = person($m);
        }
    }
    $concert = concert_out(array_intersect_key($r, array_flip(['id', 'artist', 'shared_with', 'date', 'location', 'cover_img', 'rating', 'rating_note', 'stub_id'])));
    unset($concert['stub_id']);
    return $concert + [
        'rated_at' => $r['rated_at'] ? utc_iso($r['rated_at']) : null,
        'by' => person($r) + ['me' => $poster === $userId],
        'you_were_there' => $youWereThere,
        'went_with' => $wentWith,
        'comments' => $comments[(int) $r['id']] ?? [],
    ];
}, $rows);

respond(['posts' => $posts, 'next' => $next]);
