<?php
/**
 * GET ?artist=... → {"url": "https://..."} or {"url": null}
 * Finds a large photo of the artist through the Ticketmaster Discovery API, server-side so the key stays private.
 */
require __DIR__ . '/../lib/bootstrap.php';
require __DIR__ . '/../lib/artists.php';

method('GET');
require_user();

$artist = trim((string) ($_GET['artist'] ?? ''));
if (mb_strlen($artist) > 200) {
    respond(['url' => null]);
}
respond(['url' => artist_image_url($artist)]);
