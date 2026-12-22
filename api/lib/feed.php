<?php
/**
 * The feed: concerts that you or your friends have rated, newest rating first, and the comments
 * friends leave on a rating. Unrated shows never appear; a rating is seen by its owner's friends.
 */
require_once __DIR__ . '/stubs.php';
require_once __DIR__ . '/friends.php';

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

/** A rated concert you may see (yours or a friend's), or null. */
function visible_rating(int $concertId, int $userId): ?array
{
    $stmt = db()->prepare('SELECT id, user_id, rating FROM concerts WHERE id = ? AND rating IS NOT NULL');
    $stmt->execute([$concertId]);
    $row = $stmt->fetch();
    if (!$row) {
        return null;
    }
    $row['user_id'] = (int) $row['user_id'];
    return $row['user_id'] === $userId || are_friends($row['user_id'], $userId) ? $row : null;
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
          WHERE rc.concert_id IN ($marks) ORDER BY rc.created_at, rc.id"
    );
    $stmt->execute($ids);
    $out = array_fill_keys($ids, []);
    foreach ($stmt->fetchAll() as $row) {
        $mine = (int) $row['user_id'] === $userId;
        $out[(int) $row['concert_id']][] = [
            'id' => (int) $row['id'],
            'body' => $row['body'],
            'created_at' => utc_iso($row['created_at']),
            'mine' => $mine,
            'can_delete' => $mine || $ownerOf[(int) $row['concert_id']] === $userId,
        ] + person($row);
    }
    return $out;
}

/** The columns a feed post is built from (concerts c joined with users u). */
const FEED_COLUMNS = 'c.id, c.artist, c.shared_with, c.date, c.location, c.cover_img, c.rating, c.rating_note, c.stub_id,
    c.rated_at, c.user_id, u.username, u.fname, u.lname, u.photo, ' . FEED_SORT_SQL . ' AS sort_at';

/** How many comments each rating has, keyed by concert id. */
function comment_counts(array $concertIds): array
{
    if (!$concertIds) {
        return [];
    }
    $marks = implode(',', array_fill(0, count($concertIds), '?'));
    $stmt = db()->prepare("SELECT concert_id, COUNT(*) FROM rating_comments WHERE concert_id IN ($marks) GROUP BY concert_id");
    $stmt->execute($concertIds);
    return array_map('intval', $stmt->fetchAll(PDO::FETCH_KEY_PAIR));
}

/**
 * Feed rows (FEED_COLUMNS) as posts:
 *   {id, artist, shared_with, date, location, cover_img, rating, rating_note,
 *    rated_at: ISO time or null (rated before that was kept), by: {username, fname, lname, me},
 *    you_were_there: you're on its stub too, went_with: your friends on its stub (not the poster or you),
 *    comment_count}
 */
function feed_posts(array $rows, int $userId, array $friends): array
{
    $stubIds = array_values(array_unique(array_filter(array_map(fn ($r) => $r['stub_id'], $rows))));
    $onStub = [];
    if ($stubIds) {
        $marks = implode(',', array_fill(0, count($stubIds), '?'));
        $stmt = db()->prepare(
            "SELECT c.stub_id, c.user_id, u.username, u.fname, u.lname, u.photo
               FROM concerts c JOIN users u ON u.id = c.user_id WHERE c.stub_id IN ($marks) ORDER BY c.id"
        );
        $stmt->execute($stubIds);
        foreach ($stmt->fetchAll() as $m) {
            $onStub[(int) $m['stub_id']][] = $m;
        }
    }
    $counts = comment_counts(array_map(fn ($r) => (int) $r['id'], $rows));

    return array_map(function (array $r) use ($userId, $friends, $onStub, $counts): array {
        $poster = (int) $r['user_id'];
        $members = $r['stub_id'] ? ($onStub[(int) $r['stub_id']] ?? []) : [];
        $wentWith = [];
        $youWereThere = false;
        foreach ($members as $m) {
            $id = (int) $m['user_id'];
            if ($id === $userId && $poster !== $userId) {
                $youWereThere = true;
            } elseif ($id !== $poster && $id !== $userId && in_array($id, $friends, true)) {
                $wentWith[] = person($m);
            }
        }
        return [
            'id' => (int) $r['id'],
            'artist' => $r['artist'],
            'shared_with' => $r['shared_with'],
            'date' => $r['date'],
            'location' => $r['location'],
            'cover_img' => $r['cover_img'],
            'rating' => (float) $r['rating'],
            'rating_note' => $r['rating_note'],
            'rated_at' => $r['rated_at'] ? utc_iso($r['rated_at']) : null,
            'by' => person($r) + ['me' => $poster === $userId],
            'you_were_there' => $youWereThere,
            'went_with' => $wentWith,
            'comment_count' => $counts[(int) $r['id']] ?? 0,
        ];
    }, $rows);
}
