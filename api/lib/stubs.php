<?php
/**
 * Shared stubs: friends who went to the same concert. Each person keeps their own concert row (with
 * their own rating); the rows of everyone on a stub share a stub_id. Comments, photos and videos belong to the stub.
 *
 * A festival has a stub in the same way (festivals.stub_id). Whatever takes ?id=<concert> for a stub also
 * takes ?festival=<festival>. A stub has either concerts or festivals on it, never both.
 */

require_once __DIR__ . '/friends.php';
require_once __DIR__ . '/likes.php';

/** The user's own concert, or a 404. */
function my_concert(int $concertId, int $userId): array
{
    $stmt = db()->prepare('SELECT id, artist, shared_with, date, location, cover_img, rating, rating_note, visibility, stub_id FROM concerts WHERE id = ? AND user_id = ?');
    $stmt->execute([$concertId, $userId]);
    $concert = $stmt->fetch();
    if (!$concert) {
        respond(['status' => 0, 'message' => 'Concert not found'], 404);
    }
    return $concert;
}

/** The user's own festival, shaped like a concert ("artist" is its name) with kind and end_date, or a 404. */
function my_festival(int $festivalId, int $userId): array
{
    $stmt = db()->prepare('SELECT ' . FESTIVAL_AS_CONCERT . ', stub_id FROM festivals WHERE id = ? AND user_id = ?');
    $stmt->execute([$festivalId, $userId]);
    $festival = $stmt->fetch();
    if (!$festival) {
        respond(['status' => 0, 'message' => 'Festival not found'], 404);
    }
    return $festival;
}

const FESTIVAL_AS_CONCERT = "id, 'festival' AS kind, festival AS artist, '' AS shared_with, start_date AS date, end_date, location, cover_img, NULL AS rating, '' AS rating_note";

/** The concert (?id=) or festival (?festival=) of yours a request is about, or a 404. */
function my_event(int $userId): array
{
    return isset($_GET['festival']) ? my_festival(query_int('festival'), $userId) : my_concert(query_id(), $userId);
}

/** The same from a body with concert_id or festival_id; null if it has neither. */
function my_event_in(array $in, int $userId): ?array
{
    if (isset($in['festival_id'])) {
        return my_festival((int) $in['festival_id'], $userId);
    }
    return isset($in['concert_id']) ? my_concert((int) $in['concert_id'], $userId) : null;
}

/** The festival a stub is for, shaped like a concert: $userId's, or anyone's still on it. Null if it isn't a festival's. */
function stub_festival(int $stubId, int $userId): ?array
{
    $stmt = db()->prepare('SELECT ' . FESTIVAL_AS_CONCERT . ' FROM festivals WHERE stub_id = ? ORDER BY (user_id = ?) DESC, id LIMIT 1');
    $stmt->execute([$stubId, $userId]);
    return $stmt->fetch() ?: null;
}

/**
 * Everyone on a stub, oldest member first, with their rating of the show and favourite song. For a festival, "saw" is their artists.
 * People on a stub always see who's on it, but a rating that $viewer may not see is left out, with rating_hidden.
 */
function stub_members(int $stubId, int $viewer): array
{
    $stmt = db()->prepare(
        'SELECT u.id AS user_id, u.username, u.fname, u.lname, u.photo, c.rating, c.rating_note, c.favourite_song, c.visibility, c.held
           FROM concerts c JOIN users u ON u.id = c.user_id
          WHERE c.stub_id = ? ORDER BY c.id'
    );
    $stmt->execute([$stubId]);
    $members = $stmt->fetchAll() ?: festival_members($stubId, $viewer);
    return array_map(function (array $m) use ($viewer): array {
        $m['rating'] = $m['rating'] === null ? null : (float) $m['rating'];
        $m['rating_hidden'] = !may_see($m['visibility'] ?? 'public', (int) $m['user_id'], $viewer) || (!empty($m['held']) && (int) $m['user_id'] !== $viewer);
        if ($m['rating_hidden']) {
            $m['rating'] = null;
            $m['rating_note'] = '';
            $m['favourite_song'] = '';
        }
        unset($m['visibility'], $m['held']);
        return $m;
    }, $members);
}

/** Whether $viewer may see something of $owner's with this visibility. */
function may_see(string $visibility, int $owner, int $viewer): bool
{
    if ($owner !== $viewer && is_blocked($viewer, $owner)) {
        return false;
    }
    return $visibility === 'public' || $owner === $viewer || ($visibility === 'friends' && are_friends($owner, $viewer));
}

function festival_members(int $stubId, int $viewer): array
{
    $stmt = db()->prepare(
        "SELECT u.id AS user_id, u.username, u.fname, u.lname, u.photo, NULL AS rating, '' AS rating_note, f.id AS festival_id
           FROM festivals f JOIN users u ON u.id = f.user_id
          WHERE f.stub_id = ? ORDER BY f.id"
    );
    $stmt->execute([$stubId]);
    return array_map(fn ($m) => $m + ['saw' => festival_artists((int) $m['festival_id'], $viewer)], $stmt->fetchAll());
}

/** The artists someone saw at their festival, as far as $viewer may know: [{id: their concert, artist, date, stage, cover_img}] */
function festival_artists(int $festivalId, int $viewer): array
{
    $stmt = db()->prepare('SELECT id, artist, date, stage, cover_img, visibility, user_id FROM concerts WHERE festival_id = ? ORDER BY date, id');
    $stmt->execute([$festivalId]);
    $seen = array_filter($stmt->fetchAll(), fn ($c) => may_see($c['visibility'], (int) $c['user_id'], $viewer));
    return array_values(array_map(fn ($c) => array_diff_key($c, ['visibility' => 1, 'user_id' => 1]), $seen));
}

