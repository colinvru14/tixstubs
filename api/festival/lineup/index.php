<?php
/**
 * GET ?id=<your festival>&date=YYYY-MM-DD (one of its days) → who played that day, from setlist.fm:
 *   {"artists": [{artist, stage, url, here}], "available": bool}
 * here: at the festival itself; false is someone else who played in town. available: false if setlist.fm
 * couldn't be asked. A day that hasn't happened has no artists. The first look at a big day takes a few seconds.
 */
require __DIR__ . '/../../lib/bootstrap.php';
require __DIR__ . '/../../lib/festival-sets.php';

method('GET');
$userId = require_user();
$stmt = db()->prepare('SELECT start_date, end_date, location FROM festivals WHERE id = ? AND user_id = ?');
$stmt->execute([query_id(), $userId]);
$festival = $stmt->fetch();
if (!$festival) {
    respond(['status' => 0, 'message' => 'Festival not found'], 404);
}
$date = (string) ($_GET['date'] ?? '');
if (!valid_date($date) || $date < $festival['start_date'] || $date > $festival['end_date']) {
    respond(['status' => 0, 'message' => 'That isn’t one of the festival’s days.'], 422);
}
session_write_close(); // so your other requests don't wait for this one
if ($date > gmdate('Y-m-d')) {
    respond(['artists' => [], 'available' => true]);
}
$sets = lineup_day($festival['location'], $date);
respond(['artists' => lineup_split($sets ?? [], $festival['location']), 'available' => $sets !== null]);
