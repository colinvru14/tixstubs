<?php
/**
 * Discover: upcoming shows near you, picked for your taste.
 *
 * Taste comes from the shows you've added (more for ones you rated well, nothing for ones you
 * didn't enjoy) and, if you connected Spotify, the artists you play most and follow. Each artist is
 * matched to Ticketmaster's artist (cached in tm_artists), which gives its genre and sub-genre.
 * Then, near your area:
 *   - "favorites": shows by those artists themselves (one search, by Ticketmaster artist ids)
 *   - "sound":     other shows in the sub-genres you like most, best matches first
 * Working it out takes a few Ticketmaster searches, so the result is kept in discover_cache for
 * a few hours, or until your area, your Spotify or your shows change.
 */
require_once __DIR__ . '/artists.php';
require_once __DIR__ . '/ticketmaster.php';
require_once __DIR__ . '/stubs.php';
require_once __DIR__ . '/spotify.php';

const DISCOVER_FRESH = 6 * 3600;
const DISCOVER_RADII = [25, 50, 100, 200];
const DISCOVER_LOOKUPS = 12;        // new artist lookups per build (Ticketmaster allows 5 a second)
const DISCOVER_TASTE_ARTISTS = 40;  // artists whose own shows are searched for
const TM_ARTIST_RECHECK = 30 * 86400;
const TRIBUTE_RE = '/\b(tribute|salute to|music of|celebrating|songs of|a night of)\b/i';

// ---------------------------------------------------------------- area

/** The user's area: {label, lat, lng, radius_km}, or null if not set. */
function user_area(int $userId): ?array
{
    $stmt = db()->prepare('SELECT label, lat, lng, radius_km FROM user_areas WHERE user_id = ?');
    $stmt->execute([$userId]);
    $a = $stmt->fetch();
    return $a ? ['label' => $a['label'], 'lat' => (float) $a['lat'], 'lng' => (float) $a['lng'], 'radius_km' => (int) $a['radius_km']] : null;
}

function save_area(int $userId, string $label, float $lat, float $lng, int $radius): void
{
    db()->prepare(
        'INSERT INTO user_areas (user_id, label, lat, lng, radius_km, updated_at) VALUES (?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE label = VALUES(label), lat = VALUES(lat), lng = VALUES(lng), radius_km = VALUES(radius_km), updated_at = VALUES(updated_at)'
    )->execute([$userId, mb_substr($label, 0, 120), round($lat, 2), round($lng, 2), $radius, utc_now()]);
    db()->prepare('DELETE FROM discover_cache WHERE user_id = ?')->execute([$userId]);
    // every show there is new to them, and that's no news (tell_new_shows)
    db()->prepare('DELETE FROM known_shows WHERE user_id = ?')->execute([$userId]);
    db()->prepare('UPDATE notify_state SET shows_checked_at = NULL WHERE user_id = ?')->execute([$userId]);
}

/** Cities from the user's own shows ("Rogers Centre, Toronto" → Toronto), most visited first. */
function area_suggestions(int $userId): array
{
    $stmt = db()->prepare("SELECT location FROM concerts WHERE user_id = ? AND location <> ''");
    $stmt->execute([$userId]);
    $count = [];
    foreach ($stmt->fetchAll(PDO::FETCH_COLUMN) as $location) {
        $parts = array_map('trim', explode(',', $location));
        $city = count($parts) > 1 ? $parts[1] : $parts[0];
        if ($city !== '' && mb_strlen($city) <= 60 && !preg_match('/\d/', $city)) {
            $count[$city] = ($count[$city] ?? 0) + 1;
        }
    }
    arsort($count);
    return array_slice(array_keys($count), 0, 3);
}

/** "Toronto, ON" (or "London, GB") from a Ticketmaster venue. */
function venue_place(array $venue): string
{
    $city = $venue['city']['name'] ?? '';
    $region = $venue['state']['stateCode'] ?? ($venue['country']['countryCode'] ?? '');
    return implode(', ', array_filter([$city, $region]));
}

