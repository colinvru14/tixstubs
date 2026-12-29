<?php
/**
 * GET → {"friends": [...], "incoming": [...requests to you], "outgoing": [...requests you sent],
 *        "emailed": [...invites you emailed that haven't been used: {id, email, created_at, show}]}
 * POST {"username": "..."} → sends a friend request (needs their exact username). If they'd
 *   already asked you, you're friends straight away.
 * DELETE ?username=... → unfriends them (and takes back invites to shows between you).
 */
require __DIR__ . '/../lib/bootstrap.php';
require __DIR__ . '/../lib/stubs.php';
require __DIR__ . '/../lib/email-invites.php';
require_once __DIR__ . '/../lib/push.php';

const NOBODY = "There's no one with that username. Usernames are exact, so check it with them.";

$method = method('GET', 'POST', 'DELETE');
$userId = require_user();

if ($method === 'GET') {
    $stmt = db()->prepare(
        "SELECT f.id, f.from_user, f.status, f.created_at, f.responded_at, u.username, u.fname, u.lname, u.photo
           FROM friendships f JOIN users u ON u.id = IF(f.from_user = ?, f.to_user, f.from_user)
          WHERE ? IN (f.from_user, f.to_user) AND f.status IN ('accepted', 'pending')
          ORDER BY u.fname, u.lname, u.username"
    );
    $stmt->execute([$userId, $userId]);
    $out = ['friends' => [], 'incoming' => [], 'outgoing' => []];
    foreach ($stmt->fetchAll() as $row) {
        if ($row['status'] === 'accepted') {
            $out['friends'][] = person($row) + ['since' => utc_iso($row['responded_at'] ?? $row['created_at'])];
        } else {
            $out[(int) $row['from_user'] === $userId ? 'outgoing' : 'incoming'][] =
                ['id' => (int) $row['id'], 'created_at' => utc_iso($row['created_at'])] + person($row);
        }
    }
    usort($out['incoming'], fn ($a, $b) => $b['id'] <=> $a['id']);
    usort($out['outgoing'], fn ($a, $b) => $b['id'] <=> $a['id']);
    respond($out + ['emailed' => sent_email_invites($userId)]);
}

if ($method === 'DELETE') {
    $friend = user_by_username((string) ($_GET['username'] ?? ''));
    if (!$friend || !are_friends($userId, (int) $friend['id'])) {
        respond(['status' => 0, 'message' => 'Friend not found'], 404);
    }
    $friendId = (int) $friend['id'];
    db()->prepare(
        "UPDATE friendships SET status = 'removed', responded_at = ? WHERE status = 'accepted'
          AND ((from_user = ? AND to_user = ?) OR (from_user = ? AND to_user = ?))"
    )->execute([utc_now(), $userId, $friendId, $friendId, $userId]);
    // shows you've already shared stay shared; invites not yet answered are taken back
    db()->prepare(
        "UPDATE stub_invites SET status = 'cancelled', responded_at = ? WHERE status = 'pending'
          AND ((from_user = ? AND to_user = ?) OR (from_user = ? AND to_user = ?))"
    )->execute([utc_now(), $userId, $friendId, $friendId, $userId]);
    drop_alerts($userId, $friendId);
    respond(['status' => 1, 'message' => 'Friend removed']);
}

$friend = user_by_username((string) (json_body()['username'] ?? ''));
if (!$friend) {
    respond(['status' => 0, 'message' => NOBODY], 404);
}
$friendId = (int) $friend['id'];
$name = $friend['fname'] ?: $friend['username'];
if (is_blocked($userId, $friendId)) {
    $stmt = db()->prepare('SELECT 1 FROM blocks WHERE user_id = ? AND blocked_id = ?');
    $stmt->execute([$userId, $friendId]);
    $stmt->fetchColumn()
        ? respond(['status' => 0, 'message' => "You’ve blocked $name. Unblock them on your Account page first."], 409)
        : respond(['status' => 0, 'message' => NOBODY], 404); // they aren't told that they're blocked
}
if ($friendId === $userId) {
    respond(['status' => 0, 'message' => "That's you!"], 422);
}
if (are_friends($userId, $friendId)) {
    respond(['status' => 0, 'message' => "You and $name are already friends."], 409);
}
$pending = pending_request($userId, $friendId);
if ($pending && (int) $pending['from_user'] === $userId) {
    respond(['status' => 0, 'message' => "You've already asked $name. They'll see it on their Friends page."], 409);
}
if ($pending) { // they asked you first
    db()->prepare("UPDATE friendships SET status = 'accepted', responded_at = ? WHERE id = ?")->execute([utc_now(), $pending['id']]);
    push_befriended($friendId, $userId);
    respond(['status' => 1, 'message' => "You and $name are now friends.", 'friends' => true] + person($friend));
}
db()->prepare('INSERT INTO friendships (from_user, to_user, created_at) VALUES (?, ?, ?)')->execute([$userId, $friendId, utc_now()]);
$id = (int) db()->lastInsertId();
push_friend_request($friendId, $userId);
respond(['status' => 1, 'message' => "Friend request sent to $name.", 'friends' => false, 'id' => $id] + person($friend), 201);
