<?php
/**
 * What tickets for a show cost.
 * GET ?id=<page id> → {status, sources: as show_prices() gives them, added: what people added, as added_prices() does}
 * POST ?id=<page id> {kind: paid | seen, amount: for one ticket, currency, seller, day} → {added}. If you've added the show or track it.
 * DELETE ?id=<page id>&price=<yours> → {added}
 */
require __DIR__ . '/../../lib/bootstrap.php';
require __DIR__ . '/../../lib/show-pages.php';

$method = method('GET', 'POST', 'DELETE');
$userId = require_user();
$page = festival_page_or_404($userId);
if ($page['kind'] !== 'show') {
    respond(['status' => 0, 'message' => 'Only shows have prices.'], 404);
}

if ($method === 'GET') {
    session_write_close(); // the first look takes a few seconds
    respond(show_prices($page) + ['added' => added_prices($page['id'], $userId)]);
}

if ($method === 'DELETE') {
    $stmt = db()->prepare('DELETE FROM show_prices WHERE id = ? AND page_id = ? AND user_id = ?');
    $stmt->execute([query_int('price'), $page['id'], $userId]);
    $stmt->rowCount() ? respond(['added' => added_prices($page['id'], $userId)]) : respond(['status' => 0, 'message' => 'That isn’t here any more.'], 404);
}

if (!$page['mine'] && !$page['watching']) {
    respond(['status' => 0, 'message' => 'Add this show or track its prices first.'], 403);
}
$in = json_body_raw();
$amount = $in['amount'] ?? null;
$day = $in['day'] ?? '';
$date = is_string($day) ? DateTime::createFromFormat('!Y-m-d', $day) : false;
$error = match (true) {
    !in_array($in['kind'] ?? '', ['paid', 'seen'], true) => 'Did you pay it or see it?',
    !(is_int($amount) || is_float($amount)) || $amount < 0 || $amount > 9999999 => 'What did one ticket cost?',
    !in_array($in['currency'] ?? '', PRICE_CURRENCIES, true) => 'Pick a currency.',
    !in_array($in['seller'] ?? '', PRICE_SELLERS, true) => 'Pick where.',
    // a day's grace, as it may be tomorrow where they are
    !$date || $date->format('Y-m-d') !== $day || $day > gmdate('Y-m-d', time() + 86400) || $day < gmdate('Y-m-d', strtotime($page['start_date'] . ' -3 years')) => 'Check the day.',
    default => null,
};
if ($error) {
    respond(['status' => 0, 'message' => $error], 422);
}
if (take_attempt('show-price', (string) $userId, 30, 86400) === null) {
    respond(['status' => 0, 'message' => 'That’s a lot at once. Try again later.'], 429);
}
db()->prepare('INSERT INTO show_prices (page_id, user_id, kind, amount, currency, seller, day, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    ->execute([$page['id'], $userId, $in['kind'], number_format((float) $amount, 2, '.', ''), $in['currency'], $in['seller'], $day, utc_now()]);
respond(['added' => added_prices($page['id'], $userId)], 201);