/** Finds a typed city through Ticketmaster: the place of a venue there. {label, lat, lng} or null. */
function area_from_city(string $city): ?array
{
    $key = config('crowdnote', 'ticketmaster_key');
    $data = tm_get('venues.json', ['apikey' => $key, 'keyword' => $city, 'size' => 50]);
    $want = artist_key($city);
    foreach ($data['_embedded']['venues'] ?? [] as $v) {
        if (empty($v['location']['latitude'])) {
            continue;
        }
        $place = ['label' => venue_place($v), 'lat' => (float) $v['location']['latitude'], 'lng' => (float) $v['location']['longitude']];
        // a venue *in* that city, not just one with the word in its name
        if (artist_key($v['city']['name'] ?? '') === $want) {
            return $place;
        }
    }
    // no venue named after it: look for shows in a city by that name
    $data = tm_get('events.json', ['apikey' => $key, 'city' => $city, 'size' => 20]);
    foreach ($data['_embedded']['events'] ?? [] as $e) {
        $v = $e['_embedded']['venues'][0] ?? [];
        if (!empty($v['location']['latitude'])) {
            return ['label' => venue_place($v), 'lat' => (float) $v['location']['latitude'], 'lng' => (float) $v['location']['longitude']];
        }
    }
    return null;
}

/** A name for a spot on the map: the place of the nearest venue Ticketmaster knows. */
function area_label_near(float $lat, float $lng): string
{
    $data = tm_get('venues.json', [
        'apikey' => config('crowdnote', 'ticketmaster_key'), 'geoPoint' => geohash($lat, $lng),
        'radius' => 40, 'unit' => 'km', 'sort' => 'distance,asc', 'size' => 5,
    ]);
    foreach ($data['_embedded']['venues'] ?? [] as $v) {
        if (!empty($v['city']['name'])) {
            return venue_place($v);
        }
    }
    return 'Near you';
}

/** Geohash of a point, which is how Ticketmaster takes a location. */
function geohash(float $lat, float $lng, int $precision = 7): string
{
    $chars = '0123456789bcdefghjkmnpqrstuvwxyz';
    [$latMin, $latMax, $lngMin, $lngMax] = [-90.0, 90.0, -180.0, 180.0];
    $hash = '';
    $bit = 0;
    $ch = 0;
    $even = true;
    while (strlen($hash) < $precision) {
        if ($even) {
            $mid = ($lngMin + $lngMax) / 2;
            if ($lng >= $mid) { $ch |= 16 >> $bit; $lngMin = $mid; } else { $lngMax = $mid; }
        } else {
            $mid = ($latMin + $latMax) / 2;
            if ($lat >= $mid) { $ch |= 16 >> $bit; $latMin = $mid; } else { $latMax = $mid; }
        }
        $even = !$even;
        if (++$bit === 5) {
            $hash .= $chars[$ch];
            $bit = 0;
            $ch = 0;
        }
    }
    return $hash;
}

// ---------------------------------------------------------------- taste

/**
 * The artists the user likes, keyed by artist_key, strongest first:
 * [name, weight, seen (past shows), rating (best), low (only rated ≤ 2), spotify_rank, follows].
 */
