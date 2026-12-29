<?php
/**
 * Pages for single shows (see lib/show-pages.php). A page itself is festival-page/?id=.
 * GET                    → {shows: [{id, name, location, start_date, cover_img, going, price}]}: the coming ones whose prices you're tracking;
 *                          price: {amount, fees: whether it includes them, currency, seller, by, url}, if it was looked up in the last day, or null
 *     ?concert=<yours>   → {id}: its page. 404 if it was at a festival, which has a page of its own
 *     ?artist=<name>     → {shows: [{event, name, date, location, cover_img}], available}: coming ones on Ticketmaster
 * POST {event: <Ticketmaster's id>, artist} → {id}: that show's page, for one you haven't added
 */
require __DIR__ . '/../lib/bootstrap.php';
require __DIR__ . '/../lib/show-pages.php';

$method = method('GET', 'POST');
$userId = require_user();

if ($method === 'POST') {
    $in = json_body();
    $event = (string) ($in['event'] ?? '');
    if (!preg_match('/^[A-Za-z0-9_-]{4,60}$/', $event)) {
        respond(['status' => 0, 'message' => 'Which show?'], 422);
    }
    if (take_attempt('show-page', (string) $userId, 60, 3600) === null) {
        respond(['status' => 0, 'message' => 'That’s a lot at once. Try again later.'], 429);
    }
    $found = ticketmaster_ask("events/$event");
    $show = $found ? ticketmaster_show($found, (string) ($in['artist'] ?? '')) : null;
    if (!$show) {
        respond(['status' => 0, 'message' => 'Couldn’t find that show just now. Please try again.'], 404);
    }
    unset($show['event']);
    $id = fill_show_pages(band_key($show['name']), $show['date'], $show);
    $id ? respond(['status' => 1, 'id' => $id]) : respond(['status' => 0, 'message' => 'Couldn’t open that show just now. Please try again.'], 503);
}

if (isset($_GET['concert'])) {
    $id = show_page_of(query_int('concert'), $userId);
    $id ? respond(['id' => $id]) : respond(['status' => 0, 'message' => 'That show doesn’t have a page.'], 404);
}

if (isset($_GET['artist'])) {
    $artist = is_string($_GET['artist']) ? trim($_GET['artist']) : '';
    if ($artist === '' || mb_strlen($artist) > 200) {
        respond(['status' => 0, 'message' => 'Which band?'], 422);
    }
    session_write_close();
    $shows = coming_shows($artist);
    respond(['shows' => $shows ?? [], 'available' => $shows !== null]);
}

$stmt = db()->prepare("SELECT p.id, p.prices FROM show_watches w JOIN festival_pages p ON p.id = w.page_id WHERE w.user_id = ? AND p.date >= ? ORDER BY p.date, p.id");
$stmt->execute([$userId, gmdate('Y-m-d')]);
$rows = array_column($stmt->fetchAll(), 'prices', 'id');
$facts = festival_page_facts(array_keys($rows), $userId);
$shows = [];
foreach ($rows as $id => $prices) {
    $page = $facts[$id] ?? null;
    if (!$page || !$page['open'] || $page['mine']) { // yours is with your shows already
        continue;
    }
    $prices = json_decode((string) $prices, true);
    $s = ($prices['at'] ?? 0) > time() - 86400 ? $prices['sources'][0] ?? null : null;
    $shows[] = array_intersect_key($page, array_flip(['id', 'name', 'location', 'start_date', 'cover_img', 'going'])) + [
        'price' => $s ? ['amount' => $s['with_fees'] ?? $s['price'], 'fees' => $s['with_fees'] !== null, 'currency' => $s['currency'], 'seller' => $s['name'], 'by' => $s['by'], 'url' => $s['url']] : null,
    ];
}
respond(['shows' => $shows]);
