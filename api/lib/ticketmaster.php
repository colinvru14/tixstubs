<?php
/**
 * Turns a pasted Ticketmaster (or Live Nation) event link into concert details.
 *
 * The number at the end of an event link is not the Discovery API's event id, so it can't be looked up
 * directly. Instead we read the name and date out of the link text, search the Discovery API for them
 * and keep the event whose own link carries the same id. Ticketmaster removes events from the API once
 * they're over, so for past shows we fall back to the link text, using the API's artist list to tell
 * where the artist's name ends.
 */
require_once __DIR__ . '/artists.php';

const TM_API = 'https://app.ticketmaster.com/discovery/v2/';

/** US states and Canadian provinces as they appear in link slugs ("new-york"), longest first. */
const TM_REGIONS = [
    'district-of-columbia', 'newfoundland-and-labrador', 'prince-edward-island', 'northwest-territories',
    'british-columbia', 'new-brunswick', 'nova-scotia', 'new-hampshire', 'new-jersey', 'new-mexico',
    'new-york', 'north-carolina', 'north-dakota', 'rhode-island', 'south-carolina', 'south-dakota',
    'west-virginia', 'alabama', 'alaska', 'arizona', 'arkansas', 'california', 'colorado', 'connecticut',
    'delaware', 'florida', 'georgia', 'hawaii', 'idaho', 'illinois', 'indiana', 'iowa', 'kansas', 'kentucky',
    'louisiana', 'maine', 'maryland', 'massachusetts', 'michigan', 'minnesota', 'mississippi', 'missouri',
    'montana', 'nebraska', 'nevada', 'ohio', 'oklahoma', 'oregon', 'pennsylvania', 'tennessee', 'texas',
    'utah', 'vermont', 'virginia', 'washington', 'wisconsin', 'wyoming', 'alberta', 'manitoba', 'ontario',
    'quebec', 'saskatchewan', 'yukon', 'nunavut',
];

/** Words that end a tour or show name in a slug, so what follows them is the city. */
const TM_NAME_ENDINGS = ['tour', 'live', 'concert', 'show', 'experience', 'tickets', 'night', 'nights'];

/**
 * Finds a Ticketmaster event link in pasted text (a bare link, or a share message containing one).
 * Returns ['id', 'host', 'words' (slug words before the date), 'date' (YYYY-MM-DD or null), 'region'], or null.
 */
function tm_parse_link(string $text): ?array
{
    if (!preg_match('#https?://[^\s<>"\']+#i', $text, $m)) {
        return null;
    }
    $url = rtrim($m[0], '.,;:!?)]');
    $parts = parse_url($url);
    $host = strtolower($parts['host'] ?? '');

    // Affiliate and tracking links wrap the real link in a query parameter.
    if (!tm_is_host($host)) {
        parse_str($parts['query'] ?? '', $query);
        foreach (['u', 'url', 'link', 'destination'] as $param) {
            if (is_string($query[$param] ?? null) && preg_match('#^https?://#i', $query[$param])) {
                return tm_parse_link($query[$param]);
            }
        }
        return null;
    }

    $path = rawurldecode($parts['path'] ?? '');
    if (preg_match('#/event/([a-z0-9-]+)/(\d+)/?$#i', $path, $m)) {
        // ticketmaster.de style: /event/<name>-tickets/<id>, no date in the link
        $slug = preg_replace('/-tickets$/i', '', $m[1]);
        $id = $m[2];
    } elseif (preg_match('#(?:^|/)(?:([a-z0-9-]+)/)?event/([a-z0-9]+)/?$#i', $path, $m)) {
        // ticketmaster.com style: /<name>-<city>-<state>-MM-DD-YYYY/event/<id>
        $slug = $m[1];
        $id = $m[2];
    } else {
        return null;
    }

    $slug = strtolower(trim($slug, '-'));
    $date = null;
    if (preg_match('/^(.*?)-?(\d{1,2})-(\d{1,2})-(\d{4})$/', $slug, $d)) {
        $slug = $d[1];
        // The US and Canadian sites write month-day; the others (UK, Ireland, Australia...) day-month.
        $monthFirst = (bool) preg_match('/(^|\.)(ticketmaster|livenation)\.(com|ca)$/', $host);
        [$a, $b] = [(int) $d[2], (int) $d[3]];
        [$month, $day] = $monthFirst ? [$a, $b] : [$b, $a];
        if (!checkdate($month, $day, (int) $d[4])) {
            [$month, $day] = [$day, $month];
        }
        if (checkdate($month, $day, (int) $d[4])) {
            $date = sprintf('%04d-%02d-%02d', $d[4], $month, $day);
        }
    }

    $region = null;
    foreach (TM_REGIONS as $r) {
        if (str_ends_with($slug, '-' . $r)) {
            $region = $r;
            $slug = substr($slug, 0, -strlen($r) - 1);
            break;
        }
    }

    $words = array_values(array_filter(explode('-', $slug), fn ($w) => $w !== ''));
    return ['id' => $id, 'host' => $host, 'words' => $words, 'date' => $date, 'region' => $region];
}

