<?php
/**
 * Connecting a Spotify account, to learn which artists someone listens to.
 *
 * Config ([crowdnote] group): spotify_client_id and spotify_client_secret from the app at
 * developer.spotify.com/dashboard. spotify_redirect_uri is the page Spotify sends people back to;
 * it must be listed in that app's settings exactly. When left out it is this site's /spotify/callback
 * (the React page, which hands the code to api/spotify/callback/).
 * spotify_accounts_url and spotify_api_url point somewhere else only for tests.
 *
 * Only read access is asked for: top artists and followed artists (scopes user-top-read and
 * user-follow-read). Nothing is ever posted to the account.
 */
require_once __DIR__ . '/artists.php';
require_once __DIR__ . '/stubs.php';

const SPOTIFY_SCOPES = 'user-top-read user-follow-read';
const SPOTIFY_RESYNC_AFTER = 3 * 86400; // read their artists again after 3 days

function spotify_ready(): bool
{
    return (bool) (config('crowdnote', 'spotify_client_id') && config('crowdnote', 'spotify_client_secret'));
}

function spotify_accounts_url(): string
{
    return rtrim(config('crowdnote', 'spotify_accounts_url', 'https://accounts.spotify.com'), '/');
}

function spotify_api_url(): string
{
    return rtrim(config('crowdnote', 'spotify_api_url', 'https://api.spotify.com/v1'), '/');
}

/** Where Spotify sends people back to: the app's /spotify/callback page unless the config says otherwise. */
function spotify_redirect_uri(): string
{
    $configured = config('crowdnote', 'spotify_redirect_uri');
    if ($configured) {
        return $configured;
    }
    return site_origin() . '/spotify/callback';
}

/**
 * This site's address as the browser sees it. In development the React dev server forwards API calls
 * from 127.0.0.1:3000 and says so in X-Forwarded-Host; that header is only believed from this machine.
 */
function site_origin(): string
{
    $host = $_SERVER['HTTP_HOST'] ?? 'localhost';
    $https = ($_SERVER['HTTPS'] ?? '') !== '' && ($_SERVER['HTTPS'] ?? '') !== 'off';
    $local = in_array($_SERVER['REMOTE_ADDR'] ?? '', ['127.0.0.1', '::1'], true);
    if ($local && !empty($_SERVER['HTTP_X_FORWARDED_HOST'])) {
        $host = trim(explode(',', $_SERVER['HTTP_X_FORWARDED_HOST'])[0]);
        $https = ($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? 'http') === 'https';
    }
    if (!preg_match('/^[a-z0-9.\-\[\]:]+$/i', $host)) {
        $host = 'localhost';
    }
    return ($https ? 'https' : 'http') . '://' . $host;
}

/** The Spotify page that asks the person to let CrowdNote read their artists. */
function spotify_authorize_url(string $state, string $redirectUri): string
{
    return spotify_accounts_url() . '/authorize?' . http_build_query([
        'client_id' => config('crowdnote', 'spotify_client_id'),
        'response_type' => 'code',
        'redirect_uri' => $redirectUri,
        'scope' => SPOTIFY_SCOPES,
        'state' => $state,
    ]);
}

/** One HTTP request to Spotify. Returns [status code, decoded JSON or null]. */
function spotify_http(string $method, string $url, array $headers = [], ?array $form = null): array
{
    $ch = curl_init($url);
    $opts = [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => 10,
        CURLOPT_HTTPHEADER => array_merge(['Accept: application/json'], $headers),
        CURLOPT_USERAGENT => 'CrowdNote',
        CURLOPT_CUSTOMREQUEST => $method,
    ];
    if ($form !== null) {
        $opts[CURLOPT_POSTFIELDS] = http_build_query($form);
    }
    curl_setopt_array($ch, $opts);
    $body = curl_exec($ch);
    $code = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
    curl_close($ch);
    $data = is_string($body) ? json_decode($body, true) : null;
    return [$body === false ? 0 : $code, is_array($data) ? $data : null];
}

