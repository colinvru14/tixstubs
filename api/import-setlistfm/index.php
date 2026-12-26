<?php
/**
 * POST {"username": "<setlist.fm username, or a link to their page there>"[, "page": 1]}
 *   → {"status": 1, "username", "url": their page, "page", "pages", "total", "events": [{kind: "concert", name, date, end_date,
 *      location, cover_img, thumb, shared_with: [], duplicate, url: the setlist's page}]}
 *
 * The shows someone marked "I was there" on setlist.fm, a page at a time. Anyone can see those lists there, so no
 * login is needed. A beta for now: only for people listed in the config (see lib/beta.php). As with import-orders/, nothing is saved: the app shows a checklist, with links back to
 * setlist.fm as its terms ask, and adds the chosen ones through concerts/.
 */
require __DIR__ . '/../lib/bootstrap.php';
require __DIR__ . '/../lib/bands.php';
require __DIR__ . '/../lib/beta.php';
require __DIR__ . '/../lib/limits.php';

const SETLISTFM_PAGES_PER_DAY = 100; // for one person: the whole site shares setlist.fm's daily limit

method('POST');
$userId = require_user();
$stmt = db()->prepare('SELECT username FROM users WHERE id = ?');
$stmt->execute([$userId]);
if (!has_beta('setlistfm_import', (string) $stmt->fetchColumn())) {
    respond(['status' => 0, 'message' => 'Importing from setlist.fm isn’t open to everyone yet.'], 403);
}
$in = json_body();
$name = $in['username'] ?? '';
if (preg_match('#setlist\.fm/user/([^/?\#\s]+)#i', $name, $m)) {
    $name = rawurldecode($m[1]);
}
$name = ltrim(trim($name), '@');
$page = (int) ($in['page'] ?? 1);
if ($name === '' || mb_strlen($name) > 60 || preg_match('#[/\\\\?\#\p{C}]#u', $name) || in_array($name, ['.', '..'], true) || $page < 1 || $page > 500) {
    respond(['status' => 0, 'message' => 'Type your setlist.fm username, or paste the link to your page there.'], 422);
}
if (!config('crowdnote', 'setlistfm_key')) {
    respond(['status' => 0, 'message' => 'Importing from setlist.fm isn’t set up yet.'], 503);
}
if (take_attempt('setlistfm', (string) $userId, SETLISTFM_PAGES_PER_DAY, 86400) === null) {
    respond(['status' => 0, 'message' => 'That’s a lot of imports for one day. Try again tomorrow.'], 429);
}

$path = 'user/' . rawurlencode($name) . '/attended';
$data = setlistfm($path, ['p' => $page], $code, $error);
if ($code === 429) { // it allows two a second, for everyone here together
    sleep(1);
    $data = setlistfm($path, ['p' => $page], $code, $error);
}
$result = ['status' => 1, 'username' => $name, 'url' => 'https://www.setlist.fm/user/' . rawurlencode($name), 'page' => $page];
if ($code === 404) {
    // "Name not found" is someone it doesn't know; only "not found" is a page with no shows
    if (trim(strtolower((string) ($error['message'] ?? ''))) !== 'not found') {
        respond(['status' => 0, 'message' => "setlist.fm doesn’t know anyone called “{$name}”. Check the spelling on your page there."], 404);
    }
    respond($result + ['pages' => $page - 1, 'total' => 0, 'events' => []]);
}
if ($data === null) {
    respond(['status' => 0, 'message' => 'setlist.fm didn’t answer just now. Please try again in a few minutes.'], 503);
}

fill_band_keys();
$exists = db()->prepare('SELECT 1 FROM concerts WHERE user_id = ? AND date = ? AND artist_key = ? LIMIT 1');
$known = db()->prepare("SELECT cover_img FROM concerts WHERE artist_key = ? AND cover_img LIKE 'https://s1.ticketm.net/%' ORDER BY id DESC LIMIT 1");
$photos = [];
$events = [];
foreach ($data['setlist'] ?? [] as $set) {
    $artist = mb_substr(trim((string) ($set['artist']['name'] ?? '')), 0, 200);
    $date = DateTime::createFromFormat('!d-m-Y', (string) ($set['eventDate'] ?? ''));
    $key = band_key($artist);
    if ($artist === '' || !$date || $key === '') {
        continue;
    }
    $date = $date->format('Y-m-d');
    $exists->execute([$userId, $date, $key]);
    $duplicate = (bool) $exists->fetchColumn();
    if (!isset($photos[$key]) && !$duplicate) {
        $known->execute([$key]); // the same artist photo Ticketmaster would give
        $photos[$key] = $known->fetchColumn() ?: (artist_image_url($artist) ?? '');
    }
    $url = (string) ($set['url'] ?? '');
    $events[] = [
        'kind' => 'concert',
        'name' => $artist,
        'date' => $date,
        'end_date' => $date,
        'location' => mb_substr(implode(', ', array_filter([trim((string) ($set['venue']['name'] ?? '')), trim((string) ($set['venue']['city']['name'] ?? ''))])), 0, 200),
        'cover_img' => $photos[$key] ?? '',
        'thumb' => $photos[$key] ?? '',
        'shared_with' => [],
        'duplicate' => $duplicate,
        'url' => str_starts_with($url, 'https://www.setlist.fm/') ? $url : $result['url'],
    ];
}
$total = (int) ($data['total'] ?? count($events));
respond($result + ['pages' => max(1, (int) ceil($total / max(1, (int) ($data['itemsPerPage'] ?? 20)))), 'total' => $total, 'events' => $events]);
