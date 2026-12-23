<?php
/**
 * The artists you saw at one of your festivals. Each is a concert of yours like any other (concerts.festival_id
 * says it was at this festival), so it's on your home page and can be rated, shared and so on.
 *   GET  ?id=<festival> → {"sets": [{id: <concert>, artist, date, stage, cover_img, rating}]}, in festival order
 *   POST ?id=<festival> {"add": [{artist, date[, stage, cover_img]}], "remove": [<concert id>, ...]} → answers like GET
 * Adding one you already have for that day (added by hand or imported) links that concert instead of making
 * another. If the festival is shared, artists others on it saw too become shared concerts. Removing one deletes its concert, with your rating and the rest, so ask people first.
 */
require __DIR__ . '/../../lib/bootstrap.php';
require __DIR__ . '/../../lib/events.php';
require __DIR__ . '/../../lib/stubs.php';
require __DIR__ . '/../../lib/media.php';
require __DIR__ . '/../../lib/festival-sets.php';

$method = method('GET', 'POST');
$userId = require_user();
$id = query_id();
$stmt = db()->prepare('SELECT start_date, end_date, location, stub_id FROM festivals WHERE id = ? AND user_id = ?');
$stmt->execute([$id, $userId]);
$festival = $stmt->fetch();
if (!$festival) {
    respond(['status' => 0, 'message' => 'Festival not found'], 404);
}

if ($method === 'POST') {
    $body = json_body_raw();
    $add = $body['add'] ?? [];
    $remove = $body['remove'] ?? [];
    if (!is_array($add) || !is_array($remove) || count($add) + count($remove) > FESTIVAL_SETS_MAX) {
        respond(['status' => 0, 'message' => 'add and remove must be lists, of up to ' . FESTIVAL_SETS_MAX . ' in all.'], 422);
    }
    $new = [];
    foreach ($add as $s) {
        $text = fn (string $field) => is_array($s) && is_string($s[$field] ?? null) ? trim($s[$field]) : '';
        [$v, $errors] = concert_input(['artist' => $text('artist'), 'date' => $text('date'), 'location' => $festival['location'], 'cover_img' => $text('cover_img')]);
        if (!$errors && ($v['date'] < $festival['start_date'] || $v['date'] > $festival['end_date'])) {
            $errors[] = 'The date must be one of the festival’s days.';
        }
        if ($errors) {
            respond(['status' => 0, 'message' => implode(' ', $errors)], 422);
        }
        $new[$v['date'] . band_key($v['artist'])] ??= $v + ['stage' => mb_substr($text('stage'), 0, 200)];
    }
    $pdo = db();
    $pdo->beginTransaction();
    try {
        $pdo->prepare('SELECT id FROM festivals WHERE id = ? FOR UPDATE')->execute([$id]); // a double tap waits here
        $mine = $pdo->prepare('SELECT id FROM concerts WHERE id = ? AND user_id = ? AND festival_id = ?');
        foreach ($remove as $concertId) {
            $mine->execute([is_int($concertId) ? $concertId : 0, $userId, $id]);
            if ($mine->fetchColumn()) {
                delete_concert($concertId, $userId);
            }
        }
        add_festival_sets($id, $userId, $new);
        if ($festival['stub_id'] !== null) {
            share_festival_concerts((int) $festival['stub_id']);
        }
        $pdo->commit();
    } catch (Throwable $e) {
        $pdo->rollBack();
        throw $e;
    }
}
$stmt = db()->prepare('SELECT id, artist, date, stage, cover_img, rating FROM concerts WHERE festival_id = ? AND user_id = ? ORDER BY date, id');
$stmt->execute([$id, $userId]);
respond(['sets' => array_map(fn ($s) => ['rating' => $s['rating'] === null ? null : (float) $s['rating']] + $s, $stmt->fetchAll())]);
