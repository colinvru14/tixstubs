<?php
require __DIR__ . '/../lib/bootstrap.php';
require __DIR__ . '/../lib/events.php';
require __DIR__ . '/../lib/stubs.php';
require __DIR__ . '/../lib/bands.php';
require __DIR__ . '/../lib/push.php';

$method = method('GET', 'POST');
$userId = require_user();

if ($method === 'GET') {
    $stmt = db()->prepare('SELECT ' . CONCERT_COLUMNS . ' FROM concerts WHERE user_id = ? ORDER BY date');
    $stmt->execute([$userId]);
    respond(with_friends(array_map('concert_out', $stmt->fetchAll()), $userId));
}

// POST: add a concert, optionally with a rating ("rating": 0-5 in halves, "rating_note", "favourite_song")
// and who can see it ("visibility": public, friends or private)
[$v, $errors] = concert_input(json_body());
$raw = json_body_raw();
[$rating, $note, $ratingErrors] = rating_input(['rating' => $raw['rating'] ?? null, 'note' => $raw['rating_note'] ?? '']);
[$song, $songErrors] = song_input($raw['favourite_song'] ?? '', $rating);
$visibility = visibility_input($raw['visibility'] ?? null);
$errors = array_merge($errors, $ratingErrors, $songErrors);
if ($errors) {
    respond(['status' => 0, 'message' => implode(' ', $errors)], 422);
}
db()->prepare('INSERT INTO concerts (artist, artist_key, shared_with, date, location, cover_img, rating, rating_note, favourite_song, rated_at, visibility, user_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    ->execute([
        $v['artist'], band_key($v['artist']), $v['shared_with'], $v['date'], $v['location'], $v['cover_img'],
        $rating === null ? null : number_format($rating, 1, '.', ''), $note, $song, $rating === null ? null : utc_now(), $visibility, $userId,
    ]);
$id = (int) db()->lastInsertId();
if ($rating !== null) {
    push_rated($id, $userId);
}
respond(['status' => 1, 'message' => 'Concert added', 'id' => $id], 201);
