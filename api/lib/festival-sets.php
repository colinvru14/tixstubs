<?php
/**
 * Who played at a festival. The ones you saw are concerts of yours with its festival_id: see festival/sets/.
 *
 * setlist.fm has no festivals as such, but it knows who played in a city on a day, and on which stage. So a
 * day's line-up is everyone who played in the festival's city that day, split into the festival's own stages
 * and everything else in town (which people can still pick from, in case the split is wrong).
 */
require_once __DIR__ . '/setlistfm.php';
require_once __DIR__ . '/bands.php';

const LINEUP_CACHE_HOURS = 24;       // setlist.fm lets answers be kept for a short while only
const LINEUP_EMPTY_CACHE_HOURS = 2;  // nothing yet: people are probably still adding them
const LINEUP_MAX_PAGES = 8;          // of 20; the biggest festivals have about 150 sets a day
const FESTIVAL_SETS_MAX = 300;       // added and removed at once

const LINEUP_REGIONS = [
    'AL' => 'Alabama', 'AK' => 'Alaska', 'AZ' => 'Arizona', 'AR' => 'Arkansas', 'CA' => 'California', 'CO' => 'Colorado',
    'CT' => 'Connecticut', 'DE' => 'Delaware', 'DC' => 'District of Columbia', 'FL' => 'Florida', 'GA' => 'Georgia',
    'HI' => 'Hawaii', 'ID' => 'Idaho', 'IL' => 'Illinois', 'IN' => 'Indiana', 'IA' => 'Iowa', 'KS' => 'Kansas',
    'KY' => 'Kentucky', 'LA' => 'Louisiana', 'ME' => 'Maine', 'MD' => 'Maryland', 'MA' => 'Massachusetts', 'MI' => 'Michigan',
    'MN' => 'Minnesota', 'MS' => 'Mississippi', 'MO' => 'Missouri', 'MT' => 'Montana', 'NE' => 'Nebraska', 'NV' => 'Nevada',
    'NH' => 'New Hampshire', 'NJ' => 'New Jersey', 'NM' => 'New Mexico', 'NY' => 'New York', 'NC' => 'North Carolina',
    'ND' => 'North Dakota', 'OH' => 'Ohio', 'OK' => 'Oklahoma', 'OR' => 'Oregon', 'PA' => 'Pennsylvania', 'RI' => 'Rhode Island',
    'SC' => 'South Carolina', 'SD' => 'South Dakota', 'TN' => 'Tennessee', 'TX' => 'Texas', 'UT' => 'Utah', 'VT' => 'Vermont',
    'VA' => 'Virginia', 'WA' => 'Washington', 'WV' => 'West Virginia', 'WI' => 'Wisconsin', 'WY' => 'Wyoming',
    'AB' => 'Alberta', 'BC' => 'British Columbia', 'MB' => 'Manitoba', 'NB' => 'New Brunswick', 'NL' => 'Newfoundland and Labrador',
    'NS' => 'Nova Scotia', 'ON' => 'Ontario', 'PE' => 'Prince Edward Island', 'QC' => 'Quebec', 'SK' => 'Saskatchewan',
];
const LINEUP_COUNTRIES = ['usa', 'us', 'united states', 'canada', 'uk', 'united kingdom', 'england', 'scotland', 'wales', 'ireland'];

/**
 * Where to look for a festival, best guess first: [["cityName" => ..., "state" => ...], ...].
 * "Parc Jean-Drapeau, Montreal", "Manchester, Tennessee" and "Montreal" all work.
 */
function lineup_places(string $location): array
{
    $parts = array_values(array_filter(array_map('trim', explode(',', $location)), fn ($p) => $p !== ''));
    if (count($parts) > 1 && in_array(mb_strtolower(end($parts)), LINEUP_COUNTRIES, true)) {
        array_pop($parts);
    }
    if (!$parts) {
        return [];
    }
    $last = end($parts);
    $places = [];
    if (count($parts) > 1) {
        $region = LINEUP_REGIONS[strtoupper($last)] ?? null;
        foreach (LINEUP_REGIONS as $name) {
            $region ??= band_key($name) === band_key($last) ? $name : null;
        }
        if ($region) {
            $places[] = ['cityName' => $parts[count($parts) - 2], 'state' => $region];
        }
    }
    $places[] = ['cityName' => $last];
    if (count($parts) > 1) {
        $places[] = ['venueName' => $parts[0]]; // "Worthy Farm, Glastonbury": setlist.fm files it under another town
    }
    return $places;
}