function user_taste(int $userId): array
{
    $artists = [];
    $add = function (string $name, float $w) use (&$artists): ?string {
        $key = substr(artist_key($name), 0, 200);
        if ($key === '') {
            return null;
        }
        $artists[$key] ??= ['name' => trim($name), 'weight' => 0.0, 'seen' => 0, 'rating' => null, 'low' => false, 'spotify_rank' => null, 'follows' => false, 'spotify' => false];
        $artists[$key]['weight'] += $w;
        return $key;
    };

    $stmt = db()->prepare('SELECT artist, shared_with, date, rating FROM concerts WHERE user_id = ?');
    $stmt->execute([$userId]);
    $today = gmdate('Y-m-d');
    $rated = [];
    foreach ($stmt->fetchAll() as $c) {
        $past = $c['date'] < $today;
        $rating = $c['rating'] === null ? null : (float) $c['rating'];
        $w = $past ? 1.5 : 1.0; // tickets for an upcoming show say something too
        if ($rating !== null) {
            $w += $rating >= 4 ? 1.5 : ($rating >= 3 ? 0.5 : -1.0);
        }
        $key = $add($c['artist'], max(0.2, $w));
        if ($key === null) {
            continue;
        }
        if ($past) {
            $artists[$key]['seen']++;
        }
        if ($rating !== null) {
            $rated[$key][] = $rating;
        }
        foreach (preg_split('/\s*(?:&|,|\band\b)\s*/i', $c['shared_with']) as $other) {
            if (trim($other) !== '') {
                $add($other, 0.5); // the other headliners on the night
            }
        }
    }
    foreach ($rated as $key => $ratings) {
        $artists[$key]['rating'] = max($ratings);
        $artists[$key]['low'] = max($ratings) <= 2;
    }

    $stmt = db()->prepare('SELECT s.name, s.weight, s.top_rank, s.follows FROM spotify_artists s JOIN spotify_links l ON l.user_id = s.user_id WHERE s.user_id = ?');
    $stmt->execute([$userId]);
    foreach ($stmt->fetchAll() as $s) {
        $key = $add($s['name'], (float) $s['weight']);
        if ($key !== null) {
            $artists[$key]['spotify'] = true;
            $artists[$key]['spotify_rank'] = $s['top_rank'] === null ? null : (int) $s['top_rank'];
            $artists[$key]['follows'] = (bool) $s['follows'];
            $artists[$key]['low'] = false; // still playing them
        }
    }

    uasort($artists, fn ($a, $b) => $b['weight'] <=> $a['weight']);
    return $artists;
}

/** Changes whenever the user's shows or ratings do, so a kept Discover page is worked out again. */
function taste_signature(int $userId): string
{
    $stmt = db()->prepare("SELECT COUNT(*), COALESCE(SUM(id), 0), COALESCE(SUM(rating), 0) FROM concerts WHERE user_id = ?");
    $stmt->execute([$userId]);
    $s = db()->prepare('SELECT synced_at FROM spotify_links WHERE user_id = ?');
    $s->execute([$userId]);
    return md5(implode('|', $stmt->fetch(PDO::FETCH_NUM)) . '|' . ($s->fetchColumn() ?: ''));
}

/**
 * Ticketmaster's artist (id, genre, sub-genre) for each name, from tm_artists or looked up, at most
 * $budget new lookups. key => row, or null where there's no such artist (or it wasn't looked up yet).
 */
