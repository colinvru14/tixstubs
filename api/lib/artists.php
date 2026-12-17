<?php
/** Artist lookups shared by the artist-image endpoint and the dev seed script. */

/** Finds a large photo of an artist through the Ticketmaster Discovery API, or null. */
function artist_image_url(string $artist): ?string
{
    $key = config('crowdnote', 'ticketmaster_key');
    if ($artist === '' || !$key) {
        return null;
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
    return largest_image($images);
}

/** The link of the narrowest image at least $minWidth wide (for thumbnails), or null. */
function small_image(array $images, int $minWidth = 200): ?string
{
    $best = null;
    foreach ($images as $image) {
        $w = $image['width'] ?? 0;
        if (!empty($image['url']) && $w >= $minWidth && ($best === null || $w < ($best['width'] ?? 0))) {
            $best = $image;
        }
    }
    return $best['url'] ?? largest_image($images);
}

/** The link of the widest image in a Ticketmaster images list, or null. */
function largest_image(array $images): ?string
{
    $best = null;
    foreach ($images as $image) {
        if (!empty($image['url']) && ($best === null || ($image['width'] ?? 0) > ($best['width'] ?? 0))) {
            $best = $image;
        }
    }
    return $best['url'] ?? null;
}
