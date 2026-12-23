<?php
/**
 * POST {"events": [{"title": ..., "date": "YYYY-MM-DD", "venue": ..., "city": ...}, ...]}   (up to 10 per request)
 *   → {"status": 1, "events": [{kind, name, date, end_date, location, cover_img, thumb, shared_with, duplicate}, ...]}
 *
 * A co-headlined show comes back as one concert per headliner (shared_with names the others), so
 * there can be more events out than in.
 *
 * Looks up rows read from a Ticketmaster "My Tickets → Past Events" or StubHub "Orders" page (the app
 * reads the PDF or the pasted page text in the browser and sends only these fields; city is optional,
 * StubHub gives it and Ticketmaster rows get it looked up). kind is concert, festival, sport
 * or other. Nothing is saved: the app shows a checklist (without the sports) and adds the chosen ones through concerts/ and
 * festivals/.
 */
require __DIR__ . '/../lib/bootstrap.php';
require __DIR__ . '/../lib/orders.php';

const IMPORT_BATCH = 10;

method('POST');
$userId = require_user();

$rows = json_body_raw()['events'] ?? null;
if (!is_array($rows) || !$rows || count($rows) > IMPORT_BATCH || !array_is_list($rows)) {
    respond(['status' => 0, 'message' => 'Send between 1 and ' . IMPORT_BATCH . ' events.'], 422);
}
foreach ($rows as $row) {
    $ok = is_array($row) && is_string($row['title'] ?? null) && is_string($row['date'] ?? null)
        && is_string($row['venue'] ?? '') && is_string($row['city'] ?? '') && valid_date($row['date'])
        && $row['title'] !== '' && mb_strlen($row['title']) <= 300 && mb_strlen($row['venue'] ?? '') <= 200
        && mb_strlen($row['city'] ?? '') <= 100;
    if (!$ok) {
        respond(['status' => 0, 'message' => 'Each event needs a title, a date (YYYY-MM-DD) and optionally a venue.'], 422);
    }
}

$key = config('crowdnote', 'ticketmaster_key');
$concertExists = db()->prepare('SELECT 1 FROM concerts WHERE user_id = ? AND date = ? AND LOWER(artist) = LOWER(?) LIMIT 1');
// A festival counts as added when one with the same first word starts that day ("OSHEAGA 2026" from
// Ticketmaster and "Osheaga 2026" typed in by hand are the same festival).
$festivalExists = db()->prepare("SELECT 1 FROM festivals WHERE user_id = ? AND start_date = ? AND (LOWER(festival) = LOWER(?) OR LOWER(festival) LIKE CONCAT(LOWER(?), '%')) LIMIT 1");

$events = [];
foreach ($rows as $row) {
    foreach (tm_order_to_events($row['title'], $row['date'], trim($row['venue'] ?? ''), $key, trim($row['city'] ?? '')) as $e) {
        if ($e['kind'] === 'festival') {
            $firstWord = tm_slug_words($e['name'])[0] ?? $e['name'];
            $festivalExists->execute([$userId, $e['date'], $e['name'], $firstWord]);
            $stmt = $festivalExists;
        } else {
            $concertExists->execute([$userId, $e['date'], $e['name']]);
            $stmt = $concertExists;
        }
        $e['duplicate'] = (bool) $stmt->fetchColumn();
        $events[] = $e;
    }
}
respond(['status' => 1, 'events' => $events]);
