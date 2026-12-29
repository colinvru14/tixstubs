<?php
/** GET ?id=<page id>&date=<one of its days that's been> → {"artists": [{artist, stage, url}], "available": bool}: who played, as in festival/lineup/. */
require __DIR__ . '/../../lib/bootstrap.php';
require __DIR__ . '/../../lib/festival-pages.php';

method('GET');
$page = festival_page_or_404(require_user());
$date = (string) ($_GET['date'] ?? '');
if (!valid_date($date) || $date < $page['start_date'] || $date > $page['end_date'] || $date > gmdate('Y-m-d')) {
    respond(['status' => 0, 'message' => 'That isn’t a day that’s been.'], 422);
}
session_write_close();
$sets = lineup_day($page['location'], $date);
$here = array_filter(lineup_split($sets ?? [], $page['location']), fn ($s) => $s['here']);
respond(['artists' => array_map(fn ($s) => ['artist' => $s['artist'], 'stage' => $s['stage'], 'url' => $s['url']], array_values($here)), 'available' => $sets !== null]);