function tm_artists_for(array $names, int $budget, ?int &$pending = 0): array
{
    $pending = 0;
    if (!$names) {
        return [];
    }
    $keys = array_keys($names);
    $in = implode(',', array_fill(0, count($keys), '?'));
    $stmt = db()->prepare("SELECT * FROM tm_artists WHERE artist_key IN ($in)");
    $stmt->execute($keys);
    $known = [];
    foreach ($stmt->fetchAll() as $row) {
        $known[$row['artist_key']] = $row;
    }

    $save = db()->prepare(
        'INSERT INTO tm_artists (artist_key, tm_id, name, genre_id, genre, subgenre_id, subgenre, checked_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE tm_id = VALUES(tm_id), name = VALUES(name), genre_id = VALUES(genre_id), genre = VALUES(genre),
           subgenre_id = VALUES(subgenre_id), subgenre = VALUES(subgenre), checked_at = VALUES(checked_at)'
    );
    $out = [];
    foreach ($names as $key => $name) {
        $row = $known[$key] ?? null;
        $stale = $row && strtotime($row['checked_at'] . ' UTC') < time() - TM_ARTIST_RECHECK;
        if ((!$row || $stale) && $budget > 0) {
            $budget--;
            $data = tm_get('attractions.json', [
                'apikey' => config('crowdnote', 'ticketmaster_key'), 'keyword' => $name, 'classificationName' => 'music', 'size' => 50,
            ]);
            if ($data !== null) { // null: Ticketmaster didn't answer; try again next time
                $a = matching_attraction($data['_embedded']['attractions'] ?? [], $name);
                $c = $a['classifications'][0] ?? [];
                $row = [
                    'artist_key' => $key, 'tm_id' => $a['id'] ?? null, 'name' => mb_substr($a['name'] ?? '', 0, 300),
                    'genre_id' => real_class($c['genre'] ?? null)['id'], 'genre' => real_class($c['genre'] ?? null)['name'],
                    'subgenre_id' => real_class($c['subGenre'] ?? null)['id'], 'subgenre' => real_class($c['subGenre'] ?? null)['name'],
                    'checked_at' => utc_now(),
                ];
                $save->execute(array_values($row));
            }
        } elseif (!$row) {
            $pending++;
        }
        $out[$key] = $row && $row['tm_id'] ? $row : null;
    }
    return $out;
}

/** Ticketmaster's "Undefined" and "Other" genres say nothing about taste. */
function real_class(?array $c): array
{
    $name = $c['name'] ?? '';
    return $name === '' || in_array(strtolower($name), ['undefined', 'other', 'music'], true)
        ? ['id' => '', 'name' => '']
        : ['id' => (string) ($c['id'] ?? ''), 'name' => $name];
}

/** The attraction named exactly $name that's likeliest the real artist (photo or not), or null. */
function matching_attraction(array $attractions, string $name): ?array
{
    $want = artist_key($name);
    $best = null;
    foreach ($attractions as $a) {
        if (artist_key($a['name'] ?? '') === $want && ($best === null || attraction_score($a) > attraction_score($best))) {
            $best = $a;
        }
    }
    return $best;
}

// ---------------------------------------------------------------- building the page

/** The user's Discover page: from discover_cache when it's still good, else worked out now. */
function discover_page(int $userId, array $area, bool $refresh): array
{
    spotify_sync_if_stale($userId);
    $sig = taste_signature($userId);
    $stmt = db()->prepare('SELECT built_at, payload FROM discover_cache WHERE user_id = ?');
    $stmt->execute([$userId]);
    $kept = $stmt->fetch();
    $page = $kept ? json_decode($kept['payload'], true) : null;
    $age = $kept ? time() - strtotime($kept['built_at'] . ' UTC') : PHP_INT_MAX;
    // a refresh is allowed once the page is a couple of minutes old
    // a page missing some artists (not looked up yet: there's a limit per visit) is only kept briefly
    $fresh = !empty($page['partial']) ? 120 : DISCOVER_FRESH;
    $usable = is_array($page) && ($page['sig'] ?? '') === $sig && $age < $fresh && !($refresh && $age > 120);
    if (!$usable) {
        $page = build_discover($userId, $area);
        $page['sig'] = $sig;
        if ($page['taste']['artists']) { // nothing to go on yet: don't keep it, the next show they add counts
            db()->prepare('REPLACE INTO discover_cache (user_id, built_at, payload) VALUES (?, ?, ?)')
                ->execute([$userId, utc_now(), json_encode($page)]);
        }
    }
    unset($page['sig'], $page['partial']);

    // leave out shows they've since added (got tickets), and ones that have happened
    $stmt = db()->prepare('SELECT artist, date FROM concerts WHERE user_id = ? AND date >= ?');
    $stmt->execute([$userId, gmdate('Y-m-d', time() - 86400)]);
    $have = [];
    foreach ($stmt->fetchAll() as $c) {
        $have[artist_key($c['artist']) . '|' . $c['date']] = true;
    }
    $today = gmdate('Y-m-d', time() - 86400);
    foreach ($page['sections'] as &$shows) {
        $shows = array_values(array_filter($shows, fn ($s) => $s['date'] >= $today && !isset($have[$s['key'] . '|' . $s['date']])));
    }
    return $page;
}

