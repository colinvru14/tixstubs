<?php
/**
 * Fills the LOCAL development database with a demo account and sample concerts and festivals,
 * with dates relative to today so both the Home and Upcoming tabs have something to show, and a
 * second account, a friend (already friends with the demo account), for trying shared stubs: the
 * friend has invited the demo account onto one of its past shows, rated it and left a comment. A third,
 * nobody's friend, has rated some of the same bands, for the feed's Everyone tab and band pages.
 * Run by `npm run dev` (it only adds an account that isn't there yet) and by `npm run dev:reset-db`.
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
const FRIEND_USERNAME = 'demofriend';
const FRIEND_PASSWORD = 'demo-password';
const STRANGER_USERNAME = 'demostranger';

$dbName = (string) config('client', 'database');
if (!getenv('CROWDNOTE_CONFIG') || !str_ends_with($dbName, '_dev')) {
    fwrite(STDERR, "Refusing to seed '$dbName': only local databases ending in _dev, via CROWDNOTE_CONFIG.\n");
    exit(1);
}

$pdo = db();
$userIdOf = function (string $username) use ($pdo): ?int {
    $stmt = $pdo->prepare('SELECT id FROM users WHERE username = ?');
    $stmt->execute([$username]);
    $id = $stmt->fetchColumn();
    return $id === false ? null : (int) $id;
};

$day = fn (int $offset): string => date('Y-m-d', strtotime("$offset days"));
$photo = function (string $name): string {
    $url = artist_image_url($name); // empty when there's no Ticketmaster key in the config
    echo '  ' . str_pad($name, 18) . ($url ? "photo found\n" : "no photo\n");
    return $url ?? '';
};

if ($userIdOf(DEMO_USERNAME) === null) {
    seed_demo($pdo, $day, $photo);
}
if ($userIdOf(FRIEND_USERNAME) === null) {
    seed_friend($pdo, $userIdOf(DEMO_USERNAME), $day, $photo);
}
if ($userIdOf(STRANGER_USERNAME) === null) {
    seed_stranger($pdo, $day, $photo);
}
// friends, unless they've ever had a friendship (so unfriending them while testing sticks)
$demoId = $userIdOf(DEMO_USERNAME);
$friendId = $userIdOf(FRIEND_USERNAME);
$stmt = $pdo->prepare('SELECT 1 FROM friendships WHERE (from_user = ? AND to_user = ?) OR (from_user = ? AND to_user = ?)');
$stmt->execute([$friendId, $demoId, $demoId, $friendId]);
if (!$stmt->fetchColumn()) {
    $pdo->prepare("INSERT INTO friendships (from_user, to_user, status, created_at, responded_at) VALUES (?, ?, 'accepted', ?, ?)")
        ->execute([$friendId, $demoId, gmdate('Y-m-d H:i:s'), gmdate('Y-m-d H:i:s')]);
    echo DEMO_USERNAME . ' and ' . FRIEND_USERNAME . " are friends.\n";
}

function seed_demo(PDO $pdo, callable $day, callable $photo): void
{
$pdo->prepare('INSERT INTO users (fname, lname, username, password, email) VALUES (?, ?, ?, ?, ?)')
    ->execute(['Demo', 'User', DEMO_USERNAME, password_hash(DEMO_PASSWORD, PASSWORD_DEFAULT), 'demo@example.com']);
$userId = (int) $pdo->lastInsertId();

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
}

/** Someone the demo account doesn't know, who has rated some of the bands it has seen. */
function seed_stranger(PDO $pdo, callable $day, callable $photo): void
{
    $pdo->prepare('INSERT INTO users (fname, lname, username, password, email) VALUES (?, ?, ?, ?, ?)')
        ->execute(['Robin', 'Okafor', STRANGER_USERNAME, password_hash(DEMO_PASSWORD, PASSWORD_DEFAULT), 'stranger@example.com']);
    $id = (int) $pdo->lastInsertId();
    echo "Adding sample ratings from '" . STRANGER_USERNAME . "' (not a friend):\n";
    $insert = $pdo->prepare('INSERT INTO concerts (artist, date, location, cover_img, rating, rating_note, favourite_song, rated_at, user_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
    foreach ([
        ['Metric', -30, 'MTELUS, Montreal', 4.5, 'Tight from the first note. They played nearly all of Fantasies.', 'Help I\'m Alive', 2],
        ['Metric', -410, 'Commodore Ballroom, Vancouver', 3.5, 'Great band, muddy sound at the back.', 'Black Sheep', 300],
        ['Arkells', -95, 'FirstOntario Centre, Hamilton', 5, 'Hometown show. Nobody sat down once.', 'Leather Jacket', 26],
        ['Coldplay', -600, 'BC Place, Vancouver', 4, 'The wristbands really are that good.', 'Fix You', 900],
    ] as [$artist, $offset, $location, $rating, $note, $song, $hoursAgo]) {
        $insert->execute([$artist, $day($offset), $location, $photo($artist), $rating, $note, $song, gmdate('Y-m-d H:i:s', time() - $hoursAgo * 3600), $id]);
    }
}

/**
 * The friend: a few shows of their own, and the demo account's most recent past show (one not shared
 * yet), which they "went to too": they've rated it, commented, and invited the demo account.
 */
function seed_friend(PDO $pdo, ?int $demoId, callable $day, callable $photo): void
{
    $pdo->prepare('INSERT INTO users (fname, lname, username, password, email) VALUES (?, ?, ?, ?, ?)')
        ->execute(['Sam', 'Rivera', FRIEND_USERNAME, password_hash(FRIEND_PASSWORD, PASSWORD_DEFAULT), 'friend@example.com']);
    $friendId = (int) $pdo->lastInsertId();

    echo "Adding sample events for '" . FRIEND_USERNAME . "':\n";
    $insert = $pdo->prepare('INSERT INTO concerts (artist, date, location, cover_img, rating, user_id) VALUES (?, ?, ?, ?, ?, ?)');
    foreach ([['Metric', -400, 'Massey Hall, Toronto', 4], ['Muse', 35, 'Scotiabank Arena, Toronto', null]] as [$artist, $offset, $location, $rating]) {
        $insert->execute([$artist, $day($offset), $location, $photo($artist), $rating, $friendId]);
    }

    $shared = null;
    if ($demoId !== null) {
        $stmt = $pdo->prepare('SELECT id, artist, shared_with, date, location, cover_img FROM concerts WHERE user_id = ? AND date < CURDATE() AND stub_id IS NULL ORDER BY date DESC LIMIT 1');
        $stmt->execute([$demoId]);
        $shared = $stmt->fetch() ?: null;
    }
    if ($shared) {
        $now = gmdate('Y-m-d H:i:s');
        $pdo->prepare('INSERT INTO stubs (created_by) VALUES (?)')->execute([$friendId]);
        $stubId = (int) $pdo->lastInsertId();
        $pdo->prepare('INSERT INTO concerts (artist, shared_with, date, location, cover_img, rating, rating_note, stub_id, user_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
            ->execute([$shared['artist'], $shared['shared_with'], $shared['date'], $shared['location'], $shared['cover_img'], 4.5, 'Best encore I have seen in years.', $stubId, $friendId]);
        $friendConcert = (int) $pdo->lastInsertId();
        $pdo->prepare('INSERT INTO stub_invites (stub_id, concert_id, from_user, to_user, created_at) VALUES (?, ?, ?, ?, ?)')
            ->execute([$stubId, $friendConcert, $friendId, $demoId, $now]);
        $pdo->prepare('INSERT INTO stub_comments (stub_id, user_id, body, created_at) VALUES (?, ?, ?, ?)')
            ->execute([$stubId, $friendId, "That was such a good night. Did you get any videos of the encore?", $now]);
        echo "  invited " . DEMO_USERNAME . " to {$shared['artist']} ({$shared['date']})\n";
    }
    echo "Friend login: " . FRIEND_USERNAME . " / " . FRIEND_PASSWORD . "\n";
}
