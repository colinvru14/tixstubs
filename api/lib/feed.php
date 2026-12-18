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
        "SELECT rc.id, rc.concert_id, rc.user_id, rc.body, rc.created_at, u.username, u.fname, u.lname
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