function tm_is_host(string $host): bool
{
    return (bool) preg_match('/(^|\.)(ticketmaster|livenation)\.[a-z]{2,3}(\.[a-z]{2})?$/', $host);
}

/**
 * Looks a parsed link up on Ticketmaster. Returns
 *   ['match' => 'event', 'concert' => [...]]  when the event is found (upcoming shows), or
 *   ['match' => 'link',  'concert' => [...]]  filled in from the link text (past shows, or no API key).
 */
function tm_concert_from_link(array $link): array
{
    $key = config('crowdnote', 'ticketmaster_key');
    if ($key) {
        $event = tm_find_event($link, $key);
        if ($event) {
            return ['match' => 'event', 'concert' => tm_event_to_concert($event)];
        }
    }
    return ['match' => 'link', 'concert' => tm_concert_from_words($link, $key)];
}

/** Searches the Discovery API for the event and returns it only if its link has the same id. */
function tm_find_event(array $link, string $key): ?array
{
    $words = $link['words'];
    if (!$words) {
        return null;
    }
    // With a date the results are few, so a short keyword finds it; without one, search with the full name.
    $keywords = $link['date']
        ? [array_slice($words, 0, 2), array_slice($words, 0, max(1, count($words) - 1)), $words]
        : [$words, array_slice($words, 0, max(1, count($words) - 1)), array_slice($words, 0, 2)];
    $tried = [];
    foreach ($keywords as $kw) {
        $kw = implode(' ', $kw);
        if (isset($tried[$kw]) || count($tried) >= 3) {
            continue;
        }
        $tried[$kw] = true;
        $params = ['apikey' => $key, 'keyword' => $kw, 'size' => 100];
        if ($link['date']) {
            // Late shows can start after midnight, so include the next morning.
            $next = (new DateTime($link['date']))->modify('+1 day')->format('Y-m-d');
            $params['localStartDateTime'] = "{$link['date']}T00:00:00,{$next}T06:00:00";
        }
        $data = tm_get('events.json', $params);
        foreach ($data['_embedded']['events'] ?? [] as $event) {
            if (preg_match('#/' . preg_quote($link['id'], '#') . '(?:[/?\#]|$)#i', $event['url'] ?? '')) {
                return $event;
            }
        }
    }
    return null;
}

function tm_event_to_concert(array $event): array
{
    $attraction = $event['_embedded']['attractions'][0] ?? null;
    $venue = $event['_embedded']['venues'][0] ?? [];
    $location = implode(', ', array_filter([$venue['name'] ?? '', $venue['city']['name'] ?? '']));
    return [
        'artist' => $attraction['name'] ?? ($event['name'] ?? ''),
        'date' => $event['dates']['start']['localDate'] ?? '',
        'location' => $location,
        'cover_img' => largest_image($attraction['images'] ?? []) ?? largest_image($event['images'] ?? []) ?? '',
    ];
}

