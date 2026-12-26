<?php
/**
 * Friends. A friendship is a request (from_user → to_user) that was accepted; either direction
 * counts. Only friends show up in people search and can add each other to shows.
 */
require_once __DIR__ . '/safety.php';

/** "SELECT friend_id FROM ..." for a user: their friends' ids, as a subquery taking two ? (the user id). */
const FRIEND_IDS_SQL = "SELECT IF(from_user = ?, to_user, from_user) FROM friendships
    WHERE status = 'accepted' AND ? IN (from_user, to_user)";

function are_friends(int $a, int $b): bool
{
    $stmt = db()->prepare(
        "SELECT 1 FROM friendships WHERE status = 'accepted'
          AND ((from_user = ? AND to_user = ?) OR (from_user = ? AND to_user = ?)) LIMIT 1"
    );
    $stmt->execute([$a, $b, $b, $a]);
    return (bool) $stmt->fetchColumn();
}

/** A pending request between two people, in either direction, or null. */
function pending_request(int $a, int $b): ?array
{
    $stmt = db()->prepare(
        "SELECT id, from_user, to_user FROM friendships WHERE status = 'pending'
          AND ((from_user = ? AND to_user = ?) OR (from_user = ? AND to_user = ?)) LIMIT 1"
    );
    $stmt->execute([$a, $b, $b, $a]);
    return $stmt->fetch() ?: null;
}

function user_by_username(string $username): ?array
{
    $username = ltrim(trim($username), '@');
    if ($username === '') {
        return null;
    }
    $stmt = db()->prepare('SELECT id, username, fname, lname, photo FROM users WHERE username = ?');
    $stmt->execute([$username]);
    return $stmt->fetch() ?: null;
}
