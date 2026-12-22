<?php
/**
 * GET ?name=<band> → {"setlist": {songs: [{name, share, encore}], shows, from, to, url} | null}
 *   What the band usually plays, from its recent shows on setlist.fm; null if that isn't available now.
 *   On its own because the first look at a band asks setlist.fm, which takes a moment.
 */
require __DIR__ . '/../../lib/bootstrap.php';
require __DIR__ . '/../../lib/bands.php';

method('GET');
require_user();
$name = is_string($_GET['name'] ?? null) ? trim($_GET['name']) : '';
if ($name === '' || mb_strlen($name) > 200 || band_key($name) === '') {
    respond(['status' => 0, 'message' => 'Which band?'], 422);
}
respond(['setlist' => band_setlist($name)]);
