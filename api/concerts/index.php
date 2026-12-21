<?php
require __DIR__ . '/../lib/bootstrap.php';
require __DIR__ . '/../lib/events.php';
require __DIR__ . '/../lib/stubs.php';

$method = method('GET', 'POST');
$userId = require_user();

if ($method === 'GET') {
    $stmt = db()->prepare('SELECT ' . CONCERT_COLUMNS . ' FROM concerts WHERE user_id = ? ORDER BY date');
    $stmt->execute([$userId]);
    respond(with_friends(array_map('concert_out', $stmt->fetchAll()), $userId));
}

// POST: add a concert, optionally with a rating ("rating": 0-5 in halves, "rating_note")
[$v, $errors] = concert_input(json_body());
$raw = json_body_raw();
[$rating, $note, $ratingErrors] = rating_input(['rating' => $raw['rating'] ?? null, 'note' => $raw['rating_note'] ?? '']);
$errors = array_merge($errors, $ratingErrors);
if ($errors) {
    respond(['status' => 0, 'message' => implode(' ', $errors)], 422);
}
db()->prepare('INSERT INTO concerts (artist, shared_with, date, location, cover_img, rating, rating_note, rated_at, user_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    ->execute([
        $v['artist'], $v['shared_with'], $v['date'], $v['location'], $v['cover_img'],
        $rating === null ? null : number_format($rating, 1, '.', ''), $note, $rating === null ? null : utc_now(), $userId,
    ]);
respond(['status' => 1, 'message' => 'Concert added', 'id' => (int) db()->lastInsertId()], 201);