function build_discover(int $userId, array $area): array
{
    $taste = user_taste($userId);
    $liked = array_filter($taste, fn ($t) => !$t['low']);
    $top = array_slice($liked, 0, DISCOVER_TASTE_ARTISTS, true);
    $tm = tm_artists_for(array_map(fn ($t) => $t['name'], $top), DISCOVER_LOOKUPS, $pending);

    // sub-genres and genres, weighted by how much each artist is liked
    $subs = [];
    $genres = [];
    $subNames = [];
    foreach ($tm as $key => $row) {
        if (!$row) {
            continue;
        }
        $w = $top[$key]['weight'];
        if ($row['subgenre_id'] !== '') {
            $subs[$row['subgenre_id']] = ($subs[$row['subgenre_id']] ?? 0) + $w;
            $subNames[$row['subgenre_id']] = sound_label($row['genre'], $row['subgenre']);
        }
        if ($row['genre_id'] !== '') {
            $genres[$row['genre_id']] = ($genres[$row['genre_id']] ?? 0) + $w;
        }
    }
    arsort($subs);
    arsort($genres);
    $share = fn (array $weights) => array_map(fn ($w) => $w / max(1e-9, max($weights ?: [1])), $weights);
    $subShare = $share($subs);
    $genreShare = $share($genres);

    $base = [
        'apikey' => config('crowdnote', 'ticketmaster_key'),
        'geoPoint' => geohash($area['lat'], $area['lng']),
        'radius' => $area['radius_km'],
        'unit' => 'km',
        'startDateTime' => gmdate('Y-m-d\TH:i:s\Z'),
        'sort' => 'date,asc',
    ];

    // 1. the artists themselves, coming to town in the next year
    $byTmId = [];
    foreach ($tm as $key => $row) {
        if ($row) {
            $byTmId[$row['tm_id']] = $key;
        }
    }
    $favorites = [];
    foreach (array_chunk(array_keys($byTmId), 20) as $ids) {
        $data = tm_get('events.json', $base + [
            'attractionId' => implode(',', $ids), 'size' => 100,
            'endDateTime' => gmdate('Y-m-d\TH:i:s\Z', strtotime('+12 months')),
        ]);
        foreach ($data['_embedded']['events'] ?? [] as $e) {
            foreach ($e['_embedded']['attractions'] ?? [] as $a) {
                if (isset($byTmId[$a['id'] ?? ''])) {
                    $key = $byTmId[$a['id']];
                    $favorites[] = event_show($e, $a, favorite_reason($taste[$key]), $taste[$key]['weight']);
                    break;
                }
            }
        }
    }
    $favorites = one_per_artist($favorites);
    usort($favorites, fn ($a, $b) => $a['date'] <=> $b['date']);

    // 2. other shows in the sub-genres they like most, in the next 6 months
    $sound = [];
    $topSubs = array_slice(array_keys($subs), 0, 6);
    $filter = $topSubs ? ['subGenreId' => implode(',', $topSubs)] : ($genres ? ['genreId' => implode(',', array_slice(array_keys($genres), 0, 3))] : null);
    if ($filter) {
        $data = tm_get('events.json', $base + $filter + [
            'classificationName' => 'music', 'size' => 200,
            'endDateTime' => gmdate('Y-m-d\TH:i:s\Z', strtotime('+6 months')),
        ]);
        $skip = [];
        foreach ($taste as $key => $t) {
            $skip[$key] = true; // their own artists are in the first list, or not wanted (rated low)
        }
        foreach ($data['_embedded']['events'] ?? [] as $e) {
            $a = $e['_embedded']['attractions'][0] ?? null;
            if (!$a || isset($skip[artist_key($a['name'] ?? '')]) || is_tribute($e, $a)) {
                continue;
            }
            $c = $e['classifications'][0] ?? [];
            $sub = real_class($c['subGenre'] ?? null);
            $genre = real_class($c['genre'] ?? null);
            $score = 10 * ($subShare[$sub['id']] ?? 0) + 4 * ($genreShare[$genre['id']] ?? 0);
            if ($score <= 0) {
                continue;
            }
            // a known act (official links, touring) over a night with no name to it
            $score += 0.6 * min(5, count($a['externalLinks'] ?? [])) + min(3, ($a['upcomingEvents']['_total'] ?? 0) / 10);
            $days = (strtotime($e['dates']['start']['localDate'] ?? 'now') - time()) / 86400;
            $score += $days < 45 ? 1 : 0;
            $label = sound_label($genre['name'], $sub['name']);
            $sound[] = event_show($e, $a, sound_reason($label, $sub['id'] ?: null, $genre['id'], $tm, $taste, $a['id'] ?? ''), $score);
        }
        $sound = one_per_artist($sound);
        usort($sound, fn ($a, $b) => $b['score'] <=> $a['score']);
        $sound = array_slice($sound, 0, 24);
    }

    $strip = fn (array $shows) => array_map(function ($s) { unset($s['score']); return $s; }, $shows);
    return [
        'built_at' => gmdate('Y-m-d\TH:i:s\Z'),
        'partial' => $pending > 0,
        'taste' => [
            'artists' => array_values(array_map(fn ($t) => [
                'name' => $t['name'], 'seen' => $t['seen'], 'rating' => $t['rating'], 'spotify' => $t['spotify'],
            ], array_slice($liked, 0, 10))),
            'sounds' => array_slice(array_values(array_unique(array_map(fn ($id) => $subNames[$id], array_keys($subs)))), 0, 5),
        ],
        'sections' => ['favorites' => $strip(array_slice($favorites, 0, 24)), 'sound' => $strip($sound)],
    ];
}

