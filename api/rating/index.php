<?php
/**
 * POST ?id=<concert id> {"rating": 4.5, "note": "...", "favourite_song": "..."} → saves the user's rating
 * of their concert. The rating is 0 to 5 in half stars; {"rating": null} clears it (and the note and
 * song). Without favourite_song, the song stays as it is.
 */
require __DIR__ . '/../lib/bootstrap.php';
require __DIR__ . '/../lib/events.php';
require __DIR__ . '/../lib/stubs.php';
require __DIR__ . '/../lib/push.php';

method('POST');
$userId = require_user();
$id = query_id();

$in = json_body_raw();
[$rating, $note, $errors] = rating_input($in);
[$song, $songErrors] = song_input($in['favourite_song'] ?? '', $rating);
$errors = array_merge($errors, $songErrors);
if ($errors) {
    respond(['status' => 0, 'message' => implode(' ', $errors)], 422);
}

$stmt = db()->prepare('SELECT rating, rating_note, favourite_song, rated_at FROM concerts WHERE id = ? AND user_id = ?');
$stmt->execute([$id, $userId]);
$before = $stmt->fetch();
if ($before === false) {
    respond(['status' => 0, 'message' => 'Concert not found'], 404);
}
if ($rating !== null && !array_key_exists('favourite_song', $in)) {
    $song = $before['favourite_song'];
}
// rated_at puts the rating at the top of feeds, so it only moves when something changed
$changed = $before['rating'] === null || (float) $before['rating'] !== (float) $rating || $before['rating_note'] !== $note
    || $before['favourite_song'] !== $song;
$ratedAt = $rating === null ? null : ($changed ? utc_now() : $before['rated_at']);
db()->prepare('UPDATE concerts SET rating = ?, rating_note = ?, favourite_song = ?, rated_at = ? WHERE id = ? AND user_id = ?')
    ->execute([$rating === null ? null : number_format($rating, 1, '.', ''), $note, $song, $ratedAt, $id, $userId]);
if ($rating !== null && $before['rating'] === null) {
    push_rated($id, $userId);
}
respond(['status' => 1, 'message' => $rating === null ? 'Rating cleared' : 'Rating saved', 'rating' => $rating, 'note' => $note, 'favourite_song' => $song]);
