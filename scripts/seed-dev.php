<?php
/**
 * Fills the LOCAL development database with a demo account and sample concerts and festivals,
 * with dates relative to today so both the Home and Upcoming tabs have something to show.
 * Run by `npm run dev` when the database has no users, and by `npm run dev:reset-db`.
 * Refuses to run against any database whose name doesn't end in _dev.
 */
if (PHP_SAPI !== 'cli') {
    exit;
}
require __DIR__ . '/../api/lib/bootstrap.php';
require __DIR__ . '/../api/lib/artists.php';
restore_exception_handler();

const DEMO_USERNAME = 'demouser';
const DEMO_PASSWORD = 'demo-password';

$dbName = (string) config('client', 'database');
if (!getenv('CROWDNOTE_CONFIG') || !str_ends_with($dbName, '_dev')) {
    fwrite(STDERR, "Refusing to seed '$dbName': only local databases ending in _dev, via CROWDNOTE_CONFIG.\n");
    exit(1);
}

$pdo = db();
$stmt = $pdo->prepare('SELECT 1 FROM users WHERE username = ?');
$stmt->execute([DEMO_USERNAME]);
if ($stmt->fetchColumn()) {
    echo "Demo account already exists.\n";
    exit;
}

$pdo->prepare('INSERT INTO users (fname, lname, username, password, email) VALUES (?, ?, ?, ?, ?)')
    ->execute(['Demo', 'User', DEMO_USERNAME, password_hash(DEMO_PASSWORD, PASSWORD_DEFAULT), 'demo@example.com']);
$userId = (int) $pdo->lastInsertId();

$day = fn (int $offset): string => date('Y-m-d', strtotime("$offset days"));
$photo = function (string $name): string {
    $url = artist_image_url($name); // empty when there's no Ticketmaster key in the config
    echo '  ' . str_pad($name, 18) . ($url ? "photo found\n" : "no photo\n");
    return $url ?? '';
};

echo "Adding sample events for '" . DEMO_USERNAME . "':\n";
$concerts = [
    ['Arkells', -190, 'Budweiser Stage, Toronto'],
    ['Metric', -400, 'Massey Hall, Toronto'],
    ['Coldplay', -620, 'Rogers Centre, Toronto'],
    ['Muse', 35, 'Scotiabank Arena, Toronto'],
    ['Noah Kahan', 80, 'Budweiser Stage, Toronto'],
];
$insert = $pdo->prepare('INSERT INTO concerts (artist, date, location, cover_img, user_id) VALUES (?, ?, ?, ?, ?)');
foreach ($concerts as [$artist, $offset, $location]) {
    $insert->execute([$artist, $day($offset), $location, $photo($artist), $userId]);
}

$festivals = [
    ['Osheaga', -150, -148, 'Parc Jean-Drapeau, Montreal'],
    ['Bonnaroo', 170, 173, 'Manchester, Tennessee'],
];
$insert = $pdo->prepare('INSERT INTO festivals (festival, start_date, end_date, location, cover_img, user_id) VALUES (?, ?, ?, ?, ?, ?)');
foreach ($festivals as [$name, $start, $end, $location]) {
    $insert->execute([$name, $day($start), $day($end), $location, $photo($name), $userId]);
}

echo "Demo login: " . DEMO_USERNAME . " / " . DEMO_PASSWORD . "\n";