/** Builds a concert from the link text alone, using the API's artist list to find the artist's name. */
function tm_concert_from_words(array $link, ?string $key): array
{
    $words = $link['words'];
    $artist = null;
    $artistWords = 0;
    if ($key && $words) {
        [$artist, $artistWords] = tm_find_artist($words, $key);
    }

    $rest = array_slice($words, $artistWords);
    if ($artist) {
        // What follows the artist is "<tour name> <city>" or just "<city>": the city starts after the
        // last word that typically ends a tour name.
        $cityStart = 0;
        foreach ($rest as $i => $w) {
            if (in_array($w, TM_NAME_ENDINGS, true) || preg_match('/^\d{2,4}$/', $w)) {
                $cityStart = $i + 1;
            }
        }
        $city = array_slice($rest, $cityStart);
        if ($cityStart === 0 && count($city) > 2) {
            $city = array_slice($city, -1); // no tour-name ending: guess the last word is the city
        }
    } else {
        $city = [];
    }
    $place = array_filter([tm_title(implode(' ', $city)), $link['region'] ? tm_title(str_replace('-', ' ', $link['region'])) : '']);

    return [
        'artist' => $artist['name'] ?? tm_title(implode(' ', $words)),
        'date' => $link['date'] ?? '',
        'location' => implode(', ', $place),
        'cover_img' => $artist ? (largest_image($artist['images'] ?? []) ?? '') : '',
    ];
}

/**
 * Finds the music artist whose name is the longest run of words at the start of the slug.
 * Returns [attraction or null, number of slug words it covers]. $kind can also be 'sports', for teams.
 */
function tm_find_artist(array $words, string $key, string $kind = 'music'): array
{
    $keywords = [array_slice($words, 0, 2), array_slice($words, 0, 1), array_slice($words, 0, 3)];
    $tried = [];
    foreach ($keywords as $kw) {
        $kw = implode(' ', $kw);
        if (isset($tried[$kw]) || in_array($kw, ['the', 'a', 'an'], true)) {
            continue;
        }
        $tried[$kw] = true;
        $data = tm_get('attractions.json', [
            'apikey' => $key, 'keyword' => $kw, 'classificationName' => $kind, 'size' => 100,
        ]);
        $best = null;
        $bestLen = 0;
        foreach ($data['_embedded']['attractions'] ?? [] as $a) {
            $name = tm_slug_words($a['name'] ?? '');
            $n = count($name);
            if ($n <= count($words) && array_slice($words, 0, $n) === $name
                && ($n > $bestLen || ($n === $bestLen && attraction_score($a) > attraction_score($best)))) {
                [$best, $bestLen] = [$a, $n];  // same name twice: the likelier real artist
            }
        }
        if ($best) {
            return [$best, $bestLen];
        }
    }
    return [null, 0];
}

/** "Florence + The Machine" → ['florence', 'the', 'machine'], the way Ticketmaster writes it in links. */
function tm_slug_words(string $name): array
{
    $ascii = iconv('UTF-8', 'ASCII//TRANSLIT//IGNORE', $name);
    $ascii = strtolower(str_replace("'", '', $ascii !== false ? $ascii : $name));
    return array_values(array_filter(preg_split('/[^a-z0-9]+/', $ascii), fn ($w) => $w !== ''));
}

function tm_title(string $s): string
{
    return ucwords($s);
}

/**
 * GETs a Discovery API document. Ticketmaster allows 5 requests a second, so calls are spaced out,
 * and a "too many requests" answer is retried once.
 */
function tm_get(string $path, array $params): ?array
{
    static $last = 0.0;
    for ($attempt = 0; $attempt < 2; $attempt++) {
        $wait = $last + 0.22 - microtime(true);
        if ($wait > 0) {
            usleep((int) ($wait * 1e6));
        }
        $last = microtime(true);
        $ch = curl_init(TM_API . $path . '?' . http_build_query($params));
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT => 10,
            CURLOPT_HTTPHEADER => ['Accept: application/json'],
            CURLOPT_USERAGENT => 'CrowdNote',
        ]);
        $body = curl_exec($ch);
        $code = curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
        curl_close($ch);
        if ($code === 429) {
            usleep(1100000);
            continue;
        }
        if ($body === false || $code < 200 || $code >= 300) {
            return null;
        }
        $data = json_decode((string) $body, true);
        return is_array($data) ? $data : null;
    }
    return null;
}
