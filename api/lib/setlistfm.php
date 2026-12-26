<?php
/**
 * setlist.fm: what a band played at a show, and what it usually plays. Its terms ask for a link back
 * wherever its setlists are shown, so everything here comes with the page's url.
 * Config: setlistfm_key; setlistfm_url (optional) points the tests at a stand-in.
 */

const SETLIST_AVERAGE_SHOWS = 20;   // how many recent shows the average is made from
const SETLIST_CACHE_DAYS = 7;

/** A setlist.fm answer, or null if there's no key, nothing found, or it didn't answer. */
function setlistfm(string $path, array $query, ?int &$code = null, ?array &$error = null): ?array
{
    $code = 0; // the HTTP status, to tell "nothing found" (404) from trouble
    $key = config('crowdnote', 'setlistfm_key');
    if (!$key) {
        return null;
    }
    $base = config('crowdnote', 'setlistfm_url', 'https://api.setlist.fm/rest/1.0');
    return fetch_json("$base/$path?" . http_build_query($query), ['x-api-key: ' . $key], $code, $error);
}

/** Artists by name, best match first; null if it couldn't be asked (or it knows none). */
function setlistfm_artists(string $name): ?array
{
    return setlistfm('search/artists', ['artistName' => $name, 'p' => 1, 'sort' => 'relevance'])['artist'] ?? null;
}

/** The songs of one setlist.fm setlist: [{name, info, encore}]. Intro tapes are left out. */
function setlist_songs(array $setlist): array
{
    $songs = [];
    foreach ($setlist['sets']['set'] ?? [] as $set) {
        foreach ($set['song'] ?? [] as $song) {
            if (($song['name'] ?? '') !== '' && empty($song['tape'])) {
                $songs[] = ['name' => $song['name'], 'info' => $song['info'] ?? '', 'encore' => !empty($set['encore'])];
            }
        }
    }
    return $songs;
}

/**
 * The average setlist from some shows' songs (setlist_songs of each): as many songs as they usually
 * play, the most often played ones, in the order they usually come.
 * → [{name, share: 0 to 1 of the shows, encore}]
 */
function average_setlist(array $shows): array
{
    $seen = [];
    $total = 0;
    foreach ($shows as $songs) {
        $total += count($songs);
        $last = max(1, count($songs) - 1);
        $tonight = [];
        foreach ($songs as $i => $song) {
            $key = band_key($song['name']);
            if (isset($tonight[$key])) {
                continue; // a reprise
            }
            $tonight[$key] = true;
            $seen[$key] ??= ['name' => $song['name'], 'shows' => 0, 'place' => 0.0, 'encores' => 0];
            $seen[$key]['shows']++;
            $seen[$key]['place'] += $i / $last;
            $seen[$key]['encores'] += $song['encore'] ? 1 : 0;
        }
    }
    if (!$shows) {
        return [];
    }
    $seen = array_values($seen);
    usort($seen, fn ($a, $b) => $b['shows'] <=> $a['shows']);
    $usual = array_slice($seen, 0, max(1, (int) round($total / count($shows))));
    usort($usual, fn ($a, $b) => $a['place'] / $a['shows'] <=> $b['place'] / $b['shows']);
    return array_map(fn ($s) => [
        'name' => $s['name'],
        'share' => round($s['shows'] / count($shows), 2),
        'encore' => $s['encores'] * 2 > $s['shows'],
    ], $usual);
}

/**
 * A band's average setlist, kept for SETLIST_CACHE_DAYS.
 * → {songs, shows, from, to, url}; songs is empty if setlist.fm has none, null result if it couldn't be asked.
 */
function band_setlist(string $name): ?array
{
    $key = band_key($name);
    $stmt = db()->prepare('SELECT payload, checked_at FROM band_setlists WHERE artist_key = ?');
    $stmt->execute([$key]);
    $kept = $stmt->fetch();
    if ($kept && strtotime($kept['checked_at'] . ' UTC') > time() - SETLIST_CACHE_DAYS * 86400) {
        return json_decode($kept['payload'], true);
    }
    $old = $kept ? json_decode($kept['payload'], true) : null; // better than nothing if it doesn't answer

    $artists = setlistfm_artists($name);
    if ($artists === null) {
        return $old;
    }
    $artist = null;
    foreach ($artists as $a) {
        if (band_key($a['name'] ?? '') === $key && !empty($a['mbid'])) {
            $artist = $a;
            break;
        }
    }
    $shows = [];
    $dates = [];
    if ($artist) {
        for ($page = 1; $page <= 3 && count($shows) < SETLIST_AVERAGE_SHOWS; $page++) {
            $data = setlistfm('artist/' . rawurlencode($artist['mbid']) . '/setlists', ['p' => $page]);
            if ($data === null) {
                if ($page === 1) {
                    return $old;
                }
                break; // past the last page
            }
            foreach ($data['setlist'] ?? [] as $setlist) {
                $songs = setlist_songs($setlist);
                $date = DateTime::createFromFormat('!d-m-Y', (string) ($setlist['eventDate'] ?? ''));
                // very short ones are TV spots, or not filled in yet
                if (count($songs) >= 4 && $date && count($shows) < SETLIST_AVERAGE_SHOWS) {
                    $shows[] = $songs;
                    $dates[] = $date->format('Y-m-d');
                }
            }
            if ($page * ($data['itemsPerPage'] ?? 20) >= ($data['total'] ?? 0)) {
                break;
            }
        }
    }
    $url = (string) ($artist['url'] ?? '');
    $result = [
        'songs' => average_setlist($shows),
        'shows' => count($shows),
        'from' => $dates ? min($dates) : null,
        'to' => $dates ? max($dates) : null,
        'url' => str_starts_with($url, 'https://www.setlist.fm/') ? $url : 'https://www.setlist.fm/',
    ];
    db()->prepare('REPLACE INTO band_setlists (artist_key, payload, checked_at) VALUES (?, ?, ?)')
        ->execute([$key, json_encode($result), gmdate('Y-m-d H:i:s')]);
    return $result;
}