/** Trades an authorization code or a refresh token for tokens. Returns the token response, or null. */
function spotify_token(array $params): ?array
{
    $basic = base64_encode(config('crowdnote', 'spotify_client_id') . ':' . config('crowdnote', 'spotify_client_secret'));
    [$code, $data] = spotify_http('POST', spotify_accounts_url() . '/api/token', [
        'Authorization: Basic ' . $basic,
        'Content-Type: application/x-www-form-urlencoded',
    ], $params);
    return $code === 200 && !empty($data['access_token']) ? $data : null;
}

/** GET from the Web API with an access token. Returns [status code, data or null]. */
function spotify_get(string $token, string $path, array $query = []): array
{
    $url = spotify_api_url() . $path . ($query ? '?' . http_build_query($query) : '');
    return spotify_http('GET', $url, ['Authorization: Bearer ' . $token]);
}

/** A working access token for the user's linked account (refreshed if it ran out), or null. */
function spotify_access_token(int $userId): ?string
{
    $stmt = db()->prepare('SELECT access_token, refresh_token, expires_at, broken FROM spotify_links WHERE user_id = ?');
    $stmt->execute([$userId]);
    $link = $stmt->fetch();
    if (!$link || $link['broken']) {
        return null;
    }
    if ($link['expires_at'] && strtotime($link['expires_at'] . ' UTC') > time() + 60) {
        return $link['access_token'];
    }
    $fresh = spotify_token(['grant_type' => 'refresh_token', 'refresh_token' => $link['refresh_token']]);
    if (!$fresh) {
        // revoked at spotify.com/account/apps, or the app's access changed: they need to connect again
        db()->prepare('UPDATE spotify_links SET broken = 1 WHERE user_id = ?')->execute([$userId]);
        return null;
    }
    db()->prepare('UPDATE spotify_links SET access_token = ?, refresh_token = ?, expires_at = ? WHERE user_id = ?')->execute([
        $fresh['access_token'],
        $fresh['refresh_token'] ?? $link['refresh_token'], // Spotify sometimes sends a new one
        gmdate('Y-m-d H:i:s', time() + (int) ($fresh['expires_in'] ?? 3600)),
        $userId,
    ]);
    return $fresh['access_token'];
}

/**
 * Reads the person's top artists (the last 4 weeks, 6 months and all time) and the artists they
 * follow, and keeps them in spotify_artists. Returns false if Spotify wouldn't answer.
 */
