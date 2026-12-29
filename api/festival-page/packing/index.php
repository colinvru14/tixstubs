<?php
/**
 * Your packing list for a festival you've added. Only you see it.
 * GET ?id=<page id> → {"items": [{text, done}] or null if you haven't changed the usual one}
 * POST ?id=<page id> {"items": [{text, done}]} → keeps it
 */
require __DIR__ . '/../../lib/bootstrap.php';
require __DIR__ . '/../../lib/festival-pages.php';

const PACKING_MAX = 80;

$method = method('GET', 'POST');
$userId = require_user();
$page = festival_page_or_404($userId);
if (!$page['mine'] || $page['kind'] !== 'festival') {
    respond(['status' => 0, 'message' => 'Add this festival to keep a packing list.'], 403);
}
if ($method === 'GET') {
    $stmt = db()->prepare('SELECT packing FROM festivals WHERE id = ?');
    $stmt->execute([$page['mine']]);
    respond(['items' => json_decode((string) $stmt->fetchColumn(), true)]);
}
$items = json_body_raw()['items'] ?? null;
if (!is_array($items) || !array_is_list($items) || count($items) > PACKING_MAX) {
    respond(['status' => 0, 'message' => 'A packing list can have up to ' . PACKING_MAX . ' things.'], 422);
}
$clean = [];
foreach ($items as $item) {
    $text = is_array($item) && is_string($item['text'] ?? null) ? trim($item['text']) : '';
    if ($text === '' || mb_strlen($text) > 80) {
        respond(['status' => 0, 'message' => 'Each thing needs a name of up to 80 characters.'], 422);
    }
    $clean[] = ['text' => $text, 'done' => ($item['done'] ?? false) === true];
}
db()->prepare('UPDATE festivals SET packing = ? WHERE id = ? AND user_id = ?')->execute([json_encode($clean), $page['mine'], $userId]);
respond(['status' => 1, 'items' => $clean]);
