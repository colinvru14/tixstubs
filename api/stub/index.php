<?php
/**
 * GET ?id=<your concert id> (or ?festival=<your festival id>) → who's on its stub (with their ratings and favourite songs), who's been invited, and the
 * comments. A concert that hasn't been shared yet has just you and no comments.
 * For a festival each member also has "saw": [{id, artist, date, stage, cover_img}], and rating is null.
 */
require __DIR__ . '/../lib/bootstrap.php';
require __DIR__ . '/../lib/email-invites.php';

method('GET');
$userId = require_user();
$concert = my_event($userId);
$stubId = $concert['stub_id'] === null ? null : (int) $concert['stub_id'];

if ($stubId === null) {
    $stmt = db()->prepare('SELECT id AS user_id, username, fname, lname, photo FROM users WHERE id = ?');
    $stmt->execute([$userId]);
    $me = $stmt->fetch();
    $me['rating'] = $concert['rating'] === null ? null : (float) $concert['rating'];
    $me['rating_note'] = $concert['rating_note'];
    $me['favourite_song'] = $concert['favourite_song'] ?? '';
    if (isset($concert['kind'])) {
        $me['saw'] = festival_artists((int) $concert['id'], $userId);
    }
    $members = [$me];
    $invited = [];
    $comments = [];
} else {
    $members = stub_members($stubId, $userId);
    $stmt = db()->prepare(
        "SELECT i.id, i.from_user, u.username, u.fname, u.lname, u.photo
           FROM stub_invites i JOIN users u ON u.id = i.to_user
          WHERE i.stub_id = ? AND i.status = 'pending' ORDER BY i.id"
    );
    $stmt->execute([$stubId]);
    $invited = array_map(fn ($i) => ['id' => (int) $i['id'], 'mine' => (int) $i['from_user'] === $userId] + person($i), $stmt->fetchAll());

    $stmt = db()->prepare(
        "SELECT c.id, c.user_id, c.body, c.created_at, u.username, u.fname, u.lname, u.photo
           FROM stub_comments c JOIN users u ON u.id = c.user_id
          WHERE c.stub_id = ? AND (c.user_id = ? OR (c.held = 0 AND c.user_id NOT IN (" . blocked_sql($userId) . '))) ORDER BY c.created_at, c.id'
    );
    $stmt->execute([$stubId, $userId]);
    $rows = $stmt->fetchAll();
    $likes = likes_of('stub_comment', array_map(fn ($c) => (int) $c['id'], $rows), $userId);
    $comments = array_map(fn ($c) => [
        'id' => (int) $c['id'],
        'body' => $c['body'],
        'created_at' => utc_iso($c['created_at']),
        'mine' => (int) $c['user_id'] === $userId,
    ] + $likes[(int) $c['id']] + person($c), $rows);
}

respond([
    'stub_id' => $stubId,
    'members' => array_map(fn ($m) => [
        'me' => (int) $m['user_id'] === $userId,
        'rating' => $m['rating'],
        'rating_note' => $m['rating_note'],
        'rating_hidden' => $m['rating_hidden'] ?? false,
        'favourite_song' => $m['favourite_song'] ?? '',
    ] + person($m) + (isset($m['saw']) ? ['saw' => $m['saw']] : []), $members),
    'invited' => $invited,
    'emailed' => $stubId === null ? [] : sent_email_invites($userId, $stubId), // only your own: the others don't see the addresses
    'comments' => $comments,
    'shared' => stub_is_shared($stubId, $userId), // others are on it or invited: it can't be "Only me"
]);
