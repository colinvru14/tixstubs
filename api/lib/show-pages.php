<?php
/**
 * Show pages: what festival pages are (lib/festival-pages.php), for one concert. They're festival_pages of kind 'show',
 * shared by everyone who has the same artist on the same day in the same city, with the same forum, tips and chat, and
 * what tickets cost. Artists seen at a festival are on that festival's page instead.
 *
 * A page can also be opened from one of Ticketmaster's shows, by people who haven't added it. What Ticketmaster
 * says is then kept in facts, and the page is open to everyone, as there's nothing of anyone's on it.
 */
require_once __DIR__ . '/festival-pages.php';

const NEEDATICKET = 'https://needaticket.net';
const PRICE_HOURS = 1;           // it checks StubHub every hour
const PRICE_NONE_HOURS = 12;     // it doesn't have the show
const PRICE_RETRY_MINUTES = 15;  // it couldn't be asked
const PRICE_HISTORY_DAYS = 30;   // as much as it gives; ask them before keeping more
const PRICE_CURRENCIES = ['USD', 'CAD', 'GBP', 'EUR', 'AUD', 'NZD', 'MXN', 'JPY', 'BRL', 'SEK', 'NOK', 'DKK', 'CHF', 'PLN'];
/** The same ids as SELLERS in src/Dashboard/components/FestivalPage/Prices.tsx. */
const PRICE_SELLERS = ['ticketmaster', 'stubhub', 'seatgeek', 'vividseats', 'tickpick', 'gametime', 'venue', 'friend', 'other'];
const PRICES_SHOWN = 200;

/** Whether a page is for a show in this place. Someone may have typed only the venue, or only the city. */
function same_show_place(array $page, string $place, string $location): bool
{
    $theirs = $page['place_key'];
    if ($theirs === '' || $place === '' || $theirs === $place || str_contains(band_key($location), $theirs)) {
        return true;
    }
    $stmt = db()->prepare('SELECT location FROM concerts WHERE page_id = ? LIMIT 50');
    $stmt->execute([$page['id']]);
    foreach ([...$stmt->fetchAll(PDO::FETCH_COLUMN), json_decode((string) $page['facts'], true)['location'] ?? ''] as $known) {
        if (str_contains(band_key($known), $place)) {
            return true;
        }
    }
    return false;
}

/**
 * Gives everyone's concerts by an artist on a day their page, making the ones that aren't there yet. With $facts
 * ({name, location, date, cover_img}, from Ticketmaster) there's a page for that too, and its id is returned.
 */
function fill_show_pages(string $artistKey, string $date, ?array $facts = null): ?int
{
    $stmt = db()->prepare('SELECT id, artist, location FROM concerts WHERE page_id IS NULL AND festival_id IS NULL AND date = ? ORDER BY id');
    $stmt->execute([$date]);
    $waiting = array_filter($stmt->fetchAll(), fn ($c) => band_key($c['artist']) === $artistKey);
    if ((!$waiting && !$facts) || $artistKey === '') {
        return null;
    }
    // one at a time, so two people adding the same one can't make two pages
    $lock = db()->quote('festival-pages-' . db()->query('SELECT DATABASE()')->fetchColumn());
    if (!db()->query("SELECT GET_LOCK($lock, 5)")->fetchColumn()) {
        return null;
    }
    try {
        $pageFor = function (string $location) use ($artistKey, $date): int {
            $place = festival_place_key($location);
            $stmt = db()->prepare("SELECT id, place_key, facts FROM festival_pages WHERE kind = 'show' AND name_key = ? AND date = ? ORDER BY place_key = ? DESC, id");
            $stmt->execute([$artistKey, $date, $place]);
            foreach ($stmt->fetchAll() as $page) {
                if (same_show_place($page, $place, $location)) {
                    if ($page['place_key'] === '' && $place !== '') {
                        db()->prepare('UPDATE festival_pages SET place_key = ? WHERE id = ?')->execute([$place, $page['id']]);
                    }
                    return (int) $page['id'];
                }
            }
            db()->prepare("INSERT INTO festival_pages (kind, name_key, year, date, place_key, created_at) VALUES ('show', ?, ?, ?, ?, ?)")
                ->execute([$artistKey, (int) substr($date, 0, 4), $date, $place, utc_now()]);
            return (int) db()->lastInsertId();
        };
        $save = db()->prepare('UPDATE concerts SET page_id = ? WHERE id = ? AND page_id IS NULL');
        foreach ($waiting as $c) {
            $save->execute([$pageFor($c['location']), $c['id']]);
        }
        if (!$facts) {
            return null;
        }
        $id = $pageFor($facts['location']);
        db()->prepare('UPDATE festival_pages SET facts = ? WHERE id = ? AND facts IS NULL')->execute([json_encode($facts), $id]);
        return $id;
    } finally {
        db()->query("SELECT RELEASE_LOCK($lock)")->fetchColumn();
    }
}

