<?php
/** Artist lookups shared by the artist-image endpoint and the dev seed script. */

/**
 * Finds a large photo of an artist through the Ticketmaster Discovery API, or null.
 *
 * Looks for an artist (attraction) with exactly this name, first among artists and then among the
 * acts on events, and picks the likeliest real one (attraction_score), so a tribute act ("Ultimate
 * Coldplay") or a generic stock photo never stands in. No photo is better than the wrong one: the
 * tile shows its gradient instead.
 */
function artist_image_url(string $artist): ?string
{
    $key = config('crowdnote', 'ticketmaster_key');
    if ($artist === '' || !$key) {
        return null;
    }
    $found = fetch_json('https://app.ticketmaster.com/discovery/v2/attractions.json?' . http_build_query([
        'apikey' => $key, 'keyword' => $artist, 'classificationName' => 'music', 'size' => 50,
    ]));
    $best = best_attraction($found['_embedded']['attractions'] ?? [], $artist);
    if (!$best) {
        // some artists only turn up as an act on an event
        $data = fetch_json('https://app.ticketmaster.com/discovery/v2/events.json?' . http_build_query([
            'apikey' => $key, 'keyword' => $artist, 'size' => 50,
        ]));
        $acts = [];
        foreach ($data['_embedded']['events'] ?? [] as $event) {
            array_push($acts, ...($event['_embedded']['attractions'] ?? []));
        }
        $best = best_attraction($acts, $artist);
    }
    return $best ? largest_image(real_photos($best['images'] ?? [])) : null;
}

/** "The Beatles", "beatles" and "Beatles!" are the same artist; so are "Simon & Garfunkel" and "Simon and Garfunkel". */
function artist_key(string $name): string
{
    $ascii = iconv('UTF-8', 'ASCII//TRANSLIT//IGNORE', $name);
    $s = strtolower($ascii !== false && $ascii !== '' ? $ascii : $name);
    $s = str_replace('&', ' and ', $s);
    $s = preg_replace('/^\s*the\s+/', '', $s);
    return preg_replace('/[^a-z0-9]+/', '', $s);
}

/** Of the attractions named exactly $artist that have a real photo, the likeliest real one; or null. */
function best_attraction(array $attractions, string $artist): ?array
{
    $want = artist_key($artist);
    $best = null;
    foreach ($attractions as $a) {
        if (artist_key($a['name'] ?? '') !== $want || !real_photos($a['images'] ?? [])) {
            continue;
        }
        if ($best === null || attraction_score($a) > attraction_score($best)) {
            $best = $a;
        }
    }
    return $best;
}

/**
 * How likely an attraction is the real artist rather than a same-named act: real photos, links to
 * official pages (YouTube, Spotify, a homepage...) and shows on sale all count.
 */
function attraction_score(array $a): int
{
    $score = real_photos($a['images'] ?? []) ? 100 : 0;
    $score += 10 * min(5, count($a['externalLinks'] ?? []));
    $score += min(9, (int) ($a['upcomingEvents']['_total'] ?? 0));
    return $score;
}

/** Leaves out Ticketmaster's generic stand-ins ("fallback" stock photos of a crowd or a stage). */
function real_photos(array $images): array
{
    return array_values(array_filter($images, fn ($i) => empty($i['fallback'])));
}

/** The link of the narrowest image at least $minWidth wide (for thumbnails), or null. */
function small_image(array $images, int $minWidth = 200): ?string
{
    $images = real_photos($images) ?: $images;
    $best = null;
    foreach ($images as $image) {
        $w = $image['width'] ?? 0;
        if (!empty($image['url']) && $w >= $minWidth && ($best === null || $w < ($best['width'] ?? 0))) {
            $best = $image;
        }
    }
    return $best['url'] ?? largest_image($images);
}

/** The link of the widest image in a Ticketmaster images list (a real photo over a stand-in), or null. */
function largest_image(array $images): ?string
{
    $images = real_photos($images) ?: $images;
    $best = null;
    foreach ($images as $image) {
        if (!empty($image['url']) && ($best === null || ($image['width'] ?? 0) > ($best['width'] ?? 0))) {
            $best = $image;
        }
    }
    return $best['url'] ?? null;
}
