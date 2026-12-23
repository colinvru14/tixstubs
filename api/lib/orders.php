<?php
/**
 * Turns rows of a Ticketmaster "My Tickets → Past Events" page (event title, date, venue) into concerts
 * and festivals. The page lists every kind of event, so each row is also sorted into concert, festival,
 * sport or other. The person picks what to keep, except sports, which the app leaves out.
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
function tm_order_to_events(string $title, string $date, string $venue, ?string $key, string $city = ''): array
{
    $title = trim(preg_replace('/\s+/', ' ', $title));
    // StubHub names the city; for Ticketmaster rows, look it up from the venue.
    if ($city === '' && $key && $venue !== '') {
        $city = tm_venue_city($venue, $key);
    }
    $location = implode(', ', array_filter([$venue, $city]));
    $event = ['kind' => 'other', 'name' => tm_title_case($title), 'date' => $date, 'end_date' => $date,
              'location' => $location, 'cover_img' => '', 'thumb' => '', 'shared_with' => []];

    if (tm_title_is_sport($title)) {
        $event['kind'] = 'sport';
        return [$event];
    }

    // "... - 3 Day Pass (July 31 - August 2, 2026)": the pass is at the end once the dates are set aside.
    $bare = trim(preg_replace('/\s*\([^)]*\)\s*$/', '', $title));
    $festival = preg_match('/\bfest(ival)?\b/i', $title) || preg_match(TM_FESTIVAL_PASS, $bare);
    if (($end = tm_end_date_in_title($title, $date)) !== null) {
        $event['end_date'] = $end;
    } elseif (preg_match(TM_FESTIVAL_PASS, $bare, $m) && (int) ($m[1] ?? 0) > 1) {
        $event['end_date'] = (new DateTime($date))->modify('+' . ((int) $m[1] - 1) . ' days')->format('Y-m-d');
    }

    $head = tm_order_headline($title);
    $words = tm_slug_words($head);
    [$artist, $used] = $key && $words ? tm_find_artist($words, $key) : [null, 0];

    if ($festival) {
        $event['kind'] = 'festival';
        // "OSHEAGA 2026" whichever site it came from, so the same festival is spotted as already added.
        $name = $artist ? $artist['name'] : tm_title_case(trim(preg_replace('/\b20\d\d\b/', '', $head)));
        $event['name'] = $name . ' ' . substr($date, 0, 4);
        return [tm_with_photo($event, $artist)];
    }
    if (!$artist) {
        // Not a music act: a team or a league by its own name ("Montreal Canadiens") is still sport.
        // One-word names are too easily something else.
        [$team, $n] = $key && count($words) > 1 ? tm_find_artist($words, $key, 'sports') : [null, 0];
        if ($team && $n > 1) {
            $event['kind'] = 'sport';
        }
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

/**
 * Whether a title alone says it's sport: teams either side of "vs."/"at", or a sports word. Sports can't
 * be picked in the app, so anything that reads like a show ("Panic! At The Disco", "MUSE AT THE BELL
 * CENTRE", "STAR WARS VS. STAR TREK IN CONCERT") isn't called sport here.
 */
function tm_title_is_sport(string $title): bool
{
    if (preg_match('/\b(in concert|concerts?|tour|orchestra|symphony|symphonique|fest(ival)?|live (at|from|in))\b/i', $title)) {
        return false;
    }
    if (preg_match('/\s(vs\.?|v\.)\s|\bpanda game\b|^(first|second|conference|final) round\b|\bplayoffs?\b|\bface-off\b'
        . '|\b(NHL|NBA|WNBA|NFL|CFL|MLB|MLS|AHL|OHL|WHL|QMJHL|PWHL|UFC|WWE)\b|\bmonster jam\b|\bgrand prix\b|\bhome opener\b/i', $title)) {
        return true;
    }
    return preg_match('/\sat\s+(.+)$/i', $title, $m)
        && !preg_match('/^the\b|\b(arena|stadium|stade|cent(re|er)|theat(re|er)|hall|park|parc|place|garden|gardens|amphitheat(re|er)|club|casino|bowl|night|sea)\b/i', $m[1]);
}

function tm_with_photo(array $event, ?array $attraction): array
{
    if ($attraction) {
        $event['cover_img'] = largest_image($attraction['images'] ?? []) ?? '';
        $event['thumb'] = small_image($attraction['images'] ?? []) ?? '';
    }
    return $event;
}

/**
 * The end date written in a title, "(July 31 - August 2, 2026)" or "(Jul 31 - Aug 2)", if it's on or
 * after the start date; otherwise null.
 */
function tm_end_date_in_title(string $title, string $start): ?string
{
    if (!preg_match('/\(\s*[a-z]+\.?\s+\d{1,2}\s*[-–]\s*([a-z]+)\.?\s+(\d{1,2})(?:,?\s*(\d{4}))?\s*\)/i', $title, $m)) {
        return null;
    }
    $month = array_search(strtolower(substr($m[1], 0, 3)), ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'], true);
    if ($month === false) {
        return null;
    }
    $year = isset($m[3]) && $m[3] !== '' ? (int) $m[3] : (int) substr($start, 0, 4);
    if (!checkdate($month + 1, (int) $m[2], $year)) {
        return null;
    }
    $end = sprintf('%04d-%02d-%02d', $year, $month + 1, (int) $m[2]);
    return $end >= $start ? $end : null;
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
