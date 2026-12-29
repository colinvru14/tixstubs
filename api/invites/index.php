<?php
/**
 * GET → your pending invites: who added you, the concert, who else is on it, and whether you already
 *   have that show (accepting then links your copy instead of adding another).
 *   For a festival, concert has its name as the artist and its first day, and there's also
 *   festival: {end_date, saw: [{id, artist, date, stage, cover_img}]}, the artists the person who added you saw.
 * POST ?id=<invite id> {"action": "accept" | "decline"[, "sets": "all" | [<id from saw>, ...]]}
 *   sets, for a festival: the artists you saw too, added to your concerts. Without it you just join.
 */
require __DIR__ . '/../lib/bootstrap.php';
require __DIR__ . '/../lib/events.php';
require __DIR__ . '/../lib/stubs.php';
require __DIR__ . '/../lib/festival-sets.php';
require __DIR__ . '/../lib/push.php';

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
    $stmt = db()->prepare('SELECT id, stub_id, visibility FROM concerts WHERE user_id = ? AND LOWER(artist) = LOWER(?) AND date = ? ORDER BY stub_id IS NULL DESC, id LIMIT 1');
    $stmt->execute([$userId, $concert['artist'], $concert['date']]);
    return $stmt->fetch() ?: null;
}

if ($method === 'GET') {
    $stmt = db()->prepare(
        "SELECT i.id, i.stub_id, i.concert_id, i.from_user, i.created_at, u.username, u.fname, u.lname, u.photo
           FROM stub_invites i JOIN users u ON u.id = i.from_user
          WHERE i.to_user = ? AND i.status = 'pending' ORDER BY i.id DESC"
    );
    $stmt->execute([$userId]);
    $out = [];
    foreach ($stmt->fetchAll() as $invite) {
        $concert = invite_concert($invite);
        $festival = $concert ? null : stub_festival((int) $invite['stub_id'], (int) $invite['from_user']);
        $concert ??= $festival;
        if (!$concert) {
            continue; // everyone left the stub
        }
        $copy = $festival ? my_festival_copy($festival, $userId) : my_copy($concert, $userId);
        $out[] = [
            'id' => (int) $invite['id'],
            'from' => person($invite),
            'created_at' => utc_iso($invite['created_at']),
            'concert' => array_intersect_key($concert, array_flip(['artist', 'shared_with', 'date', 'location', 'cover_img'])),
            'members' => array_map('person', stub_members((int) $invite['stub_id'], $userId)),
            'have_it' => $copy !== null,
            'opens_yours' => $copy !== null && $copy['stub_id'] === null && ($copy['visibility'] ?? '') === 'private', // it's "Only me": accepting makes it friends only
        ] + ($festival ? ['festival' => ['end_date' => $festival['end_date'], 'saw' => festival_artists((int) $festival['id'], $userId)]] : []);
    }
    respond($out);
}

$id = query_id();
$action = json_body()['action'] ?? '';
if (!in_array($action, ['accept', 'decline'], true)) {
    respond(['status' => 0, 'message' => 'action must be accept or decline'], 422);
}
$stmt = db()->prepare("SELECT id, stub_id, concert_id, from_user FROM stub_invites WHERE id = ? AND to_user = ? AND status = 'pending'");
$stmt->execute([$id, $userId]);
$invite = $stmt->fetch();
if (!$invite) {
    respond(['status' => 0, 'message' => 'Invite not found'], 404);
}
$stubId = (int) $invite['stub_id'];

if ($action === 'decline') {
    db()->prepare("UPDATE stub_invites SET status = 'declined', responded_at = UTC_TIMESTAMP() WHERE id = ?")->execute([$id]);
    respond(['status' => 1, 'message' => 'Invite declined']);
}

$concert = invite_concert($invite);
$festival = $concert ? null : stub_festival($stubId, (int) $invite['from_user']);
if ($festival) {
    join_festival($festival, $stubId, $userId, (int) $invite['from_user'], json_body_raw()['sets'] ?? []);
}
if (!$concert) {
    db()->prepare("UPDATE stub_invites SET status = 'cancelled', responded_at = UTC_TIMESTAMP() WHERE id = ?")->execute([$id]);
    respond(['status' => 0, 'message' => 'Everyone on this stub has removed it.'], 410);
}