/** Everyone setlist.fm has for a place and day: [{artist, stage, url}]. Null if it couldn't be asked. */
function lineup_fetch(array $place, string $date): ?array
{
    $sets = [];
    for ($page = 1; $page <= LINEUP_MAX_PAGES; $page++) {
        $query = $place + ['date' => DateTime::createFromFormat('!Y-m-d', $date)->format('d-m-Y'), 'p' => $page];
        $data = setlistfm('search/setlists', $query, $code);
        if ($data === null && $code === 429) { // it allows two a second
            sleep(1);
            $data = setlistfm('search/setlists', $query, $code);
        }
        if ($data === null) {
            if ($code === 404) {
                break; // none, or past the last page
            }
            return null;
        }
        foreach ($data['setlist'] ?? [] as $s) {
            $artist = trim((string) ($s['artist']['name'] ?? ''));
            $url = (string) ($s['url'] ?? '');
            if ($artist !== '' && $artist !== 'Various Artists' && mb_strlen($artist) <= 200) {
                $sets[] = [
                    'artist' => $artist,
                    'stage' => mb_substr((string) ($s['venue']['name'] ?? ''), 0, 200),
                    'url' => str_starts_with($url, 'https://www.setlist.fm/') && strlen($url) <= 500 ? $url : '',
                ];
            }
        }
        if ($page * ($data['itemsPerPage'] ?? 20) >= ($data['total'] ?? 0)) {
            break;
        }
        usleep(500000);
    }
    return $sets;
}

/** lineup_fetch for the first of the festival's places that has anyone, kept for a while. */
function lineup_day(string $location, string $date): ?array
{
    $places = lineup_places($location);
    if (!$places || !config('crowdnote', 'setlistfm_key')) {
        return $places ? null : [];
    }
    $key = hash('sha256', $date . '|' . json_encode($places));
    db()->prepare('DELETE FROM festival_lineups WHERE checked_at < ?')->execute([gmdate('Y-m-d H:i:s', time() - LINEUP_CACHE_HOURS * 3600)]);
    $stmt = db()->prepare('SELECT payload, checked_at FROM festival_lineups WHERE lineup_key = ?');
    $stmt->execute([$key]);
    if ($kept = $stmt->fetch()) {
        $sets = json_decode($kept['payload'], true);
        if ($sets || strtotime($kept['checked_at'] . ' UTC') > time() - LINEUP_EMPTY_CACHE_HOURS * 3600) {
            return $sets;
        }
    }
    foreach ($places as $i => $place) {
        if ($i > 0) {
            usleep(500000);
        }
        $sets = lineup_fetch($place, $date);
        if ($sets === null) {
            return null;
        }
        if ($sets) {
            break;
        }
    }
    db()->prepare('REPLACE INTO festival_lineups (lineup_key, payload, checked_at) VALUES (?, ?, ?)')
        ->execute([$key, json_encode($sets), gmdate('Y-m-d H:i:s')]);
    return $sets;
}

const FESTIVAL_VENUE_ACTS = 8; // in a day: more than a club night has
const FESTIVAL_STAGE_ACTS = 4; // on stages, all together

/**
 * Marks which sets were at the festival itself ("here"), one row an artist.
 * A venue is the festival's if it's named in the location or had FESTIVAL_VENUE_ACTS acts that day. So is one called a
 * stage, if the grounds had someone too or the stages had FESTIVAL_STAGE_ACTS between them: a club can have a "Main Stage".
 * On a day with none of those, nobody is: it's just who played in town, which can mean the festival's dates are wrong.
 */
function lineup_split(array $sets, string $location): array
{
    $acts = array_count_values(array_map(fn ($s) => band_key($s['stage']), $sets));
    $named = array_map('band_key', explode(',', $location));
    $isStage = fn (string $name) => (bool) preg_match('/\b(stage|sc[eè]ne|b[uü]hne|escenario|palco|tent|festival|event grounds)\b/iu', $name);
    $isGrounds = fn (string $venue) => $venue !== '' && (in_array($venue, $named, true) || $acts[$venue] >= FESTIVAL_VENUE_ACTS);
    $stagesCount = array_filter($sets, fn ($s) => $isGrounds(band_key($s['stage'])))
        || count(array_filter($sets, fn ($s) => $isStage($s['stage']))) >= FESTIVAL_STAGE_ACTS;
    $rows = [];
    foreach ($sets as $s) {
        $venue = band_key($s['stage']);
        $row = $s + ['here' => $isGrounds($venue) || ($stagesCount && $isStage($s['stage']))];
        $key = band_key($s['artist']);
        // listed twice: keep the one at the festival, and a stage's name over the whole site's
        $rank = fn ($r) => ($r['here'] ? 2 : 0) + (in_array(band_key($r['stage']), $named, true) ? 0 : 1);
        if (!isset($rows[$key]) || $rank($row) > $rank($rows[$key])) {
            $rows[$key] = $row;
        }
    }
    $rows = array_values($rows);
    usort($rows, fn ($a, $b) => strnatcasecmp($a['artist'], $b['artist']));
    return $rows;
}

/**
 * Makes the artists someone saw at their festival concerts of theirs. $sets: [{artist, date, location, cover_img, stage}],
 * already checked. One they have for that day already (added by hand or imported) is linked instead. Call it in a transaction.
 */
