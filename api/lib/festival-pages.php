<?php
/**
 * Festival pages. Everyone who adds a festival has their own row in festivals; the ones for the same festival in the
 * same year share a page (festival_pages), with a forum, tips, a chat, and what's useful to know before going.
 *
 * Upcoming festivals are private, so a page says how many people are going but never who. It can't be found by
 * anyone else until people who don't share a stub have added it, or someone has written on it (page_is_open).
 * Single shows have the same kind of page (kind 'show', lib/show-pages.php); this file serves both.
 * Anyone who can open it can read the forum and tips. Writing, and the chat, are for people who have added it.
 */
require_once __DIR__ . '/feed.php';
require_once __DIR__ . '/festival-sets.php';
require_once __DIR__ . '/limits.php';

/** The same ids as SECTIONS in src/Dashboard/components/FestivalPage/Info.tsx. */
const TIP_SECTIONS = [
    'festival' => ['travel', 'stay', 'bring', 'food', 'site', 'access', 'other'],
    'show' => ['travel', 'entry', 'seats', 'food', 'merch', 'access', 'other'],
];
const TOPICS_PAGE = 20;
const CHAT_PAGE = 50;
const TIPS_SHOWN = 200;
const REPLIES_SHOWN = 500;
const POST_MAX = ['topic' => 4000, 'reply' => 2000, 'tip' => 1000, 'chat' => 1000];
/** How many of each someone may write, in how many seconds. */
const POST_LIMITS = ['topic' => [10, 86400], 'reply' => [60, 3600], 'tip' => [30, 86400], 'chat' => [20, 60]];

const WEATHER_AHEAD = 15;     // days the forecast reaches
const WEATHER_DAYS = 14;      // of a festival, at most
const WEATHER_PAST_YEARS = 3; // that "usually" goes by

/** "OSHEAGA 2026", "Osheaga Music and Arts Festival" and "Osheaga" are the same festival. */
function festival_name_key(string $name): string
{
    $short = preg_replace('/\b(19|20)\d\d\b|\bweekend\s+(one|two|three|\d)\b/iu', ' ', $name) ?? $name;
    $shorter = preg_replace('/\b(the|music|arts?|and|festival|fest)\b|&/iu', ' ', $short) ?? $short;
    foreach ([$shorter, $short, $name] as $try) {
        if (($key = band_key($try)) !== '') {
            return $key;
        }
    }
    return '';
}

/** The city, for telling festivals of the same name apart. */
function festival_place_key(string $location): string
{
    return band_key(lineup_places($location)[0]['cityName'] ?? '');
}

/** Gives festivals that don't have a page theirs. Cheap when there are none. */
function fill_festival_pages(): void
{
    $waiting = 'SELECT id, festival, start_date, end_date, location FROM festivals WHERE page_id IS NULL ORDER BY id LIMIT 500';
    if (!db()->query($waiting)->fetch()) {
        return;
    }
    // one at a time, so two people adding the same one can't make two pages
    $lock = db()->quote('festival-pages-' . db()->query('SELECT DATABASE()')->fetchColumn());
    if (!db()->query("SELECT GET_LOCK($lock, 5)")->fetchColumn()) {
        return; // next time
    }
    try {
        // the same name and year, and the same city (or one isn't known), or on the same days
        $find = db()->prepare(
            "SELECT p.id, p.place_key FROM festival_pages p WHERE p.kind = 'festival' AND p.name_key = ? AND p.year = ?
                AND (p.place_key = ? OR p.place_key = '' OR ? = '' OR EXISTS (SELECT 1 FROM festivals f WHERE f.page_id = p.id AND f.start_date <= ? AND f.end_date >= ?))
              ORDER BY p.place_key = ? DESC, p.id LIMIT 1"
        );
        $make = db()->prepare('INSERT INTO festival_pages (name_key, year, place_key, created_at) VALUES (?, ?, ?, ?)');
        $save = db()->prepare('UPDATE festivals SET page_id = ? WHERE id = ? AND page_id IS NULL');
        foreach (db()->query($waiting)->fetchAll() as $f) {
            $name = festival_name_key($f['festival']);
            $year = (int) substr($f['start_date'], 0, 4);
            $place = festival_place_key($f['location']);
            $find->execute([$name, $year, $place, $place, $f['end_date'], $f['start_date'], $place]);
            if ($page = $find->fetch()) {
                $id = (int) $page['id'];
                if ($page['place_key'] === '' && $place !== '') {
                    db()->prepare('UPDATE festival_pages SET place_key = ? WHERE id = ?')->execute([$place, $id]);
                }
            } else {
                $make->execute([$name, $year, $place, utc_now()]);
                $id = (int) db()->lastInsertId();
            }
            $save->execute([$id, $f['id']]);
        }
    } finally {
        db()->query("SELECT RELEASE_LOCK($lock)")->fetchColumn();
    }
}