function spotify_sync(int $userId, ?string $token = null): bool
{
    $token ??= spotify_access_token($userId);
    if (!$token) {
        return false;
    }
    $artists = [];
    $add = function (array $a, float $weight, ?int $rank, bool $follows) use (&$artists): void {
        $name = trim((string) ($a['name'] ?? ''));
        $key = substr(artist_key($name), 0, 200);
        if ($key === '') {
            return;
        }
        $artists[$key] ??= [
            'name' => mb_substr($name, 0, 300), 'weight' => 0.0, 'rank' => null, 'follows' => false,
            'image' => small_spotify_image($a['images'] ?? []),
            'url' => mb_substr((string) ($a['external_urls']['spotify'] ?? ''), 0, 300),
        ];
        $artists[$key]['weight'] += $weight;
        if ($rank !== null && ($artists[$key]['rank'] === null || $rank < $artists[$key]['rank'])) {
            $artists[$key]['rank'] = $rank;
        }
        $artists[$key]['follows'] = $artists[$key]['follows'] || $follows;
    };

    // what they play lately counts most, all-time favourites a little less
    $answered = false;
    foreach (['short_term' => 3.0, 'medium_term' => 2.5, 'long_term' => 2.0] as $range => $most) {
        [$code, $data] = spotify_get($token, '/me/top/artists', ['time_range' => $range, 'limit' => 50]);
        if ($code !== 200) {
            continue;
        }
        $answered = true;
        foreach (array_values($data['items'] ?? []) as $i => $a) {
            $add($a, $most * (1 - $i / 60), $i + 1, false);
        }
    }
    [$code, $data] = spotify_get($token, '/me/following', ['type' => 'artist', 'limit' => 50]);
    if ($code === 200) {
        $answered = true;
        foreach ($data['artists']['items'] ?? [] as $a) {
            $add($a, 1.0, null, true);
        }
    }
    if (!$answered) {
        return false;
    }

    $pdo = db();
    $pdo->beginTransaction();
    $pdo->prepare('DELETE FROM spotify_artists WHERE user_id = ?')->execute([$userId]);
    $insert = $pdo->prepare('INSERT INTO spotify_artists (user_id, artist_key, name, weight, top_rank, follows, image, url) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
    foreach ($artists as $key => $a) {
        $insert->execute([$userId, $key, $a['name'], round($a['weight'], 3), $a['rank'], $a['follows'] ? 1 : 0, $a['image'], $a['url']]);
    }
    $pdo->prepare('UPDATE spotify_links SET synced_at = ? WHERE user_id = ?')->execute([utc_now(), $userId]);
    $pdo->prepare('DELETE FROM discover_cache WHERE user_id = ?')->execute([$userId]);
    $pdo->commit();
    return true;
}

/** Spotify's smallest artist photo that's still at least 160px, for the little round faces. */
function small_spotify_image(array $images): string
{
    $best = null;
    foreach ($images as $i) {
        if (!empty($i['url']) && ($i['width'] ?? 0) >= 160 && ($best === null || ($i['width'] ?? 0) < ($best['width'] ?? 0))) {
            $best = $i;
        }
    }
    $best ??= $images[0] ?? null;
    return mb_substr((string) ($best['url'] ?? ''), 0, 500);
}

/** Reads the artists again if it's been a few days. Quietly does nothing if Spotify won't answer. */
function spotify_sync_if_stale(int $userId): void
{
    $stmt = db()->prepare('SELECT synced_at FROM spotify_links WHERE user_id = ? AND broken = 0');
    $stmt->execute([$userId]);
    $synced = $stmt->fetchColumn();
    if ($synced !== false && (!$synced || strtotime($synced . ' UTC') < time() - SPOTIFY_RESYNC_AFTER)) {
        spotify_sync($userId);
    }
}

/** What the app shows about the connection. */
function spotify_status(int $userId): array
{
    $stmt = db()->prepare('SELECT display_name, synced_at, broken FROM spotify_links WHERE user_id = ?');
    $stmt->execute([$userId]);
    $link = $stmt->fetch();
    $status = [
        'available' => spotify_ready(),
        'connected' => (bool) $link,
        'name' => $link['display_name'] ?? null,
        'synced_at' => !empty($link['synced_at']) ? str_replace(' ', 'T', $link['synced_at']) . 'Z' : null,
        'broken' => (bool) ($link['broken'] ?? false),
        'artists' => [],
    ];
    if ($link) {
        $stmt = db()->prepare('SELECT name, image, url, top_rank, follows FROM spotify_artists WHERE user_id = ? ORDER BY weight DESC LIMIT 12');
        $stmt->execute([$userId]);
        foreach ($stmt->fetchAll() as $a) {
            $status['artists'][] = [
                'name' => $a['name'], 'image' => $a['image'], 'url' => $a['url'],
                'top_rank' => $a['top_rank'] === null ? null : (int) $a['top_rank'], 'follows' => (bool) $a['follows'],
            ];
        }
    }
    return $status;
}

function spotify_disconnect(int $userId): void
{
    foreach (['spotify_artists', 'spotify_links', 'discover_cache'] as $table) {
        db()->prepare("DELETE FROM $table WHERE user_id = ?")->execute([$userId]);
    }
}