function add_festival_sets(int $festivalId, int $userId, array $sets): void
{
    fill_band_keys();
    $have = db()->prepare('SELECT id, festival_id FROM concerts WHERE user_id = ? AND artist_key = ? AND date = ? ORDER BY (festival_id <=> ?) DESC, id LIMIT 1');
    $link = db()->prepare('UPDATE concerts SET festival_id = ?, stage = ?, page_id = NULL, chat_seen_id = 0 WHERE id = ?');
    $make = db()->prepare('INSERT INTO concerts (artist, artist_key, date, location, cover_img, festival_id, stage, user_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
    foreach ($sets as $v) {
        $key = band_key($v['artist']);
        $have->execute([$userId, $key, $v['date'], $festivalId]);
        $old = $have->fetch();
        if (!$old) {
            $make->execute([$v['artist'], $key, $v['date'], $v['location'], $v['cover_img'], $festivalId, $v['stage'], $userId]);
        } elseif ((int) $old['festival_id'] !== $festivalId) {
            $link->execute([$festivalId, $v['stage'], $old['id']]);
        }
    }
}

/**
 * Friends sharing a festival also share the stubs of the artists they both saw there. A concert that's also
 * shared with someone who isn't on the festival is left alone, so nobody's photos reach people they didn't
 * share them with. Safe to run again. Call it in a transaction.
 */
function share_festival_concerts(int $stubId): void
{
    db()->prepare('SELECT id FROM stubs WHERE id = ? FOR UPDATE')->execute([$stubId]);
    $stmt = db()->prepare(
        'SELECT c.id, c.user_id, c.stub_id, c.artist_key, c.date, c.visibility FROM concerts c JOIN festivals f ON f.id = c.festival_id
          WHERE f.stub_id = ? AND c.user_id = f.user_id AND c.visibility <> \'private\' ORDER BY c.id'
    );
    $stmt->execute([$stubId]);
    $shows = [];
    foreach ($stmt->fetchAll() as $c) {
        $shows[$c['date'] . $c['artist_key']][] = $c;
    }
    $outsiders = db()->prepare(
        "SELECT 1 FROM concerts c WHERE c.stub_id = ? AND c.user_id NOT IN (SELECT user_id FROM festivals WHERE stub_id = ?)
          UNION SELECT 1 FROM stub_invites i WHERE i.stub_id = ? AND i.status = 'pending' AND i.to_user NOT IN (SELECT user_id FROM festivals WHERE stub_id = ?)
          UNION SELECT 1 FROM email_invites e WHERE e.stub_id = ? AND e.status = 'pending'"
    );
    foreach ($shows as $concerts) {
        // a friends-only one isn't shared if anyone else there isn't a friend
        $concerts = array_filter($concerts, fn ($c) => !array_filter($concerts, fn ($o) => !may_see($c['visibility'], (int) $c['user_id'], (int) $o['user_id'])));
        if (count(array_unique(array_column($concerts, 'user_id'))) < 2) {
            continue;
        }
        $shared = null;
        $loose = [];
        foreach ($concerts as $c) {
            $own = $c['stub_id'] === null ? null : (int) $c['stub_id'];
            if ($own !== null && $own !== $shared) {
                $outsiders->execute([$own, $stubId, $own, $stubId, $own]);
                if ($outsiders->fetchColumn()) {
                    continue;
                }
                if ($shared !== null) {
                    merge_stub($own, $shared);
                }
                $shared ??= $own;
            } elseif ($own === null) {
                $loose[] = $c;
            }
        }
        if ($shared === null && count($loose) < 2) {
            continue;
        }
        foreach ($loose as $c) {
            $shared ??= ensure_stub(['stub_id' => null, 'id' => $c['id']], (int) $c['user_id']);
            db()->prepare('UPDATE concerts SET stub_id = ? WHERE id = ?')->execute([$shared, $c['id']]);
        }
    }
}

/** Moves everyone and everything on one stub to another of the same kind. */
function merge_stub(int $from, int $to): void
{
    foreach (['concerts', 'festivals', 'stub_media', 'stub_comments', 'stub_invites', 'email_invites'] as $table) {
        db()->prepare("UPDATE $table SET stub_id = ? WHERE stub_id = ?")->execute([$to, $from]);
    }
    db()->prepare('DELETE FROM stubs WHERE id = ?')->execute([$from]);
}

/** Your own copy of a festival (its dates overlap, and it has the same name, give or take the year, or place), preferring one not shared yet. */
function my_festival_copy(array $festival, int $userId): ?array
{
    $stmt = db()->prepare('SELECT id, stub_id, festival, location, start_date, end_date FROM festivals WHERE user_id = ? AND start_date <= ? AND end_date >= ? ORDER BY stub_id IS NULL DESC, id');
    $stmt->execute([$userId, $festival['end_date'], $festival['date']]);
    $name = fn (string $s) => band_key(preg_replace('/\b(19|20)\d\d\b/', '', $s) ?: $s);
    foreach ($stmt->fetchAll() as $mine) {
        if ($name($mine['festival']) === $name($festival['artist']) || ($festival['location'] !== '' && band_key($mine['location']) === band_key($festival['location']))) {
            return $mine;
        }
    }
    return null;
}
