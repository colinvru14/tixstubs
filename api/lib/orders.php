<?php
/**
 * Turns rows of a Ticketmaster "My Tickets → Past Events" page (event title, date, venue) into concerts
 * and festivals. The page lists every kind of event, so each row is also sorted into concert, festival,
 * sport or other, and the person picks what to keep.
 */
require_once __DIR__ . '/ticketmaster.php';

/** "OSHEAGA 2026 - 3-JOURS", "... - SAMEDI", "... - WEEKEND PASS": the part after the dash is a pass. */
const TM_FESTIVAL_PASS = '/\s[-–]\s*(\d+)?-?\s*(jours?|days?|day pass|weekend|samedi|dimanche|vendredi|saturday|sunday|friday|ga|vip)(\s+pass)?\s*$/i';

/**
 * Returns the events for one row of the page, usually one. A co-headlined show ("THE TEA PARTY,
 * HEADSTONES & FINGER ELEVEN") becomes one concert per headliner, each with its own photo.
 * Each event: ['kind' => concert|festival|sport|other, 'name', 'date', 'end_date', 'location',
 * 'cover_img', 'thumb' (a small version of the photo for the review list), 'shared_with' (the other
 * headliners' names, or [])].
 */
function tm_order_to_events(string $title, string $date, string $venue, ?string $key): array
{
    $title = trim(preg_replace('/\s+/', ' ', $title));
    $location = implode(', ', array_filter([$venue, $key && $venue !== '' ? tm_venue_city($venue, $key) : '']));
    $event = ['kind' => 'other', 'name' => tm_title_case($title), 'date' => $date, 'end_date' => $date,
              'location' => $location, 'cover_img' => '', 'thumb' => '', 'shared_with' => []];

    // Team names either side of "vs."/"at", and a few other sports titles.
    if (preg_match('/\s(vs\.?|v\.|at)\s|\bpanda game\b|^(first|second|conference|final) round\b|\bplayoffs?\b|\bface-off\b/i', $title)) {
        $event['kind'] = 'sport';
        return [$event];
    }

    $festival = preg_match('/\bfest(ival)?\b/i', $title) || preg_match(TM_FESTIVAL_PASS, $title);
    if (preg_match(TM_FESTIVAL_PASS, $title, $m) && (int) ($m[1] ?? 0) > 1) {
        $event['end_date'] = (new DateTime($date))->modify('+' . ((int) $m[1] - 1) . ' days')->format('Y-m-d');
    }

    $head = tm_order_headline($title);
    $words = tm_slug_words($head);
    [$artist, $used] = $key && $words ? tm_find_artist($words, $key) : [null, 0];

    if ($festival) {
        $event['kind'] = 'festival';
        $year = preg_match('/\b(20\d\d)\b/', $head, $y) ? ' ' . $y[1] : '';
        $event['name'] = $artist ? $artist['name'] . $year : tm_title_case($head);
        return [tm_with_photo($event, $artist)];
    }
    if (!$artist) {
        return [$event];
    }

    $acts = tm_order_acts($head, $words, $artist, $used, $key);
    $names = array_column($acts, 'name');
    $events = [];
    foreach ($acts as $i => $act) {
        $events[] = tm_with_photo(array_merge($event, [
            'kind' => 'concert',
            'name' => $act['name'],
            'shared_with' => array_values(array_diff_key($names, [$i => true])),
        ]), $act['attraction']);
    }
    return $events;
}

function tm_with_photo(array $event, ?array $attraction): array
{
    if ($attraction) {
        $event['cover_img'] = largest_image($attraction['images'] ?? []) ?? '';
        $event['thumb'] = small_image($attraction['images'] ?? []) ?? '';
    }
    return $event;
}

/** The act names at the start of a title: "SUM 41: TOUR OF THE SETTING SUM" → "SUM 41". */
function tm_order_headline(string $title): string
{
    if (preg_match('/^(.+?)\s+presents?:/i', $title, $m)) {         // "THE BLACK CROWES PRESENT: SHAKE ..."
        $title = $m[1];
    } elseif (preg_match('/^.+?\s+presents\s+(.+)$/i', $title, $m)) { // "KROCK PRESENTS ALICE IN CHAINS ..."
        $title = $m[1];
    }
    $parts = preg_split('/\s+[-–]\s+|:\s*|\s+(?:live in concert|with special guests?|with)\b/i', $title);
    return trim($parts[0]);
}

/**
 * The headliner plus any co-headliners joined by "&", ",", "+", "and" or "x"
 * ("THE TEA PARTY, HEADSTONES & FINGER ELEVEN"), as [['name' => ..., 'attraction' => ... or null], ...]
 * with each name as Ticketmaster writes it. Acts after "with" are openers and aren't included.
 */
function tm_order_acts(string $head, array $words, array $artist, int $used, ?string $key): array
{
    $acts = [['name' => $artist['name'], 'attraction' => $artist]];
    $rest = array_slice($words, $used);
    $coBill = preg_match('/[,&+]|\s(and|x)\s/i', $head);
    while ($rest && $coBill && count($acts) < 6) {
        while ($rest && in_array($rest[0], ['and', 'x'], true)) {
            array_shift($rest);
        }
        if (!$rest) {
            break;
        }
        [$next, $n] = tm_find_artist($rest, $key);
        if (!$next) {
            $acts[] = ['name' => tm_title_case(implode(' ', $rest)), 'attraction' => null];
            break;
        }
        $acts[] = ['name' => $next['name'], 'attraction' => $next];
        $rest = array_slice($rest, $n);
    }
    return $acts;
}

/** City of a venue by its exact name, through the Discovery API ("Centre Bell" → "Montreal"). */
function tm_venue_city(string $venue, string $key): string
{
    static $cache = [];
    if (!array_key_exists($venue, $cache)) {
        $cache[$venue] = '';
        $data = tm_get('venues.json', ['apikey' => $key, 'keyword' => $venue, 'size' => 20]);
        foreach ($data['_embedded']['venues'] ?? [] as $v) {
            if (tm_slug_words($v['name'] ?? '') === tm_slug_words($venue)) {
                $cache[$venue] = $v['city']['name'] ?? '';
                break;
            }
        }
    }
    return $cache[$venue];
}

/** "DR. JORDAN B. PETERSON" → "Dr. Jordan B. Peterson" (only when the title is all capitals). */
function tm_title_case(string $s): string
{
    if ($s !== mb_strtoupper($s)) {
        return $s;
    }
    $s = mb_convert_case(mb_strtolower($s), MB_CASE_TITLE);
    $s = preg_replace_callback('/(?<=\s)(Vs\.?|V\.|At|Of|And|The|In)(?=\s)/', fn ($m) => strtolower($m[1]), $s); // "Lions vs. Titans"
    return preg_replace_callback('/\b(\d+)(S|Th|St|Nd|Rd)\b/', fn ($m) => $m[1] . strtolower($m[2]), $s);        // "67s", "4th"
}
