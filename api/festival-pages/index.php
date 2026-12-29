<?php
/** GET ?q=<at least 2 characters> → {"festivals": [{id, name, location, start_date, end_date, cover_img, going, mine}]}: festival pages you can open. */
require __DIR__ . '/../lib/bootstrap.php';
require __DIR__ . '/../lib/festival-pages.php';

method('GET');
$userId = require_user();
$q = is_string($_GET['q'] ?? null) ? trim($_GET['q']) : '';
respond(['festivals' => mb_strlen($q) < 2 || mb_strlen($q) > 100 ? [] : search_festival_pages($q, $userId)]);