function is_on_stub(int $stubId, int $userId): bool
{
    $stmt = db()->prepare('SELECT 1 FROM concerts WHERE stub_id = ? AND user_id = ? UNION SELECT 1 FROM festivals WHERE stub_id = ? AND user_id = ?');
    $stmt->execute([$stubId, $userId, $stubId, $userId]);
    return (bool) $stmt->fetchColumn();
}

/** Answers 409 for a concert only its owner may see: it can't be shared until they change that. */
function refuse_private(?array $concert): void
{
    if (($concert['visibility'] ?? '') === 'private') {
        respond(['status' => 0, 'message' => 'This show is set to “Only me”. Change who can see it first, then add friends.'], 409);
    }
}

/** The concert's (or festival's) stub, made now if it hasn't been shared before. */
function ensure_stub(array $concert, int $userId): int
{
    if ($concert['stub_id']) {
        return (int) $concert['stub_id'];
    }
    db()->prepare('INSERT INTO stubs (created_by) VALUES (?)')->execute([$userId]);
    $stubId = (int) db()->lastInsertId();
    $table = ($concert['kind'] ?? '') === 'festival' ? 'festivals' : 'concerts';
    db()->prepare("UPDATE $table SET stub_id = ? WHERE id = ? AND user_id = ?")->execute([$stubId, $concert['id'], $userId]);
    return $stubId;
}

/** Now, in UTC, for created_at columns (so times don't depend on the server's time zone). */
function utc_now(): string
{
    return gmdate('Y-m-d H:i:s');
}

/** A created_at value (UTC) as ISO 8601 for the app. */
function utc_iso(string $value): string
{
    return gmdate('Y-m-d\TH:i:s\Z', strtotime($value . ' UTC'));
}

/** Public bits of a person, for lists. */
function person(array $row): array
{
    return ['username' => $row['username'], 'fname' => $row['fname'], 'lname' => $row['lname'], 'photo' => (string) ($row['photo'] ?? '')];
}

/**
 * Adds "friends" (the other people on each concert's stub) to concert rows, with one query. $table 'festivals' for those.
 */
function with_friends(array $concerts, int $userId, string $table = 'concerts'): array
{
    $stubIds = array_values(array_unique(array_filter(array_map(fn ($c) => $c['stub_id'] ?? null, $concerts))));
    $byStub = [];
    if ($stubIds) {
        $marks = implode(',', array_fill(0, count($stubIds), '?'));
        $stmt = db()->prepare(
            "SELECT c.stub_id, u.username, u.fname, u.lname, u.photo
               FROM $table c JOIN users u ON u.id = c.user_id
              WHERE c.stub_id IN ($marks) AND c.user_id <> ? ORDER BY c.id"
        );
        $stmt->execute([...$stubIds, $userId]);
        foreach ($stmt->fetchAll() as $row) {
            $byStub[$row['stub_id']][] = person($row);
        }
    }
    return array_map(function (array $c) use ($byStub): array {
        $c['friends'] = $c['stub_id'] ? ($byStub[$c['stub_id']] ?? []) : [];
        return $c;
    }, $concerts);
}

/** When the last person leaves a stub, its comments, photos, videos and open invites go too. */
function tidy_stub(?int $stubId): void
{
    if (!$stubId) {
        return;
    }
    $stmt = db()->prepare('SELECT 1 FROM concerts WHERE stub_id = ? UNION SELECT 1 FROM festivals WHERE stub_id = ?');
    $stmt->execute([$stubId, $stubId]);
    if ($stmt->fetchColumn()) {
        return;
    }
    drop_likes('stub_comment', 'SELECT id FROM stub_comments WHERE stub_id = ?', [$stubId]);
    db()->prepare('DELETE FROM stub_comments WHERE stub_id = ?')->execute([$stubId]);
    media_delete_where('stub_id = ?', [$stubId]); // lib/media.php: load it wherever a stub can empty
    db()->prepare("UPDATE stub_invites SET status = 'cancelled', responded_at = UTC_TIMESTAMP() WHERE stub_id = ? AND status = 'pending'")->execute([$stubId]);
    db()->prepare('DELETE FROM stubs WHERE id = ?')->execute([$stubId]);
}

/**
 * Deletes a user's concert; false if it isn't theirs. This takes them off its stub (the last one off removes
 * the stub's comments too) and its rating out of the feed, with the comments on it. Needs lib/media.php.
 */
function delete_concert(int $concertId, int $userId): bool
{
    $stmt = db()->prepare('SELECT stub_id FROM concerts WHERE id = ? AND user_id = ?');
    $stmt->execute([$concertId, $userId]);
    $stubId = $stmt->fetchColumn();
    if ($stubId === false) {
        return false;
    }
    db()->prepare('DELETE FROM concerts WHERE id = ? AND user_id = ?')->execute([$concertId, $userId]);
    drop_likes('rating', '?', [$concertId]);
    drop_likes('comment', 'SELECT id FROM rating_comments WHERE concert_id = ?', [$concertId]);
    db()->prepare('DELETE FROM rating_comments WHERE concert_id = ?')->execute([$concertId]);
    tidy_stub($stubId === null ? null : (int) $stubId);
    return true;
}
