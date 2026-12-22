<?php
/**
 * GET → your pending invites: who added you, the concert, who else is on it, and whether you already
 *   have that show (accepting then links your copy instead of adding another).
 * POST ?id=<invite id> {"action": "accept" | "decline"}
 */
require __DIR__ . '/../lib/bootstrap.php';
require __DIR__ . '/../lib/events.php';
require __DIR__ . '/../lib/stubs.php';

$method = method('GET', 'POST');
$userId = require_user();

/** The concert to copy for an invite: the inviter's, or anyone's still on the stub. */
function invite_concert(array $invite): ?array
{
    $stmt = db()->prepare('SELECT id, artist, shared_with, date, location, cover_img FROM concerts WHERE stub_id = ? ORDER BY (id = ?) DESC, id LIMIT 1');
    $stmt->execute([$invite['stub_id'], $invite['concert_id']]);
    return $stmt->fetch() ?: null;
}

/** Your own copy of the same show (same artist and date), preferring one not shared yet. */
function my_copy(array $concert, int $userId): ?array
{
    $stmt = db()->prepare('SELECT id, stub_id FROM concerts WHERE user_id = ? AND LOWER(artist) = LOWER(?) AND date = ? ORDER BY stub_id IS NULL DESC, id LIMIT 1');
    $stmt->execute([$userId, $concert['artist'], $concert['date']]);
    return $stmt->fetch() ?: null;
}

if ($method === 'GET') {
    $stmt = db()->prepare(
        "SELECT i.id, i.stub_id, i.concert_id, i.created_at, u.username, u.fname, u.lname, u.photo
           FROM stub_invites i JOIN users u ON u.id = i.from_user
          WHERE i.to_user = ? AND i.status = 'pending' ORDER BY i.id DESC"
    );
    $stmt->execute([$userId]);
    $out = [];
    foreach ($stmt->fetchAll() as $invite) {
        $concert = invite_concert($invite);
        if (!$concert) {
            continue; // everyone left the stub
        }
        $copy = my_copy($concert, $userId);
        $out[] = [
            'id' => (int) $invite['id'],
            'from' => person($invite),
            'created_at' => utc_iso($invite['created_at']),
            'concert' => array_intersect_key($concert, array_flip(['artist', 'shared_with', 'date', 'location', 'cover_img'])),
            'members' => array_map('person', stub_members((int) $invite['stub_id'])),
            'have_it' => $copy !== null,
        ];
    }
    respond($out);
}

$id = query_id();
$action = json_body()['action'] ?? '';
if (!in_array($action, ['accept', 'decline'], true)) {
    respond(['status' => 0, 'message' => 'action must be accept or decline'], 422);
}
$stmt = db()->prepare("SELECT id, stub_id, concert_id FROM stub_invites WHERE id = ? AND to_user = ? AND status = 'pending'");
$stmt->execute([$id, $userId]);
$invite = $stmt->fetch();
if (!$invite) {
    respond(['status' => 0, 'message' => 'Invite not found'], 404);
}
$stubId = (int) $invite['stub_id'];

if ($action === 'decline') {
    db()->prepare("UPDATE stub_invites SET status = 'declined', responded_at = NOW() WHERE id = ?")->execute([$id]);
    respond(['status' => 1, 'message' => 'Invite declined']);
}

$concert = invite_concert($invite);
if (!$concert) {
    db()->prepare("UPDATE stub_invites SET status = 'cancelled', responded_at = NOW() WHERE id = ?")->execute([$id]);
    respond(['status' => 0, 'message' => 'Everyone on this stub has removed it.'], 410);
}

$pdo = db();
$pdo->beginTransaction();
$copy = my_copy($concert, $userId);
if ($copy && (int) $copy['stub_id'] === $stubId) {
    $concertId = (int) $copy['id']; // already on it
} elseif ($copy && $copy['stub_id'] === null) {
    $pdo->prepare('UPDATE concerts SET stub_id = ? WHERE id = ? AND user_id = ?')->execute([$stubId, $copy['id'], $userId]);
    $concertId = (int) $copy['id'];
} else {
    $pdo->prepare('INSERT INTO concerts (artist, shared_with, date, location, cover_img, stub_id, user_id) VALUES (?, ?, ?, ?, ?, ?, ?)')
        ->execute([$concert['artist'], $concert['shared_with'], $concert['date'], $concert['location'], $concert['cover_img'], $stubId, $userId]);
    $concertId = (int) $pdo->lastInsertId();
}
// any other invites to the same stub are answered too
$pdo->prepare("UPDATE stub_invites SET status = 'accepted', responded_at = NOW() WHERE to_user = ? AND stub_id = ? AND status = 'pending'")
    ->execute([$userId, $stubId]);
$pdo->commit();
respond(['status' => 1, 'message' => 'Added to your shows', 'concert_id' => $concertId, 'linked' => $copy !== null]);