/** After a festival's name, place or dates changed: finds its page again. */
function move_festival_page(int $festivalId, int $oldPage): void
{
    db()->prepare('UPDATE festivals SET page_id = NULL WHERE id = ?')->execute([$festivalId]);
    fill_festival_pages();
    db()->prepare('UPDATE festivals SET chat_seen_id = 0 WHERE id = ? AND page_id <> ?')->execute([$festivalId, $oldPage]);
    tidy_festival_page($oldPage);
}

/** Removes a page nobody has any more, unless there's something written on it. */
function tidy_festival_page(int $pageId): void
{
    db()->prepare(
        'DELETE FROM festival_pages WHERE id = ? AND NOT EXISTS (SELECT 1 FROM festivals WHERE page_id = festival_pages.id)
            AND NOT EXISTS (SELECT 1 FROM concerts WHERE page_id = festival_pages.id) AND NOT EXISTS (SELECT 1 FROM show_prices WHERE page_id = festival_pages.id)
            AND NOT EXISTS (SELECT 1 FROM festival_posts WHERE page_id = festival_pages.id) AND facts IS NULL'
    )->execute([$pageId]);
    db()->prepare('DELETE FROM show_watches WHERE page_id = ? AND NOT EXISTS (SELECT 1 FROM festival_pages WHERE id = show_watches.page_id)')->execute([$pageId]);
}

/** Deletes posts, with the replies to them and everything's likes. $which is SQL about festival_posts. */
function drop_festival_posts(string $which, array $params): void
{
    $stmt = db()->prepare("SELECT id FROM festival_posts WHERE $which");
    $stmt->execute($params);
    $ids = implode(',', array_map('intval', $stmt->fetchAll(PDO::FETCH_COLUMN)));
    if ($ids !== '') {
        drop_likes('festival_post', "SELECT id FROM festival_posts WHERE id IN ($ids) OR parent_id IN ($ids)", []);
        db()->exec("DELETE FROM festival_posts WHERE id IN ($ids) OR parent_id IN ($ids)");
    }
}

/**
 * What pages say, from the festivals (or the show's concerts) people added, keyed by page id. Someone who added it twice counts
 * once, as they last put it. Each fact is the one most people gave, or the earliest of those; what
 * Ticketmaster said of a show (facts) goes first. → {id, kind, name, location, start_date, end_date, cover_img, going: how many people,
 *   mine: your festival's (or concert's) id or null, watching: whether you track its prices, stub_id: of yours, chat_seen_id, open: see page_is_open}
 */
