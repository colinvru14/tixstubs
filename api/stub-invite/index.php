<?php
/**
 * POST ?id=<your concert id> (or ?festival=<your festival id>) {"username": "..."} → invites a friend onto the concert's stub (sharing
 *   it for the first time makes the stub). Only friends can be added. They see it on their Friends page.
 * DELETE ?id=<invite id> → takes back an invite you sent that hasn't been answered.
 */
require __DIR__ . '/../lib/bootstrap.php';
require __DIR__ . '/../lib/stubs.php';
require_once __DIR__ . '/../lib/friends.php';
require_once __DIR__ . '/../lib/push.php';

$method = method('POST', 'DELETE');
$userId = require_user();

if ($method === 'DELETE') {
    $id = query_id();
    $stmt = db()->prepare("UPDATE stub_invites SET status = 'cancelled', responded_at = UTC_TIMESTAMP() WHERE id = ? AND from_user = ? AND status = 'pending'");
    $stmt->execute([$id, $userId]);
    $stmt->rowCount()
        ? respond(['status' => 1, 'message' => 'Invite cancelled'])
        : respond(['status' => 0, 'message' => 'Invite not found'], 404);
}

$concert = my_event($userId);
refuse_private($concert);
$username = ltrim(trim((string) (json_body()['username'] ?? '')), '@');
$stmt = db()->prepare('SELECT id, username, fname, lname, photo FROM users WHERE username = ?');
$stmt->execute([$username]);
$friend = $stmt->fetch();
if (!$friend) {
    respond(['status' => 0, 'message' => "There's no one with that username."], 404);
}
$friendId = (int) $friend['id'];
if ($friendId === $userId) {
    respond(['status' => 0, 'message' => "You're already on this stub."], 422);
}

if (!are_friends($userId, $friendId)) {
    respond(['status' => 0, 'message' => "You can only add friends. Send {$friend['fname']} a friend request first."], 403);
}

$stubId = ensure_stub($concert, $userId);
if (is_on_stub($stubId, $friendId)) {
    respond(['status' => 0, 'message' => "{$friend['fname']} is already on this stub."], 409);
}
$stmt = db()->prepare("SELECT 1 FROM stub_invites WHERE stub_id = ? AND to_user = ? AND status = 'pending'");
$stmt->execute([$stubId, $friendId]);
if ($stmt->fetchColumn()) {
    respond(['status' => 0, 'message' => "{$friend['fname']} has already been invited."], 409);
}
db()->prepare('INSERT INTO stub_invites (stub_id, concert_id, from_user, to_user, created_at) VALUES (?, ?, ?, ?, ?)')
    ->execute([$stubId, isset($concert['kind']) ? 0 : $concert['id'], $userId, $friendId, utc_now()]);
$id = (int) db()->lastInsertId();
push_stub_invite($stubId, $friendId, $userId);
respond(['status' => 1, 'message' => 'Invite sent', 'id' => $id, 'stub_id' => $stubId] + person($friend), 201);
