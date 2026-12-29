<?php
/** Tracking the prices of a show you haven't added: it shows under Upcoming. POST ?id=<page id> starts, DELETE stops. → {watching} */
require __DIR__ . '/../../lib/bootstrap.php';
require __DIR__ . '/../../lib/show-pages.php';

$method = method('POST', 'DELETE');
$userId = require_user();
$page = festival_page_or_404($userId);
if ($page['kind'] !== 'show') {
    respond(['status' => 0, 'message' => 'Only shows have prices.'], 404);
}
if ($method === 'POST') {
    db()->prepare('INSERT IGNORE INTO show_watches (user_id, page_id, created_at) VALUES (?, ?, ?)')->execute([$userId, $page['id'], utc_now()]);
} else {
    db()->prepare('DELETE FROM show_watches WHERE user_id = ? AND page_id = ?')->execute([$userId, $page['id']]);
}
respond(['watching' => $method === 'POST']);