/** Why an artist of theirs is on the list: "Seen them 3 times · Top 10 on your Spotify". */
function favorite_reason(array $t): string
{
    $parts = [];
    if ($t['rating'] !== null && $t['rating'] >= 4) {
        $parts[] = 'You gave them ' . rtrim(rtrim(number_format($t['rating'], 1), '0'), '.') . '★';
    } elseif ($t['seen'] > 1) {
        $parts[] = "You've seen them {$t['seen']} times";
    } elseif ($t['seen'] === 1) {
        $parts[] = "You've seen them";
    }
    if ($t['spotify_rank'] !== null && $t['spotify_rank'] <= 10) {
        $parts[] = 'Top 10 on your Spotify';
    } elseif ($t['spotify_rank'] !== null) {
        $parts[] = 'One of your top artists on Spotify';
    } elseif ($t['follows']) {
        $parts[] = 'You follow them on Spotify';
    }
    return $parts ? implode(' · ', $parts) : "You've got tickets to see them";
}

/**
 * "Indie pop, like Metric and The Beaches": two of the user's own artists in the same sub-genre (or
 * genre). Which two turns with the show, so a long list doesn't name the same pair every time.
 */
function sound_reason(string $label, ?string $subId, string $genreId, array $tm, array $taste, string $showArtist): string
{
    $like = [];
    foreach ($tm as $key => $row) {
        if ($row && ($subId ? $row['subgenre_id'] === $subId : $row['genre_id'] === $genreId)) {
            $like[] = $taste[$key]['name'];
        }
    }
    if (!$like) {
        return $label ? "$label, a sound you like" : 'A sound you like';
    }
    if (count($like) > 2) {
        $like = array_slice($like, 0, 6); // their strongest
        $start = crc32($showArtist) % count($like);
        $like = [$like[$start], $like[($start + 1) % count($like)]];
    }
    return ($label ? "$label, like " : 'Like ') . implode(' and ', $like);
}