/** The page of one of your concerts, or null if it isn't yours or was at a festival. */
function show_page_of(int $concertId, int $userId): ?int
{
    $stmt = db()->prepare('SELECT artist, date, page_id FROM concerts WHERE id = ? AND user_id = ? AND festival_id IS NULL');
    $stmt->execute([$concertId, $userId]);
    $concert = $stmt->fetch();
    if (!$concert) {
        return null;
    }
    fill_show_pages(band_key($concert['artist']), $concert['date']);
    $stmt->execute([$concertId, $userId]);
    $page = $stmt->fetch()['page_id'] ?? null;
    return $page === null ? null : (int) $page;
}

/** After a concert's artist, date or place changed, or it went: takes it off its page, which it finds again when next asked for. */
function leave_show_page(int $concertId, ?int $pageId): void
{
    if ($pageId) {
        db()->prepare('UPDATE concerts SET page_id = NULL, chat_seen_id = 0 WHERE id = ?')->execute([$concertId]);
        tidy_festival_page($pageId);
    }
}

// Shows on Ticketmaster

/** What a page needs of one of Ticketmaster's shows, for the act named $artist (or its first): {event, name, date, location, cover_img}, or null. */
function ticketmaster_show(array $event, string $artist = ''): ?array
{
    $act = null;
    foreach ($event['_embedded']['attractions'] ?? [] as $a) {
        if ($artist === '' || band_key((string) ($a['name'] ?? '')) === band_key($artist)) {
            $act = $a;
            break;
        }
    }
    $date = (string) ($event['dates']['start']['localDate'] ?? '');
    $venue = $event['_embedded']['venues'][0] ?? [];
    $name = trim((string) ($act['name'] ?? ''));
    if ($name === '' || !preg_match('/^\d{4}-\d\d-\d\d$/', $date) || in_array($event['dates']['status']['code'] ?? '', ['cancelled', 'canceled'], true)) {
        return null;
    }
    return [
        'event' => (string) ($event['id'] ?? ''),
        'name' => mb_substr($name, 0, 200),
        'date' => $date,
        'location' => mb_substr(implode(', ', array_filter([(string) ($venue['name'] ?? ''), (string) ($venue['city']['name'] ?? '')])), 0, 300),
        'cover_img' => largest_image(real_photos($act['images'] ?? [])) ?? '',
    ];
}

/** Asks Ticketmaster's Discovery API; null if it isn't set up here or doesn't answer. */
function ticketmaster_ask(string $path, array $query = []): ?array
{
    $key = config('crowdnote', 'ticketmaster_key');
    return $key ? fetch_json(config('crowdnote', 'ticketmaster_url', 'https://app.ticketmaster.com/discovery/v2') . "/$path.json?" . http_build_query(['apikey' => $key] + $query)) : null;
}

