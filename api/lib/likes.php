<?php
/**
 * Likes, on ratings and on comments (of ratings, and on stubs). People get how many there are, whether they're one of
 * them, and which of their friends are: never the names of anyone else. Someone blocked isn't counted.
 */
require_once __DIR__ . '/friends.php';

const LIKE_KINDS = ['rating', 'comment', 'stub_comment', 'festival_post'];
const LIKE_NAMES = 2; // friends named on each

/** {likes, liked, liked_by: up to LIKE_NAMES of your friends, the latest first} of each of these, keyed by id. */
function likes_of(string $kind, array $ids, int $userId): array
{
    $out = array_fill_keys($ids, ['likes' => 0, 'liked' => false, 'liked_by' => []]);
    if ($ids) {
        $marks = implode(',', array_fill(0, count($ids), '?'));
        $stmt = db()->prepare("SELECT target_id, COUNT(*) AS likes, MAX(user_id = ?) AS liked FROM likes WHERE kind = ? AND target_id IN ($marks) AND user_id NOT IN (" . blocked_sql($userId) . ') GROUP BY target_id');
        $stmt->execute([$userId, $kind, ...$ids]);
        foreach ($stmt->fetchAll() as $row) {
            $out[(int) $row['target_id']] = ['likes' => (int) $row['likes'], 'liked' => (bool) $row['liked'], 'liked_by' => []];
        }
        $stmt = db()->prepare(
            "SELECT l.target_id, u.username, u.fname, u.lname, u.photo FROM likes l JOIN users u ON u.id = l.user_id
              WHERE l.kind = ? AND l.target_id IN ($marks) AND l.user_id IN (" . FRIEND_IDS_SQL . ') ORDER BY l.created_at DESC, l.user_id'
        );
        $stmt->execute([$kind, ...$ids, $userId, $userId]);
        foreach ($stmt->fetchAll() as $row) {
            if (count($out[(int) $row['target_id']]['liked_by']) < LIKE_NAMES) {
                $out[(int) $row['target_id']]['liked_by'][] = person($row);
            }
        }
    }
    return $out;
}

/** Deletes the likes of what's about to be deleted: $which is SQL for the ids. */
function drop_likes(string $kind, string $which, array $params): void
{
    db()->prepare("DELETE FROM likes WHERE kind = ? AND target_id IN ($which)")->execute([$kind, ...$params]);
}
