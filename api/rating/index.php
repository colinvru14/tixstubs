<?php
/**
 * POST ?id=<concert id> {"rating": 4.5, "note": "..."} → saves the user's rating of their concert.
 * The rating is 0 to 5 in half stars; {"rating": null} clears it (and the note).
 */
require __DIR__ . '/../lib/bootstrap.php';
require __DIR__ . '/../lib/events.php';
require __DIR__ . '/../lib/stubs.php';

method('POST');
$userId = require_user();
$id = query_id();

[$rating, $note, $errors] = rating_input(json_body_raw());
if ($errors) {
    respond(['status' => 0, 'message' => implode(' ', $errors)], 422);
}

$stmt = db()->prepare('SELECT rating, rating_note, rated_at FROM concerts WHERE id = ? AND user_id = ?');
$stmt->execute([$id, $userId]);
$before = $stmt->fetch();
if ($before === false) {
    respond(['status' => 0, 'message' => 'Concert not found'], 404);
}
// rated_at puts the rating at the top of friends' feeds, so it only moves when something changed
$changed = $before['rating'] === null || (float) $before['rating'] !== (float) $rating || $before['rating_note'] !== $note;
$ratedAt = $rating === null ? null : ($changed ? utc_now() : $before['rated_at']);
db()->prepare('UPDATE concerts SET rating = ?, rating_note = ?, rated_at = ? WHERE id = ? AND user_id = ?')
    ->execute([$rating === null ? null : number_format($rating, 1, '.', ''), $note, $ratedAt, $id, $userId]);
respond(['status' => 1, 'message' => $rating === null ? 'Rating cleared' : 'Rating saved', 'rating' => $rating, 'note' => $note]);