/** An artist's coming shows on Ticketmaster, soonest first, one for each day and place. Null if it couldn't be asked. */
function coming_shows(string $artist): ?array
{
    $found = ticketmaster_ask('events', ['keyword' => $artist, 'classificationName' => 'music', 'size' => 100, 'sort' => 'date,asc', 'startDateTime' => gmdate('Y-m-d\TH:i:s\Z', time() - 86400)]);
    if ($found === null) {
        return null;
    }
    $shows = [];
    foreach ($found['_embedded']['events'] ?? [] as $e) {
        $show = ticketmaster_show($e, $artist);
        // extras sold as shows of their own
        if ($show && $show['date'] >= gmdate('Y-m-d') && !preg_match('/\b(parking|platinum|vip|suites?|upgrade|shuttle|camping)\b/i', (string) ($e['name'] ?? ''))) {
            $shows["{$show['date']} " . festival_place_key($show['location'])] ??= $show;
        }
    }
    return array_values($shows);
}

// What tickets cost

/** Prices for a show: {status: ok | none | down | over, checked_at, sources: [{id, name, by, price, with_fees, currency, listings, url, checked_at, history: [{day, price}]}]}. */
function show_prices(array $page): array
{
    if ($page['end_date'] < gmdate('Y-m-d')) {
        return ['status' => 'over', 'sources' => []];
    }
    $stmt = db()->prepare('SELECT prices, prices_until FROM festival_pages WHERE id = ?');
    $stmt->execute([$page['id']]);
    $row = $stmt->fetch() ?: ['prices' => null, 'prices_until' => null];
    $key = hash('sha256', json_encode([$page['name'], $page['location'], $page['start_date']]));
    $kept = json_decode((string) $row['prices'], true);
    $kept = is_array($kept) && ($kept['key'] ?? '') === $key ? $kept : null;
    if (!$kept || $row['prices_until'] <= utc_now()) {
        $asked = needaticket_prices($page, $kept['event'] ?? null);
        if ($asked === null) { // what it said last, for a day
            $old = $kept && ($kept['status'] ?? '') === 'ok' && ($kept['at'] ?? 0) > time() - 86400;
            $kept = $old ? $kept : ['key' => $key, 'event' => $kept['event'] ?? null, 'status' => 'down', 'at' => time(), 'sources' => []];
            $for = PRICE_RETRY_MINUTES * 60;
        } else {
            $kept = ['key' => $key, 'at' => time()] + $asked;
            $for = ($asked['status'] === 'ok' ? PRICE_HOURS : PRICE_NONE_HOURS) * 3600;
        }
        db()->prepare('UPDATE festival_pages SET prices = ?, prices_until = ? WHERE id = ?')
            ->execute([json_encode($kept), gmdate('Y-m-d H:i:s', time() + $for), $page['id']]);
    }
    return ['status' => $kept['status'], 'sources' => $kept['sources']];
}

/**
 * StubHub's cheapest tickets, from NeedATicket (needaticket.net/developers), which allows apps to show them with credit
 * and a link to its page for the show. It takes 60 searches and 120 lookups an hour, for everyone here together.
 * → {status: ok | none, event: its id for the show, sources}, or null if it couldn't be asked.
 */
