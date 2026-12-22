<?php
/**
 * Shared stubs: friends who went to the same concert. Each person keeps their own concert row (with
 * their own rating); the rows of everyone on a stub share a stub_id. Comments belong to the stub.
 */

/** The user's own concert, or a 404. */
function my_concert(int $concertId, int $userId): array
{
    $stmt = db()->prepare('SELECT id, artist, shared_with, date, location, cover_img, rating, rating_note, stub_id FROM concerts WHERE id = ? AND user_id = ?');
    $stmt->execute([$concertId, $userId]);
    $concert = $stmt->fetch();
    if (!$concert) {
        respond(['status' => 0, 'message' => 'Concert not found'], 404);
    }
    return $concert;
}

/** Everyone on a stub, oldest member first, with their rating of the show. */
function stub_members(int $stubId): array
{
    $stmt = db()->prepare(
        'SELECT u.id AS user_id, u.username, u.fname, u.lname, u.photo, c.rating, c.rating_note
           FROM concerts c JOIN users u ON u.id = c.user_id
          WHERE c.stub_id = ? ORDER BY c.id'
    );
    $stmt->execute([$stubId]);
    return array_map(function (array $m): array {
        $m['rating'] = $m['rating'] === null ? null : (float) $m['rating'];
        return $m;
    }, $stmt->fetchAll());
}

function is_on_stub(int $stubId, int $userId): bool
{
    $stmt = db()->prepare('SELECT 1 FROM concerts WHERE stub_id = ? AND user_id = ? LIMIT 1');
    $stmt->execute([$stubId, $userId]);
    return (bool) $stmt->fetchColumn();
}

/** The concert's stub, made now if it hasn't been shared before. */
function ensure_stub(array $concert, int $userId): int
{
    if ($concert['stub_id']) {
        return (int) $concert['stub_id'];
    }
    db()->prepare('INSERT INTO stubs (created_by) VALUES (?)')->execute([$userId]);
    $stubId = (int) db()->lastInsertId();
    db()->prepare('UPDATE concerts SET stub_id = ? WHERE id = ? AND user_id = ?')->execute([$stubId, $concert['id'], $userId]);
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
 * Adds "friends" (the other people on each concert's stub) to concert rows, with one query.
 */
function with_friends(array $concerts, int $userId): array
{
    $stubIds = array_values(array_unique(array_filter(array_map(fn ($c) => $c['stub_id'] ?? null, $concerts))));
    $byStub = [];
    if ($stubIds) {
        $marks = implode(',', array_fill(0, count($stubIds), '?'));
        $stmt = db()->prepare(
            "SELECT c.stub_id, u.username, u.fname, u.lname, u.photo
               FROM concerts c JOIN users u ON u.id = c.user_id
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
    $stmt = db()->prepare('SELECT 1 FROM concerts WHERE stub_id = ? LIMIT 1');
    $stmt->execute([$stubId]);
    if ($stmt->fetchColumn()) {
        return;
    }
    db()->prepare('DELETE FROM stub_comments WHERE stub_id = ?')->execute([$stubId]);
    media_delete_where('stub_id = ?', [$stubId]); // lib/media.php: load it wherever a stub can empty
    db()->prepare("UPDATE stub_invites SET status = 'cancelled', responded_at = NOW() WHERE stub_id = ? AND status = 'pending'")->execute([$stubId]);
    db()->prepare('DELETE FROM stubs WHERE id = ?')->execute([$stubId]);
}
