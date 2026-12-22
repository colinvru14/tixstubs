<?php
/**
 * GET ?name=<band> → {"band": {...}, "posts": [...], "next": "<cursor>" | null}
 *   The band's average rating, favourite songs and your own shows (band_summary), and everyone's ratings
 *   of it, newest first (posts as in feed/). &before=<next> → just the next page of ratings.
 *   Any name answers: a band nobody has rated just has no ratings.
 */
require __DIR__ . '/../lib/bootstrap.php';
require __DIR__ . '/../lib/feed.php';

method('GET');
$userId = require_user();
$name = is_string($_GET['name'] ?? null) ? trim($_GET['name']) : '';
if ($name === '' || mb_strlen($name) > 200 || band_key($name) === '') {
    respond(['status' => 0, 'message' => 'Which band?'], 422);
}
fill_band_keys();
$page = feed_page('c.artist_key = ?', [band_key($name)], $_GET['before'] ?? '', $userId, friend_ids($userId));
if (($_GET['before'] ?? '') !== '') {
    respond($page);
}
respond(['band' => band_summary($name, $userId)] + $page);