function needaticket_prices(array $page, ?string $event): ?array
{
    $base = config('crowdnote', 'needaticket_url', NEEDATICKET);
    if (!$event) {
        if (take_attempt('needaticket-search', 'everyone', 50, 3600) === null) {
            return null;
        }
        $found = fetch_json("$base/prices.json?" . http_build_query(['q' => $page['name'], 'from' => $page['start_date'], 'to' => $page['start_date'], 'where' => 'all', 'limit' => 50]));
        if (!is_array($found['events'] ?? null)) {
            return null;
        }
        $event = needaticket_match($found['events'], $page);
        if (!$event) {
            return ['status' => 'none', 'event' => null, 'sources' => []];
        }
    }
    if (take_attempt('needaticket-lookup', 'everyone', 100, 3600) === null) {
        return null;
    }
    $answer = post_json("$base/mcp", ['jsonrpc' => '2.0', 'id' => 1, 'method' => 'tools/call', 'params' => ['name' => 'get_event_prices', 'arguments' => ['event_id' => $event]]]);
    if (!isset($answer['result'])) {
        return null;
    }
    $data = $answer['result']['structuredContent'] ?? [];
    $e = $data['event'] ?? [];
    if (!is_numeric($e['fromPrice'] ?? null) || !preg_match('/^[A-Z]{3}$/', (string) ($e['currency'] ?? ''))) {
        return ['status' => 'none', 'event' => null, 'sources' => []]; // sold out, or gone from there
    }
    $since = gmdate('Y-m-d', time() - PRICE_HISTORY_DAYS * 86400);
    $history = [];
    foreach (is_array($data['history'] ?? null) ? $data['history'] : [] as $h) {
        if (preg_match('/^\d{4}-\d\d-\d\d$/', (string) ($h['day'] ?? '')) && $h['day'] >= $since && is_numeric($h['price'] ?? null) && $h['price'] > 0) {
            $history[$h['day']] = ['day' => $h['day'], 'price' => round((float) $h['price'], 2)];
        }
    }
    ksort($history);
    $checked = strtotime((string) ($e['priceCheckedAt'] ?? '')) ?: time();
    return ['status' => 'ok', 'event' => $event, 'sources' => [[
        'id' => 'stubhub', 'name' => 'StubHub', 'by' => 'NeedATicket',
        'price' => round((float) $e['fromPrice'], 2),
        'with_fees' => is_numeric($e['priceWithFees'] ?? null) ? round((float) $e['priceWithFees'], 2) : null,
        'currency' => $e['currency'],
        'listings' => is_numeric($e['listingsCount'] ?? null) ? (int) $e['listingsCount'] : null,
        'url' => NEEDATICKET . '/events/' . rawurlencode($event),
        'checked_at' => gmdate('Y-m-d\TH:i:s\Z', $checked),
        'history' => array_values($history),
    ]]];
}

/** NeedATicket's id for a page's show among what it found, or null: the same artist and day, and the same city or venue. */
function needaticket_match(array $events, array $page): ?string
{
    $artist = band_key($page['name']);
    $where = band_key($page['location']);
    foreach ($events as $e) {
        $city = band_key((string) ($e['city'] ?? ''));
        $venue = band_key((string) ($e['venue'] ?? ''));
        if (preg_match('#/events/([a-z0-9-]{1,200})$#', (string) ($e['url'] ?? ''), $m)
            && substr((string) ($e['startDate'] ?? ''), 0, 10) === $page['start_date']
            && band_key((string) ($e['performer'] ?? '')) === $artist
            && ($where === '' || ($city !== '' && str_contains($where, $city)) || ($venue !== '' && str_contains($where, $venue)))) {
            return $m[1];
        }
    }
    return null;
}

/** Sends JSON and reads the JSON (or one event of a stream) that comes back; null if it didn't work. */
function post_json(string $url, array $data): ?array
{
    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_POST => true,
        CURLOPT_POSTFIELDS => json_encode($data),
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => 10,
        CURLOPT_HTTPHEADER => ['Content-Type: application/json', 'Accept: application/json, text/event-stream'],
        CURLOPT_USERAGENT => 'CrowdNote',
    ]);
    $body = (string) curl_exec($ch);
    $code = curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
    curl_close($ch);
    if (preg_match('/^data: ?(.+)$/m', $body, $m)) {
        $body = $m[1];
    }
    $out = $code === 200 ? json_decode($body, true) : null;
    return is_array($out) ? $out : null;
}

/** Prices people added, latest day first, never saying who: [{id, kind: paid | seen, amount, currency, seller, day, mine}]. */
function added_prices(int $pageId, int $userId): array
{
    $stmt = db()->prepare('SELECT id, kind, amount, currency, seller, day, user_id = ? AS mine FROM show_prices WHERE page_id = ? ORDER BY day DESC, id DESC LIMIT ' . PRICES_SHOWN);
    $stmt->execute([$userId, $pageId]);
    return array_map(fn ($r) => ['id' => (int) $r['id'], 'amount' => (float) $r['amount'], 'mine' => (bool) $r['mine']] + $r, $stmt->fetchAll());
}
