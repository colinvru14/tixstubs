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
 * Returns ['kind' => concert|festival|sport|other, 'name', 'date', 'end_date', 'location', 'cover_img',
 *          'thumb' (a small version of the photo for the review list)].
 */
function tm_order_to_event(string $title, string $date, string $venue, ?string $key): array
{
    $title = trim(preg_replace('/\s+/', ' ', $title));
    $location = implode(', ', array_filter([$venue, $key && $venue !== '' ? tm_venue_city($venue, $key) : '']));
    $event = ['kind' => 'other', 'name' => tm_title_case($title), 'date' => $date, 'end_date' => $date,
              'location' => $location, 'cover_img' => '', 'thumb' => ''];

    // Team names either side of "vs."/"at", and a few other sports titles.
    if (preg_match('/\s(vs\.?|v\.|at)\s|\bpanda game\b|^(first|second|conference|final) round\b|\bplayoffs?\b|\bface-off\b/i', $title)) {
        $event['kind'] = 'sport';
        return $event;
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
    } elseif ($artist) {
        $event['kind'] = 'concert';
        $event['name'] = implode_acts(tm_order_acts($head, $words, $artist, $used, $key));
    }
    if ($artist) {
        $event['cover_img'] = largest_image($artist['images'] ?? []) ?? '';
        $event['thumb'] = small_image($artist['images'] ?? []) ?? '';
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
 * ("THE TEA PARTY, HEADSTONES & FINGER ELEVEN"), each with its name as Ticketmaster writes it.
 */
function tm_order_acts(string $head, array $words, array $artist, int $used, ?string $key): array
{
    $acts = [$artist['name']];
    $rest = array_slice($words, $used);
    $coBill = preg_match('/[,&+]|\s(and|x)\s/i', $head);
    while ($rest && $coBill && count($acts) < 4) {
        while ($rest && in_array($rest[0], ['and', 'x'], true)) {
            array_shift($rest);
        }
        if (!$rest) {
            break;
        }
        [$next, $n] = tm_find_artist($rest, $key);
        if (!$next) {
            $acts[] = tm_title_case(implode(' ', $rest));
            break;
        }
        $acts[] = $next['name'];
        $rest = array_slice($rest, $n);
    }
    return $acts;
}

function implode_acts(array $acts): string
{
    $last = array_pop($acts);
    return $acts ? implode(', ', $acts) . ' & ' . $last : $last;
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
