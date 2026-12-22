<?php
/** GET ?q=<at least 2 characters> → {"bands": [{name, image, average, count}]}: bands to open a page for (see search_bands). */
require __DIR__ . '/../lib/bootstrap.php';
require __DIR__ . '/../lib/bands.php';

method('GET');
$userId = require_user();
$q = is_string($_GET['q'] ?? null) ? trim($_GET['q']) : '';
if (mb_strlen($q) < 2 || mb_strlen($q) > 100 || band_key($q) === '') {
    respond(['bands' => []]);
}
respond(['bands' => search_bands($q, $userId)]);
