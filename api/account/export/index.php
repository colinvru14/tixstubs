<?php
/**
 * GET → a .zip of everything you've put in CrowdNote: shows.csv for a spreadsheet, crowdnote.json with all of it, and
 * your photos and videos. Other people are only in it by name, as you see them in the app.
 */
require __DIR__ . '/../../lib/bootstrap.php';
require __DIR__ . '/../../lib/limits.php';
require __DIR__ . '/../../lib/stubs.php';
require __DIR__ . '/../../lib/photos.php';
require __DIR__ . '/../../lib/media.php';

const EXPORT_MEDIA_MAX = 1024 * 1024 * 1024; // bytes; the newest are left out of a bigger one, and listed

method('GET');
$userId = require_user();
if (take_attempt('export', (string) $userId, 5, 3600) === null) {
    respond(['status' => 0, 'message' => 'That’s a lot of downloads. Try again in an hour.'], 429);
}
$rows = function (string $sql, int $times = 1) use ($userId): array {
    $stmt = db()->prepare($sql);
    $stmt->execute(array_fill(0, $times, $userId));
    return $stmt->fetchAll();
};
$row = fn (string $sql) => $rows($sql)[0] ?? null;
$name = "CONCAT(u.fname, ' ', u.lname) AS name, u.username";

$account = $row('SELECT username, fname AS first_name, lname AS last_name, email, new_email AS email_waiting_to_be_confirmed, account_made AS joined, hide_unrated AS unrated_shows_hidden, photo FROM users WHERE id = ?');
if (!$account) {
    respond(['status' => 0, 'message' => 'Not logged in'], 401);
}
$photo = $account['photo'];
unset($account['photo']);
$concerts = $rows('SELECT c.id, c.artist, c.shared_with, c.date, c.location, c.stage, f.festival, c.rating, c.rating_note, c.favourite_song, c.rated_at, c.visibility, c.cover_img AS photo
    FROM concerts c LEFT JOIN festivals f ON f.id = c.festival_id WHERE c.user_id = ? ORDER BY c.date DESC, c.id');
$with = [];
foreach ($rows("SELECT c.id, $name FROM concerts c JOIN concerts o ON o.stub_id = c.stub_id AND o.user_id <> c.user_id JOIN users u ON u.id = o.user_id WHERE c.user_id = ? ORDER BY u.fname") as $friend) {
    $with[$friend['id']][] = $friend['name'];
}
foreach ($concerts as &$concert) {
    $concert['rating'] = $concert['rating'] === null ? null : (float) $concert['rating'];
    $concert['went_with'] = $with[$concert['id']] ?? [];
}
unset($concert);
$media = $rows("SELECT m.id, m.kind, m.file, m.created_at,
        COALESCE((SELECT c.artist FROM concerts c WHERE c.stub_id = m.stub_id AND c.user_id = m.user_id LIMIT 1), (SELECT f.festival FROM festivals f WHERE f.stub_id = m.stub_id AND f.user_id = m.user_id LIMIT 1), '') AS event
    FROM stub_media m WHERE m.user_id = ? AND m.status = 'ready' ORDER BY m.id");

$dir = media_dir();
$files = [];
$size = 0;
foreach ($media as &$item) {
    $path = "$dir/{$item['file']}";
    $bytes = $dir !== null && preg_match(MEDIA_FILE, $item['file']) && is_file($path) ? filesize($path) : null;
    $fits = $bytes !== null && $size + $bytes <= EXPORT_MEDIA_MAX;
    $item['file'] = $fits ? "{$item['kind']}s/{$item['id']}." . pathinfo($item['file'], PATHINFO_EXTENSION) : null;
    if ($fits) {
        $size += $bytes;
        $files[$item['file']] = $path;
    } else {
        $item['left_out'] = $bytes === null ? 'It couldn’t be found.' : 'This download was full. You can save it from the show itself.';
    }
    unset($item['id']);
}
unset($item);
if ($photo !== '' && avatar_dir() !== null && is_file(avatar_dir() . '/' . basename($photo))) {
    $files['profile-photo.' . pathinfo($photo, PATHINFO_EXTENSION)] = avatar_dir() . '/' . basename($photo);
}

$settings = fn (string $table) => array_diff_key($row("SELECT * FROM $table WHERE user_id = ?") ?? [], ['user_id' => 1]) ?: null; // null: as they come
$data = [
    'about' => 'Everything you’ve put in CrowdNote. Times are UTC.',
    'made_at' => utc_now(),
    'account' => $account + ['signs_in_with' => $rows('SELECT provider, email, created_at AS since FROM user_identities WHERE user_id = ?')],
    'concerts' => $concerts,
    'festivals' => array_map(fn ($f) => ['packing_list' => json_decode((string) $f['packing_list'], true)] + $f,
        $rows('SELECT festival, start_date, end_date, location, cover_img AS photo, packing AS packing_list FROM festivals WHERE user_id = ? ORDER BY start_date DESC')),
    'photos_and_videos' => $media,
    'friends' => $rows("SELECT $name, f.responded_at AS since FROM friendships f JOIN users u ON u.id = IF(f.from_user = ?, f.to_user, f.from_user) WHERE (f.from_user = ? OR f.to_user = ?) AND f.status = 'accepted' ORDER BY u.fname", 3),
    'friend_requests_you_sent' => $rows("SELECT $name, f.created_at FROM friendships f JOIN users u ON u.id = f.to_user WHERE f.from_user = ? AND f.status = 'pending'"),
    'invites_you_emailed' => $rows("SELECT email, status, created_at FROM email_invites WHERE from_user = ? AND email <> ''"),
    'comments_on_shows' => $rows('SELECT body AS text, created_at FROM stub_comments WHERE user_id = ? ORDER BY id'),
    'comments_on_ratings' => $rows("SELECT m.body AS text, m.created_at, c.artist AS rating_of, $name FROM rating_comments m JOIN concerts c ON c.id = m.concert_id JOIN users u ON u.id = c.user_id WHERE m.user_id = ? ORDER BY m.id"),
    'festival_and_show_pages' => $rows('SELECT kind, section, title, body AS text, created_at FROM festival_posts WHERE user_id = ? ORDER BY id'),
    'ticket_prices_you_added' => $rows('SELECT p.kind, p.amount, p.currency, p.seller, p.day, g.name_key AS event FROM show_prices p JOIN festival_pages g ON g.id = p.page_id WHERE p.user_id = ? ORDER BY p.id'),
    'shows_you_track' => $rows('SELECT g.name_key AS event, g.date, w.created_at AS since FROM show_watches w JOIN festival_pages g ON g.id = w.page_id WHERE w.user_id = ?'),
    'likes' => $rows('SELECT kind, created_at FROM likes WHERE user_id = ? ORDER BY created_at'),
    'people_you_blocked' => $rows("SELECT $name, b.created_at FROM blocks b JOIN users u ON u.id = b.blocked_id WHERE b.user_id = ?"),
    'reports_you_made' => $rows('SELECT kind, reason, details, created_at FROM reports WHERE reporter_id = ?'),
    'discover_area' => $row('SELECT label, lat, lng, radius_km FROM user_areas WHERE user_id = ?'),
    'spotify' => $row('SELECT display_name, spotify_id, connected_at FROM spotify_links WHERE user_id = ?'),
    'spotify_artists' => $rows('SELECT name, top_rank, follows FROM spotify_artists WHERE user_id = ? ORDER BY weight DESC'),
    'notifications' => ['on_devices' => $settings('push_settings'), 'by_email' => $settings('email_settings'),
        'about_ratings_of' => $rows("SELECT $name FROM friend_alerts a JOIN users u ON u.id = a.friend_id WHERE a.user_id = ?")],
];

/** A row for a spreadsheet, where text that starts like a formula stays text. */
function csv_line(array $cells): string
{
    return implode(',', array_map(function ($cell) {
        $cell = (string) $cell;
        $cell = is_numeric($cell) || !preg_match('/^[=+\-@\t\r]/', $cell) ? $cell : "'$cell";
        return '"' . str_replace('"', '""', $cell) . '"';
    }, $cells)) . "\r\n";
}
$csv = "\u{FEFF}" . csv_line(['Artist', 'With', 'Date', 'Venue', 'Festival', 'Stage', 'Rating', 'Note', 'Favourite song', 'Went with', 'Who can see it']); // the mark tells Excel it's UTF-8
foreach ($concerts as $c) {
    $csv .= csv_line([$c['artist'], $c['shared_with'], $c['date'], $c['location'], $c['festival'], $c['stage'], $c['rating'], $c['rating_note'], $c['favourite_song'], implode(', ', $c['went_with']),
        ['public' => 'Everyone', 'friends' => 'Friends only', 'private' => 'Only me'][$c['visibility']]]);
}

@set_time_limit(0);
$path = tempnam($dir !== null ? "$dir/tmp" : sys_get_temp_dir(), 'export');
register_shutdown_function(fn () => @unlink($path));
$zip = new ZipArchive();
if (!$path || $zip->open($path, ZipArchive::OVERWRITE) !== true) {
    throw new RuntimeException('Could not make the download.');
}
$zip->addFromString('shows.csv', $csv);
$zip->addFromString('crowdnote.json', json_encode($data, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE));
foreach ($files as $as => $from) {
    $zip->addFile($from, $as);
    $zip->setCompressionName($as, ZipArchive::CM_STORE); // they're compressed already
}
if (!$zip->close()) {
    throw new RuntimeException('Could not finish the download.');
}
header('Content-Type: application/zip');
header('Content-Disposition: attachment; filename="crowdnote-' . gmdate('Y-m-d') . '.zip"');
header('Content-Length: ' . filesize($path));
while (ob_get_level()) {
    ob_end_clean();
}
readfile($path);
