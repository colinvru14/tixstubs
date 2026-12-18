<?php
/**
 * GET [?refresh=1] → the user's Discover page:
 *   {ready, area, spotify, taste: {artists, sounds}, sections: {favorites: [show], sound: [show]}, built_at}
 * ready is false when the server has no Ticketmaster key; area is null until they set one (discover/area/).
 * A show: {id, artist, with, title, date, time, venue, city, image, url, price, status, more_dates, reason}.
 */
require __DIR__ . '/../lib/bootstrap.php';
require __DIR__ . '/../lib/discover.php';

method('GET');
$userId = require_user();

$out = ['status' => 1, 'ready' => (bool) config('crowdnote', 'ticketmaster_key'), 'area' => user_area($userId)];
if ($out['ready'] && $out['area']) {
    $page = discover_page($userId, $out['area'], ($_GET['refresh'] ?? '') === '1');
    $out += $page;
} else {
    $out += ['taste' => ['artists' => [], 'sounds' => []], 'sections' => ['favorites' => [], 'sound' => []], 'built_at' => null];
}
$out['spotify'] = spotify_status($userId);
respond($out);
