<?php
/**
 * A festival's page (see lib/festival-pages.php), or a single show's (lib/show-pages.php). 404 unless you've added it or it's open to everyone.
 * GET ?id=<page id> → {
 *   festival: {id, kind: festival | show, name, location, start_date, end_date, cover_img, going},
 *   mine: your festival's (or concert's) id or null, watching: whether you track a show's prices, with: friends on its stub, chat_new: messages you haven't read (0 unless it's yours),
 *   topics: how many, editions: [{id, name, start_date}] of other years,
 *   average, count: of the public ratings of its shows, posts, next: those ratings, as in feed/
 * }
 * GET ?id=...&before=<next> → more {posts, next}
 */
require __DIR__ . '/../lib/bootstrap.php';
require __DIR__ . '/../lib/festival-pages.php';

method('GET');
$userId = require_user();
$page = festival_page_or_404($userId);
$here = $page['kind'] === 'show' ? 'c.page_id = ?' : 'c.festival_id IN (SELECT f.id FROM festivals f WHERE f.page_id = ?)';
$reviews = feed_page($here, [$page['id']], $_GET['before'] ?? '', $userId, friend_ids($userId));
if (isset($_GET['before'])) {
    respond($reviews);
}

$stmt = db()->prepare("SELECT AVG(c.rating) AS average, COUNT(*) AS count FROM concerts c WHERE $here AND c.rating IS NOT NULL AND c.visibility = 'public' AND c.held = 0");
$stmt->execute([$page['id']]);
$rated = $stmt->fetch();
$count = function (string $where, array $params) use ($userId): int {
    $stmt = db()->prepare("SELECT COUNT(*) FROM festival_posts fp WHERE $where AND " . festival_posts_for($userId));
    $stmt->execute($params);
    return (int) $stmt->fetchColumn();
};
$with = [];
if ($page['stub_id']) {
    $stmt = db()->prepare('SELECT DISTINCT u.username, u.fname, u.lname, u.photo FROM ' . ($page['kind'] === 'show' ? 'concerts' : 'festivals') . ' f JOIN users u ON u.id = f.user_id WHERE f.stub_id = ? AND u.id <> ? ORDER BY u.fname');
    $stmt->execute([$page['stub_id'], $userId]);
    $with = array_map('person', $stmt->fetchAll());
}
respond([
    'festival' => array_intersect_key($page, array_flip(['id', 'kind', 'name', 'location', 'start_date', 'end_date', 'cover_img', 'going'])),
    'mine' => $page['mine'],
    'watching' => $page['watching'],
    'with' => $with,
    'chat_new' => $page['mine'] ? $count("fp.page_id = ? AND fp.kind = 'chat' AND fp.id > ? AND fp.user_id <> ?", [$page['id'], $page['chat_seen_id'], $userId]) : 0,
    'topics' => $count("fp.page_id = ? AND fp.kind = 'topic'", [$page['id']]),
    'editions' => other_editions($page, $userId),
    'average' => $rated['average'] === null ? null : round((float) $rated['average'], 1),
    'count' => (int) $rated['count'],
] + $reviews);