function festival_page_facts(array $pageIds, int $userId): array
{
    if (!$pageIds) {
        return [];
    }
    $ids = implode(',', array_map('intval', $pageIds));
    $rows = [];
    foreach (db()->query("SELECT id, page_id, user_id, festival, location, start_date, end_date, cover_img, stub_id, chat_seen_id FROM festivals WHERE page_id IN ($ids) ORDER BY id")->fetchAll() as $r) {
        $rows[(int) $r['page_id']][] = $r;
    }
    // someone's "only me" show is only counted for them
    foreach (db()->query("SELECT id, page_id, user_id, artist AS festival, location, date AS start_date, date AS end_date, cover_img, stub_id, chat_seen_id
          FROM concerts WHERE page_id IN ($ids) AND (visibility <> 'private' OR user_id = $userId) ORDER BY id")->fetchAll() as $r) {
        $rows[(int) $r['page_id']][] = $r;
    }
    $watched = array_map('intval', db()->query("SELECT page_id FROM show_watches WHERE user_id = $userId AND page_id IN ($ids)")->fetchAll(PDO::FETCH_COLUMN));
    $pages = db()->query("SELECT id, kind, facts FROM festival_pages WHERE id IN ($ids)")->fetchAll();
    $written = db()->query("SELECT DISTINCT page_id FROM festival_posts WHERE page_id IN ($ids) AND kind IN ('topic', 'tip') AND held = 0")->fetchAll(PDO::FETCH_COLUMN);
    $out = [];
    foreach ($pages as ['id' => $pageId, 'kind' => $kind, 'facts' => $facts]) {
        $pageId = (int) $pageId;
        $facts = json_decode((string) $facts, true);
        $festivals = $rows[$pageId] ?? [];
        if (!$festivals && !$facts) {
            continue;
        }
        $most = function (array $values): string {
            $values = array_filter($values, fn ($v) => $v !== '');
            $counts = array_count_values($values);
            arsort($counts); // stable, so the earliest of the most common
            return (string) (array_key_first($counts) ?? '');
        };
        $mine = null;
        $groups = [];
        foreach ($festivals as $f) {
            if ((int) $f['user_id'] === $userId) {
                $mine = $f;
            }
            $groups[$f['user_id']] = $f['stub_id'] ? "stub {$f['stub_id']}" : ($groups[$f['user_id']] ?? "user {$f['user_id']}");
        }
        $festivals = array_values(array_column($festivals, null, 'user_id'));
        [$start, $end] = $facts ? [$facts['date'], $facts['date']] : explode('|', $most(array_map(fn ($f) => "{$f['start_date']}|{$f['end_date']}", $festivals)));
        // a photo someone picked isn't shown to people they don't know, unless it's one of Ticketmaster's
        $covers = array_filter(array_column($festivals, 'cover_img'), fn ($c) => (bool) preg_match('#^https://[a-z0-9-]+\.ticketm\.net/#', $c));
        $out[$pageId] = [
            'id' => $pageId,
            'kind' => $kind,
            'name' => $facts['name'] ?? $most(array_column($festivals, 'festival')),
            'location' => ($facts['location'] ?? '') ?: $most(array_column($festivals, 'location')),
            'start_date' => $start,
            'end_date' => $end,
            'cover_img' => ($mine['cover_img'] ?? '') ?: (($facts['cover_img'] ?? '') ?: $most($covers)),
            // one person's plans aren't told, even without a name
            'going' => $mine || count(array_unique($groups)) > 1 ? count($groups) : 0,
            'mine' => $mine ? (int) $mine['id'] : null,
            'stub_id' => $mine && $mine['stub_id'] ? (int) $mine['stub_id'] : null,
            'chat_seen_id' => (int) ($mine['chat_seen_id'] ?? 0),
            'watching' => in_array($pageId, $watched, true),
            'open' => $mine || $facts || count(array_unique($groups)) > 1 || in_array($pageId, array_map('intval', $written), true),
        ];
    }
    return $out;
}

/** A page you can open, or null. */
function open_festival_page(int $pageId, int $userId): ?array
{
    static $known = [];
    $known["$pageId $userId"] ??= [festival_page_facts([$pageId], $userId)[$pageId] ?? null];
    $page = $known["$pageId $userId"][0];
    return $page && $page['open'] ? $page : null;
}

/** The page in ?id=, or a 404. */
function festival_page_or_404(int $userId): array
{
    fill_festival_pages();
    $stmt = db()->prepare("SELECT name_key, date FROM festival_pages WHERE id = ? AND kind = 'show'");
    $stmt->execute([query_id()]);
    if ($show = $stmt->fetch()) {
        fill_show_pages($show['name_key'], $show['date']); // whoever added it since
    }
    $page = open_festival_page(query_id(), $userId);
    return $page ?? respond(['status' => 0, 'message' => 'That page isn’t here any more.'], 404);
}

/** The same festival in other years, the latest first: [{id, name, year}]. */
function other_editions(array $page, int $userId): array
{
    $stmt = db()->prepare(
        'SELECT o.id FROM festival_pages o JOIN festival_pages p ON p.name_key = o.name_key AND o.id <> p.id
          WHERE p.id = ? AND p.kind = \'festival\' AND o.kind = \'festival\' AND (o.place_key = p.place_key OR o.place_key = \'\' OR p.place_key = \'\') ORDER BY o.year DESC, o.id LIMIT 20'
    );
    $stmt->execute([$page['id']]);
    $facts = array_filter(festival_page_facts($stmt->fetchAll(PDO::FETCH_COLUMN), $userId), fn ($p) => $p['open']);
    usort($facts, fn ($a, $b) => $b['start_date'] <=> $a['start_date']);
    return array_map(fn ($p) => ['id' => $p['id'], 'name' => $p['name'], 'start_date' => $p['start_date']], $facts);
}

/** Pages matching what's typed: yours first, then the ones with the most people. → [{id, name, location, start_date, end_date, cover_img, going, mine}] */
function search_festival_pages(string $q, int $userId): array
{
    fill_festival_pages();
    $year = preg_match('/\b((?:19|20)\d\d)\b/', $q, $m) ? (int) $m[1] : null;
    $key = festival_name_key($q);
    if ($key === '' || $key === (string) $year) {
        return [];
    }
    $like = '%' . addcslashes($key, '%_\\') . '%';
    $stmt = db()->prepare(
        'SELECT p.id FROM festival_pages p JOIN festivals f ON f.page_id = p.id WHERE p.name_key LIKE ?' . ($year ? " AND p.year = $year" : '') . '
          GROUP BY p.id ORDER BY MAX(f.user_id = ?) DESC, COUNT(*) DESC, MAX(p.year) DESC LIMIT 40'
    );
    $stmt->execute([$like, $userId]);
    $ids = array_map('intval', $stmt->fetchAll(PDO::FETCH_COLUMN));
    $facts = festival_page_facts($ids, $userId);
    $found = [];
    foreach ($ids as $id) {
        if (($facts[$id]['open'] ?? false) && count($found) < 5) {
            $found[] = array_diff_key($facts[$id], ['kind' => 0, 'stub_id' => 0, 'chat_seen_id' => 0, 'watching' => 0, 'open' => 0]);
        }
    }
    return $found;
}

/** SQL for which posts (fp) someone gets: not blocked people's, or held ones that aren't theirs. */
function festival_posts_for(int $userId): string
{
    return "(fp.user_id = $userId OR (fp.held = 0 AND fp.user_id NOT IN (" . blocked_sql($userId) . ')))';
}

/** A post you can see, or null: {id, page_id, user_id, kind, parent_id}. */
function festival_post(int $id, int $userId): ?array
{
    $stmt = db()->prepare('SELECT id, page_id, user_id, kind, parent_id FROM festival_posts fp WHERE id = ? AND ' . festival_posts_for($userId));
    $stmt->execute([$id]);
    $post = $stmt->fetch();
    $page = $post ? open_festival_page((int) $post['page_id'], $userId) : null;
    if (!$page || ($post['kind'] === 'chat' && !$page['mine']) || ($post['parent_id'] && !festival_post((int) $post['parent_id'], $userId))) {
        return null;
    }
    return ['id' => (int) $post['id'], 'page_id' => (int) $post['page_id'], 'user_id' => (int) $post['user_id']] + $post;
}

/**
 * Posts for the app. $where is about festival_posts fp; it's limited to what you may see.
 * → [{id, kind, section, title, body, created_at, mine, likes, liked, liked_by, replies, last_at, who wrote it}]
 * Someone who isn't your friend has an empty username, as in the feed.
 */
function festival_posts(string $where, array $params, string $order, int $limit, int $userId, int $skip = 0): array
{
    $shown = festival_posts_for($userId);
    $replies = 'FROM festival_posts r WHERE r.parent_id = fp.id AND ' . str_replace('fp.', 'r.', $shown);
    $stmt = db()->prepare(
        "SELECT fp.*, u.username, u.fname, u.lname, u.photo,
                IF(fp.kind = 'topic', (SELECT COUNT(*) $replies), 0) AS replies,
                IF(fp.kind = 'topic', COALESCE((SELECT MAX(r.created_at) $replies), fp.created_at), fp.created_at) AS last_at,
                IF(fp.kind = 'tip', (SELECT COUNT(*) FROM likes l WHERE l.kind = 'festival_post' AND l.target_id = fp.id), 0) AS helpful
           FROM festival_posts fp JOIN users u ON u.id = fp.user_id
          WHERE $shown AND $where ORDER BY $order LIMIT $limit OFFSET $skip"
    );
    $stmt->execute($params);
    $rows = $stmt->fetchAll();
    $likes = likes_of('festival_post', array_map(fn ($r) => (int) $r['id'], $rows), $userId);
    $known = [$userId, ...friend_ids($userId)];
    return array_map(fn ($r) => [
        'id' => (int) $r['id'],
        'kind' => $r['kind'],
        'section' => $r['section'],
        'title' => $r['title'],
        'body' => $r['body'],
        'created_at' => utc_iso($r['created_at']),
        'last_at' => utc_iso($r['last_at']),
        'replies' => (int) $r['replies'],
        'mine' => (int) $r['user_id'] === $userId,
    ] + $likes[(int) $r['id']] + (in_array((int) $r['user_id'], $known, true) ? [] : ['username' => '']) + person($r), $rows);
}

/** SQL and its parameters for topics (fp) with every word typed in the title, the text or a reply you can see. */
function topics_matching(string $q, int $userId): array
{
    $shown = str_replace('fp.', 'r.', festival_posts_for($userId));
    $sql = '';
    $params = [];
    foreach (array_slice(preg_split('/\s+/u', $q, -1, PREG_SPLIT_NO_EMPTY) ?: [], 0, 8) as $word) {
        $like = '%' . addcslashes($word, '%_\\') . '%';
        $sql .= " AND (fp.title LIKE ? OR fp.body LIKE ? OR EXISTS (SELECT 1 FROM festival_posts r WHERE r.parent_id = fp.id AND r.body LIKE ? AND $shown))";
        array_push($params, $like, $like, $like);
    }
    return [$sql, $params];
}

// Before you go

/** Where it is: {lat, lng} of its city, or null. */
function festival_spot(string $location): ?array
{
    $base = config('crowdnote', 'geocoding_url', 'https://geocoding-api.open-meteo.com/v1/search');
    foreach (lineup_places($location) as $place) {
        $name = $place['cityName'] ?? '';
        if ($name === '') {
            continue;
        }
        $found = fetch_json("$base?" . http_build_query(['name' => $name, 'count' => 10, 'language' => 'en']))['results'] ?? [];
        if (isset($place['state'])) {
            $found = array_filter($found, fn ($r) => band_key($r['admin1'] ?? '') === band_key($place['state']));
        }
        if ($r = reset($found)) {
            return ['lat' => round((float) $r['latitude'], 2), 'lng' => round((float) $r['longitude'], 2)];
        }
    }
    return null;
}

/**
 * The weather, from Open-Meteo: the forecast for the days it reaches, or how those dates usually are.
 * → {kind: forecast, days: [{date, high, low, rain: chance in %, code: WMO's}]} or
 *   {kind: usual, high, low, wet: how many days in ten it rains, years}, or null. In °C.
 */
function festival_weather(string $location, string $start, string $end): ?array
{
    $today = gmdate('Y-m-d');
    $spot = $end >= $today ? festival_spot($location) : null;
    if (!$spot) {
        return null;
    }
    $end = min($end, date('Y-m-d', strtotime($start . ' +' . (WEATHER_DAYS - 1) . ' days')));
    $at = ['latitude' => $spot['lat'], 'longitude' => $spot['lng'], 'timezone' => 'auto'];
    $last = gmdate('Y-m-d', time() + (WEATHER_AHEAD - 1) * 86400);
    if ($start <= $last && $end >= $today) {
        $day = fetch_json(config('crowdnote', 'forecast_url', 'https://api.open-meteo.com/v1/forecast') . '?' . http_build_query($at + [
            'daily' => 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max',
            'start_date' => max($start, $today), 'end_date' => min($end, $last),
        ]))['daily'] ?? [];
        $days = [];
        foreach ($day['time'] ?? [] as $i => $date) {
            if (isset($day['temperature_2m_max'][$i], $day['temperature_2m_min'][$i])) {
                $days[] = [
                    'date' => $date, 'high' => (int) round($day['temperature_2m_max'][$i]), 'low' => (int) round($day['temperature_2m_min'][$i]),
                    'rain' => (int) ($day['precipitation_probability_max'][$i] ?? 0), 'code' => (int) ($day['weather_code'][$i] ?? 0),
                ];
            }
        }
        return $days ? ['kind' => 'forecast', 'days' => $days] : null;
    }
    $highs = $lows = $rain = [];
    $years = 0;
    for ($back = 1; $years < WEATHER_PAST_YEARS && $back <= WEATHER_PAST_YEARS + 1; $back++) {
        $from = date('Y-m-d', strtotime("$start -$back years"));
        $to = date('Y-m-d', strtotime("$end -$back years"));
        if ($to > gmdate('Y-m-d', time() - 7 * 86400)) {
            continue; // the record is a few days behind
        }
        $day = fetch_json(config('crowdnote', 'weather_archive_url', 'https://archive-api.open-meteo.com/v1/archive') . '?' . http_build_query($at + [
            'daily' => 'temperature_2m_max,temperature_2m_min,precipitation_sum', 'start_date' => $from, 'end_date' => $to,
        ]))['daily'] ?? [];
        $years += empty($day['time']) ? 0 : 1;
        $known = fn (string $of) => array_filter($day[$of] ?? [], fn ($v) => $v !== null);
        array_push($highs, ...$known('temperature_2m_max'));
        array_push($lows, ...$known('temperature_2m_min'));
        array_push($rain, ...$known('precipitation_sum'));
    }
    if (!$highs || !$lows) {
        return null;
    }
    $wet = count(array_filter($rain, fn ($mm) => $mm >= 1));
    return [
        'kind' => 'usual', 'high' => (int) round(array_sum($highs) / count($highs)), 'low' => (int) round(array_sum($lows) / count($lows)),
        'wet' => $rain ? (int) round(10 * $wet / count($rain)) : 0, 'years' => $years,
    ];
}

/** Marks the chat read up to a message. */
function chat_read(array $page, int $userId, int $messageId): void
{
    $table = $page['kind'] === 'show' ? 'concerts' : 'festivals';
    db()->prepare("UPDATE $table SET chat_seen_id = ? WHERE page_id = ? AND user_id = ? AND chat_seen_id < ?")->execute([$messageId, $page['id'], $userId, $messageId]);
}

/** Its own page on Ticketmaster, if it's on sale there: {url, artists: who's playing, as far as Ticketmaster knows}, or null. */
function festival_tickets(array $page): ?array
{
    $key = config('crowdnote', 'ticketmaster_key');
    if (!$key || $page['end_date'] < gmdate('Y-m-d')) {
        return null;
    }
    $want = $page['kind'] === 'show' ? band_key($page['name']) : festival_name_key($page['name']);
    $name = trim(preg_replace('/\b(19|20)\d\d\b/', '', $page['name'])) ?: $page['name'];
    $events = fetch_json(config('crowdnote', 'ticketmaster_url', 'https://app.ticketmaster.com/discovery/v2') . '/events.json?' . http_build_query([
        'apikey' => $key, 'keyword' => $name, 'classificationName' => 'music', 'size' => 50, 'sort' => 'date,asc',
        'startDateTime' => date('Y-m-d', strtotime($page['start_date'] . ' -1 day')) . 'T00:00:00Z',
        'endDateTime' => date('Y-m-d', strtotime($page['end_date'] . ' +2 days')) . 'T00:00:00Z',
    ]))['_embedded']['events'] ?? [];
    $place = festival_place_key($page['location']);
    $url = '';
    $artists = [];
    foreach ($events as $e) {
        $date = $e['dates']['start']['localDate'] ?? '';
        $city = band_key($e['_embedded']['venues'][0]['city']['name'] ?? '');
        $link = (string) ($e['url'] ?? '');
        if ($want === '' || !str_contains(band_key($e['name'] ?? ''), $want) || $date < $page['start_date'] || $date > $page['end_date']
            || ($place !== '' && $city !== '' && $city !== $place) || !preg_match('#^https://#', $link)) {
            continue;
        }
        $url = $url ?: $link;
        foreach ($e['_embedded']['attractions'] ?? [] as $a) {
            $act = trim((string) ($a['name'] ?? ''));
            if ($act !== '' && !str_contains(band_key($act), $want)) { // the festival is listed as an act itself
                $artists[band_key($act)] ??= mb_substr($act, 0, 200);
            }
        }
    }
    $artists = array_values($artists);
    natcasesort($artists);
    return $url === '' ? null : ['url' => $url, 'artists' => array_slice(array_values($artists), 0, 300)];
}

/** What's looked up elsewhere for a page: {weather, tickets}. Kept for a few hours to a few days, as it's the same for everyone. */
function festival_info(array $page): array
{
    $key = hash('sha256', json_encode([$page['name'], $page['location'], $page['start_date'], $page['end_date']]));
    $stmt = db()->prepare('SELECT info FROM festival_pages WHERE id = ? AND info_key = ? AND info_until > ?');
    $stmt->execute([$page['id'], $key, utc_now()]);
    $info = json_decode((string) $stmt->fetchColumn(), true);
    if (is_array($info)) {
        return $info;
    }
    $info = ['weather' => festival_weather($page['location'], $page['start_date'], $page['end_date']), 'tickets' => festival_tickets($page)];
    $over = $page['end_date'] < gmdate('Y-m-d');
    $hours = $over ? 24 * 30 : (($info['weather']['kind'] ?? '') === 'usual' ? 24 : 3);
    db()->prepare('UPDATE festival_pages SET info = ?, info_key = ?, info_until = ? WHERE id = ?')
        ->execute([json_encode($info), $key, gmdate('Y-m-d H:i:s', time() + $hours * 3600), $page['id']]);
    return $info;
}

require_once __DIR__ . '/show-pages.php';