/**
 * A sub-genre as people say it. Ticketmaster files pop rock as genre Rock, sub-genre "Pop", which
 * read alone sounds like Top 40: a sub-genre that's just another genre's name is put with its genre.
 */
function sound_label(string $genre, string $sub): string
{
    if ($sub === '' || strcasecmp($sub, $genre) === 0) {
        return $genre;
    }
    $broad = ['pop', 'rock', 'alternative', 'dance', 'electronic', 'metal', 'folk', 'country', 'jazz', 'blues', 'latin', 'punk', 'soul'];
    if ($genre !== '' && in_array(strtolower($sub), $broad, true) && !str_contains(strtolower($genre), '/')) {
        return $sub . ' ' . strtolower($genre); // Rock / Pop → "Pop rock"
    }
    return ucfirst(strtolower($sub)) === $sub ? $sub : ucfirst(strtolower($sub)); // "Alternative Rock" → "Alternative rock"
}

/** Ticketmaster marks tribute acts (subType "Tribute Band"); the name often says so too. */
function is_tribute(array $event, array $artist): bool
{
    foreach (array_merge($artist['classifications'] ?? [], $event['classifications'] ?? []) as $c) {
        if (stripos($c['subType']['name'] ?? '', 'tribute') !== false || stripos($c['type']['name'] ?? '', 'tribute') !== false) {
            return true;
        }
    }
    return (bool) preg_match(TRIBUTE_RE, ($event['name'] ?? '') . ' ' . ($artist['name'] ?? ''));
}

/** What the app shows of a Ticketmaster event. */
function event_show(array $e, array $artist, string $reason, float $score): array
{
    $venue = $e['_embedded']['venues'][0] ?? [];
    $others = [];
    foreach ($e['_embedded']['attractions'] ?? [] as $a) {
        if (($a['id'] ?? '') !== ($artist['id'] ?? '') && count($others) < 3) {
            $others[] = $a['name'] ?? '';
        }
    }
    $name = (string) ($artist['name'] ?? '');
    $price = $e['priceRanges'][0] ?? null;
    return [
        'id' => (string) ($e['id'] ?? ''),
        'key' => artist_key($name),
        'artist_id' => (string) ($artist['id'] ?? ''),
        'artist' => $name,
        'with' => implode(' & ', array_filter($others)),
        // the event's own name only when it says more than the artist's ("Arkells: The Rally Tour")
        'title' => artist_key($e['name'] ?? '') !== artist_key($name) ? (string) ($e['name'] ?? '') : '',
        'date' => (string) ($e['dates']['start']['localDate'] ?? ''),
        'time' => substr((string) ($e['dates']['start']['localTime'] ?? ''), 0, 5),
        'venue' => (string) ($venue['name'] ?? ''),
        'city' => venue_place($venue),
        'image' => largest_image(real_photos($artist['images'] ?? [])) ?? largest_image(real_photos($e['images'] ?? [])) ?? '',
        'url' => preg_match('#^https://#', $e['url'] ?? '') ? $e['url'] : '',
        'price' => $price && isset($price['min']) ? ['min' => (float) $price['min'], 'currency' => (string) ($price['currency'] ?? '')] : null,
        'status' => (string) ($e['dates']['status']['code'] ?? ''),
        'more_dates' => 0,
        'reason' => $reason,
        'score' => $score,
    ];
}

/** Several nights of the same artist become one card, the first night, with "+N more dates". Cancelled shows go. */
function one_per_artist(array $shows): array
{
    usort($shows, fn ($a, $b) => $a['date'] <=> $b['date']);
    $out = [];
    foreach ($shows as $s) {
        if ($s['status'] === 'cancelled' || $s['date'] === '') {
            continue;
        }
        $k = $s['artist_id'] ?: $s['key'];
        if (isset($out[$k])) {
            $out[$k]['more_dates']++;
            continue;
        }
        $out[$k] = $s;
    }
    return array_values($out);
}
