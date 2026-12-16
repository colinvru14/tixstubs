<?php
/**
 * GET ?artist=... → {"url": "https://..."} or {"url": null}
 * Finds a large photo of the artist through the Ticketmaster Discovery API, server-side so the key stays private.
 */
require __DIR__ . '/../lib/bootstrap.php';

method('GET');
require_user();

$artist = trim((string) ($_GET['artist'] ?? ''));
$key = config('crowdnote', 'ticketmaster_key');
if ($artist === '' || mb_strlen($artist) > 200 || !$key) {
    respond(['url' => null]);
}

$data = fetch_json('https://app.ticketmaster.com/discovery/v2/events.json?' . http_build_query([
    'apikey' => $key,
    'keyword' => $artist,
]));
$events = $data['_embedded']['events'] ?? [];

// Prefer the images of an attraction whose name matches exactly; otherwise use the first event's images.
$images = null;
foreach ($events as $event) {
    foreach ($event['_embedded']['attractions'] ?? [] as $attraction) {
        if (strcasecmp($attraction['name'] ?? '', $artist) === 0 && !empty($attraction['images'])) {
            $images = $attraction['images'];
            break 2;
        }
    }
}
$images ??= $events[0]['images'] ?? [];

$best = null;
foreach ($images as $image) {
    if (!empty($image['url']) && ($best === null || ($image['width'] ?? 0) > ($best['width'] ?? 0))) {
        $best = $image;
    }
}
respond(['url' => $best['url'] ?? null]);
