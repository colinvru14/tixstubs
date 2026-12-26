<?php
/**
 * Bands: finding one, everyone's public ratings of its shows, and its average setlist (from setlist.fm).
 *
 * Concerts keep the artist as it was typed; concerts.artist_key (band_key) is what says two of them are
 * the same band. Rows added without one (invites, rows from before the column) are filled in when
 * they're next needed (fill_band_keys).
 */
require_once __DIR__ . '/artists.php';
require_once __DIR__ . '/setlistfm.php';

/** artist_key, but never empty: names with no Latin letters or digits keep their own. */
function band_key(string $name): string
{
    $key = artist_key($name);
    if ($key === '') {
        $key = preg_replace('/\s+/u', ' ', mb_strtolower(trim($name))) ?? '';
    }
    return mb_substr($key, 0, 200);
}

/** Gives concerts that don't have a band key theirs. Cheap when there are none. */
function fill_band_keys(): void
{
    $rows = db()->query("SELECT DISTINCT artist FROM concerts WHERE artist_key = '' AND artist <> '' LIMIT 1000")->fetchAll(PDO::FETCH_COLUMN);
    $save = db()->prepare("UPDATE concerts SET artist_key = ? WHERE artist_key = '' AND artist = ?");
    foreach ($rows as $artist) {
        $key = band_key($artist);
        if ($key !== '') {
            $save->execute([$key, $artist]);
        }
    }
}

/**
 * Bands matching what's typed: ones people here have rated (or that you've added), then Ticketmaster's,
 * then setlist.fm's if neither has that exact name. The exact name comes first, then names that start with it.
 * → [{name, image, average: number|null, count}]
 */
function search_bands(string $q, int $userId): array
{
    fill_band_keys();
    $want = band_key($q);
    $like = '%' . addcslashes($want, '%_\\') . '%';
    $stmt = db()->prepare(
        "SELECT artist_key, MAX(artist) AS name, AVG(IF(visibility = 'public' AND held = 0, rating, NULL)) AS average, COUNT(IF(visibility = 'public' AND held = 0, rating, NULL)) AS ratings,
                MAX(IF((rating IS NOT NULL AND visibility = 'public' AND held = 0) OR user_id = ?, cover_img, '')) AS image
           FROM concerts WHERE artist_key LIKE ? AND ((rating IS NOT NULL AND visibility = 'public' AND held = 0) OR user_id = ?)
          GROUP BY artist_key ORDER BY artist_key = ? DESC, ratings DESC LIMIT 8"
    );
    $stmt->execute([$userId, $like, $userId, $want]);
    $found = [];
    foreach ($stmt->fetchAll() as $r) {
        $found[$r['artist_key']] = [
            'name' => $r['name'], 'image' => $r['image'],
            'average' => $r['average'] === null ? null : round((float) $r['average'], 1), 'count' => (int) $r['ratings'],
        ];
    }

    $tm = config('crowdnote', 'ticketmaster_key');
    if ($tm) {
        $data = fetch_json('https://app.ticketmaster.com/discovery/v2/attractions.json?' . http_build_query([
            'apikey' => $tm, 'keyword' => $q, 'classificationName' => 'music', 'size' => 20,
        ]));
        $acts = $data['_embedded']['attractions'] ?? [];
        usort($acts, fn ($a, $b) => attraction_score($b) <=> attraction_score($a)); // the real band over a namesake
        foreach ($acts as $act) {
            $key = band_key($act['name'] ?? '');
            if ($key === '' || !str_contains($key, $want)) {
                continue;
            }
            $image = real_photos($act['images'] ?? []) ? (small_image($act['images']) ?? '') : '';
            if (isset($found[$key])) {
                $found[$key]['image'] = $image ?: $found[$key]['image'];
            } else {
                $found[$key] = ['name' => $act['name'], 'image' => $image, 'average' => null, 'count' => 0];
            }
        }
    }
    if (!isset($found[$want])) {
        foreach (array_slice(setlistfm_artists($q) ?? [], 0, 10) as $a) {
            $key = band_key($a['name'] ?? '');
            if ($key !== '' && str_contains($key, $want) && !isset($found[$key])) {
                $found[$key] = ['name' => $a['name'], 'image' => '', 'average' => null, 'count' => 0];
            }
        }
    }

    $rank = fn (string $key) => $key === $want ? 0 : (str_starts_with($key, $want) ? 1 : 2);
    $place = array_flip(array_map('strval', array_keys($found)));
    uksort($found, fn ($a, $b) => [$rank((string) $a), $place[$a]] <=> [$rank((string) $b), $place[$b]]);
    return array_slice(array_values($found), 0, 8);
}

/** What the top of a band's page shows. */
function band_summary(string $name, int $userId): array
{
    $key = band_key($name);
    $one = function (string $sql, array $params) {
        $stmt = db()->prepare($sql);
        $stmt->execute($params);
        return $stmt->fetchAll();
    };
    // the spelling most people used, among the ones you may know about
    $names = $one('SELECT artist, COUNT(*) AS n FROM concerts WHERE artist_key = ? AND ((rating IS NOT NULL AND visibility = \'public\' AND held = 0) OR user_id = ?) GROUP BY artist ORDER BY n DESC, artist LIMIT 1', [$key, $userId]);
    $totals = $one('SELECT AVG(rating) AS average, COUNT(rating) AS ratings, COUNT(DISTINCT user_id) AS people FROM concerts WHERE artist_key = ? AND rating IS NOT NULL AND visibility = \'public\' AND held = 0', [$key])[0];
    $covers = $one("SELECT cover_img FROM concerts WHERE artist_key = ? AND rating IS NOT NULL AND visibility = 'public' AND held = 0 AND cover_img <> '' ORDER BY id DESC LIMIT 1", [$key]);
    $spread = array_fill(1, 5, 0);
    foreach ($one('SELECT GREATEST(1, CEIL(rating)) AS stars, COUNT(*) AS n FROM concerts WHERE artist_key = ? AND rating IS NOT NULL AND visibility = \'public\' AND held = 0 GROUP BY stars', [$key]) as $r) {
        $spread[(int) $r['stars']] = (int) $r['n'];
    }
    $songs = $one("SELECT MAX(favourite_song) AS name, COUNT(*) AS n FROM concerts WHERE artist_key = ? AND rating IS NOT NULL AND visibility = 'public' AND held = 0 AND favourite_song <> '' GROUP BY favourite_song ORDER BY n DESC, name LIMIT 5", [$key]);
    $mine = $one('SELECT id, date, location, rating FROM concerts WHERE artist_key = ? AND user_id = ? ORDER BY date DESC', [$key, $userId]);
    return [
        'name' => $names[0]['artist'] ?? $name,
        'image' => $covers[0]['cover_img'] ?? '',
        'average' => $totals['average'] === null ? null : round((float) $totals['average'], 1),
        'count' => (int) $totals['ratings'],
        'people' => (int) $totals['people'],
        'spread' => array_values($spread), // how many gave (up to) 1, 2, 3, 4 and 5 stars
        'favourite_songs' => array_map(fn ($s) => ['name' => $s['name'], 'count' => (int) $s['n']], $songs),
        'yours' => array_map(fn ($c) => [
            'id' => (int) $c['id'], 'date' => $c['date'], 'location' => $c['location'],
            'rating' => $c['rating'] === null ? null : (float) $c['rating'],
        ], $mine),
    ];
}