$pdo = db();
$pdo->beginTransaction();
$copy = my_copy($concert, $userId);
if ($copy && (int) $copy['stub_id'] === $stubId) {
    $concertId = (int) $copy['id']; // already on it
} elseif ($copy && $copy['stub_id'] === null) {
    // a shared show can't be "Only me"
    $pdo->prepare("UPDATE concerts SET stub_id = ?, visibility = IF(visibility = 'private', 'friends', visibility) WHERE id = ? AND user_id = ?")->execute([$stubId, $copy['id'], $userId]);
    $concertId = (int) $copy['id'];
} else {
    $pdo->prepare('INSERT INTO concerts (artist, shared_with, date, location, cover_img, stub_id, user_id) VALUES (?, ?, ?, ?, ?, ?, ?)')
        ->execute([$concert['artist'], $concert['shared_with'], $concert['date'], $concert['location'], $concert['cover_img'], $stubId, $userId]);
    $concertId = (int) $pdo->lastInsertId();
}
// any other invites to the same stub are answered too
$pdo->prepare("UPDATE stub_invites SET status = 'accepted', responded_at = UTC_TIMESTAMP() WHERE to_user = ? AND stub_id = ? AND status = 'pending'")
    ->execute([$userId, $stubId]);
$pdo->commit();
push_joined($stubId, (int) $invite['from_user'], $userId);
respond(['status' => 1, 'message' => 'Added to your shows', 'concert_id' => $concertId, 'linked' => $copy !== null]);

/** Accepts an invite to a festival: yours if you have it already, or a copy, with the artists you saw too. */
function join_festival(array $festival, int $stubId, int $userId, int $from, mixed $picks): never
{
    $saw = festival_artists((int) $festival['id'], $userId);
    if ($picks !== 'all') {
        $picks = is_array($picks) ? $picks : [];
        $saw = array_filter($saw, fn ($s) => in_array($s['id'], $picks, true));
    }
    $pdo = db();
    $pdo->beginTransaction();
    try {
        $copy = my_festival_copy($festival, $userId);
        $own = $copy && $copy['stub_id'] !== null ? (int) $copy['stub_id'] : null;
        if ($own !== null && $own !== $stubId) {
            if (count(stub_members($own, $userId)) === 1) {
                merge_stub($own, $stubId); // only you were on it: your photos come along
            } else {
                $copy = null; // shared with other people already
            }
        }
        if ($copy) {
            $id = (int) $copy['id'];
            // yours may be a day ticket, and you've now said you saw someone on another day
            $dates = array_column($saw, 'date');
            $pdo->prepare('UPDATE festivals SET stub_id = ?, start_date = ?, end_date = ? WHERE id = ?')
                ->execute([$stubId, min([$copy['start_date'], ...$dates]), max([$copy['end_date'], ...$dates]), $id]);
        } else {
            $pdo->prepare('INSERT INTO festivals (festival, start_date, end_date, location, cover_img, stub_id, user_id) VALUES (?, ?, ?, ?, ?, ?, ?)')
                ->execute([$festival['artist'], $festival['date'], $festival['end_date'], $festival['location'], $festival['cover_img'], $stubId, $userId]);
            $id = (int) $pdo->lastInsertId();
        }
        add_festival_sets($id, $userId, array_map(fn ($s) => $s + ['location' => $festival['location']], $saw));
        share_festival_concerts($stubId);
        $pdo->prepare("UPDATE stub_invites SET status = 'accepted', responded_at = UTC_TIMESTAMP() WHERE to_user = ? AND stub_id = ? AND status = 'pending'")
            ->execute([$userId, $stubId]);
        $pdo->commit();
    } catch (Throwable $e) {
        $pdo->rollBack();
        throw $e;
    }
    push_joined($stubId, $from, $userId);
    respond(['status' => 1, 'message' => 'Added to your festivals', 'festival_id' => $id, 'linked' => $copy !== null]);
}
