<?php
/**
 * Shared setup for every CrowdNote API endpoint: config, database, sessions and JSON helpers.
 *
 * Configuration is read from an option file kept OUTSIDE the web root:
 *   - the path in the CROWDNOTE_CONFIG environment variable, if set (local development), or
 *   - ~/.crowdnote-db.cnf in the hosting account's home folder (production on SiteGround).
 *
 * The file uses MySQL option-file syntax, so the [client] group also works with the mysql CLI:
 *
 *   [client]
 *   user=...
 *   password=...
 *   database=...
 *   host=localhost        ; or socket=/path/to/mysql.sock, port=3306
 *
 *   [crowdnote]
 *   session_dir=/home/<account>/.crowdnote-sessions
 *   setlistfm_key=...
 *   ticketmaster_key=...
 *   spotify_client_id=...       (optional: Connect Spotify, see lib/spotify.php)
 *   spotify_client_secret=...
 */

declare(strict_types=1);

ini_set('display_errors', '0');
error_reporting(E_ALL);

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');

require_once __DIR__ . '/errors.php';

set_exception_handler(function (Throwable $e): void {
    error_log('[crowdnote api] ' . $e);
    record_exception($e);
    if (!headers_sent()) {
        http_response_code(500);
    }
    echo json_encode(['status' => -1, 'message' => 'Something went wrong on our end. Please try again later.']);
});

// what no handler can catch, like running out of memory
register_shutdown_function(function (): void {
    $e = error_get_last();
    if ($e && in_array($e['type'], [E_ERROR, E_CORE_ERROR, E_COMPILE_ERROR], true)) {
        record_error('server', strtok($e['message'], "\n"), substr((string) strstr($e['file'], '/api/'), 1) . ":{$e['line']}", (string) ($_SERVER['REQUEST_URI'] ?? ''));
    }
});

const SESSION_LIFETIME = 60 * 60 * 24 * 30; // 30 days
const SESSION_NAME = 'crowdnote_session';

function home_dir(): string
{
    $home = getenv('HOME');
    if (!$home && function_exists('posix_getpwuid')) {
        $home = posix_getpwuid(posix_geteuid())['dir'] ?? '';
    }
    if (!$home) {
        throw new RuntimeException('Cannot find the home folder to load the config from.');
    }
    return rtrim($home, '/');
}

/** Parses a MySQL-style option file into [group => [key => value]]. */
function parse_option_file(string $path): array
{
    $lines = @file($path, FILE_IGNORE_NEW_LINES);
    if ($lines === false) {
        throw new RuntimeException("Cannot read config file $path");
    }
    $groups = [];
    $group = '';
    foreach ($lines as $line) {
        $line = trim($line);
        if ($line === '' || $line[0] === '#' || $line[0] === ';') {
            continue;
        }
        if (preg_match('/^\[(.+)\]$/', $line, $m)) {
            $group = strtolower(trim($m[1]));
            continue;
        }
        $parts = explode('=', $line, 2);
        $key = strtolower(trim($parts[0]));
        $value = isset($parts[1]) ? trim($parts[1]) : '';
        if (strlen($value) >= 2 && ($value[0] === '"' || $value[0] === "'") && substr($value, -1) === $value[0]) {
            $value = substr($value, 1, -1);
        }
        $groups[$group][$key] = $value;
    }
    return $groups;
}

function config(string $group, string $key, ?string $default = null): ?string
{
    static $config = null;
    if ($config === null) {
        $path = getenv('CROWDNOTE_CONFIG') ?: home_dir() . '/.crowdnote-db.cnf';
        $config = parse_option_file($path);
    }
    $value = $config[$group][$key] ?? '';
    return $value !== '' ? $value : $default;
}

/** The database. $fresh connects again, for long jobs whose connection may have timed out. */
function db(bool $fresh = false): PDO
{
    static $pdo = null;
    if ($pdo === null || $fresh) {
        $dsn = 'mysql:dbname=' . config('client', 'database') . ';charset=utf8mb4';
        $socket = config('client', 'socket');
        if ($socket) {
            $dsn .= ';unix_socket=' . $socket;
        } else {
            $dsn .= ';host=' . config('client', 'host', 'localhost') . ';port=' . config('client', 'port', '3306');
        }
        $pdo = new PDO($dsn, config('client', 'user'), config('client', 'password'), [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
        ]);
    }
    return $pdo;
}

/** Sends a JSON response and stops. */
function respond(array $data, int $code = 200): never
{
    http_response_code($code);
    echo json_encode($data);
    exit;
}

/** Returns the request method, or answers 405 if it isn't one of $allowed. */
function method(string ...$allowed): string
{
    $method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
    if (!in_array($method, $allowed, true)) {
        header('Allow: ' . implode(', ', $allowed));
        respond(['status' => -1, 'message' => 'Method not allowed'], 405);
    }
    return $method;
}

/**
 * Reads a JSON request body as an array of strings.
 * Requiring the application/json content type also blocks cross-site form posts (CSRF),
 * because browsers can't send that type to another site without a CORS preflight we never allow.
 */
function json_body(): array
{
    $data = json_body_raw();
    $clean = [];
    foreach ($data as $key => $value) {
        if (is_string($value) || is_int($value) || is_float($value)) {
            $clean[$key] = trim((string) $value);
        }
    }
    return $clean;
}

/** Reads a JSON request body as decoded (nested arrays kept). Same content-type rule as json_body(). */
function json_body_raw(): array
{
    $type = $_SERVER['CONTENT_TYPE'] ?? '';
    if (stripos($type, 'application/json') !== 0) {
        respond(['status' => -1, 'message' => 'Expected a JSON request body'], 415);
    }
    $data = json_decode((string) file_get_contents('php://input'), true);
    if (!is_array($data)) {
        respond(['status' => -1, 'message' => 'Invalid JSON'], 400);
    }
    return $data;
}

function start_session(): void
{
    if (session_status() === PHP_SESSION_ACTIVE) {
        return;
    }
    $dir = config('crowdnote', 'session_dir');
    if ($dir) {
        if (!is_dir($dir)) {
            mkdir($dir, 0700, true);
        }
        session_save_path($dir);
    }
    ini_set('session.gc_maxlifetime', (string) SESSION_LIFETIME);
    ini_set('session.use_strict_mode', '1');
    $https = ($_SERVER['HTTPS'] ?? '') !== '' && ($_SERVER['HTTPS'] ?? '') !== 'off';
    session_name(SESSION_NAME);
    session_set_cookie_params([
        'lifetime' => SESSION_LIFETIME,
        'path' => '/',
        'secure' => $https,
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
    session_start();
}

/** Logs a user in on this session, with a fresh session id to prevent session fixation. */
function log_in(int $userId): void
{
    start_session();
    session_regenerate_id(true);
    $_SESSION['user_id'] = $userId;
    $_SESSION['login_version'] = login_version($userId);
}

/** Goes up when an account's password changes, which ends the sessions from before. Null if the account is gone. */
function login_version(int $userId): ?int
{
    $stmt = db()->prepare('SELECT login_version FROM users WHERE id = ?');
    $stmt->execute([$userId]);
    $version = $stmt->fetchColumn();
    return $version === false ? null : (int) $version;
}

/** Returns the logged-in user's id, or answers 401. */
function require_user(): int
{
    if (empty($_COOKIE[SESSION_NAME])) { // no cookie: don't create a session just to say no
        respond(['status' => 0, 'message' => 'Not logged in'], 401);
    }
    start_session();
    if (session_id() !== $_COOKIE[SESSION_NAME]) {
        // The browser's session is gone (logged out, or replaced a moment ago by a login in a request
        // running alongside this one). Strict mode just made a new, empty one: drop it and don't send
        // its cookie, which would overwrite the fresh login cookie in this browser.
        session_destroy();
        header_remove('Set-Cookie');
        respond(['status' => 0, 'message' => 'Not logged in'], 401);
    }
    $id = $_SESSION['user_id'] ?? null;
    if (!is_int($id) || login_version($id) !== ($_SESSION['login_version'] ?? 0)) {
        respond(['status' => 0, 'message' => 'Not logged in'], 401);
    }
    session_write_close(); // release the session lock so parallel requests don't queue
    return $id;
}

/** Reads a positive integer id from the query string, or answers 400. */
function query_id(): int
{
    return query_int('id');
}

/** Reads a positive integer from the query string, or answers 400. */
function query_int(string $name): int
{
    $value = filter_var($_GET[$name] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
    if ($value === false) {
        respond(['status' => -1, 'message' => "Missing or invalid $name"], 400);
    }
    return $value;
}

function valid_date(string $value): bool
{
    $d = DateTime::createFromFormat('!Y-m-d', $value);
    return $d !== false && $d->format('Y-m-d') === $value;
}

/** Only allow http(s) image links, so a stored cover image can't be a javascript: URL. */
function valid_url_or_empty(string $value): bool
{
    return $value === '' || (filter_var($value, FILTER_VALIDATE_URL) && preg_match('#^https?://#i', $value));
}

/** GETs a JSON document from a third-party API. Returns null on any failure. */
function fetch_json(string $url, array $headers = [], ?int &$code = null, ?array &$error = null): ?array
{
    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => 10,
        CURLOPT_HTTPHEADER => array_merge(['Accept: application/json'], $headers),
        CURLOPT_USERAGENT => 'CrowdNote',
    ]);
    $body = curl_exec($ch);
    $code = curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
    curl_close($ch);
    $data = is_string($body) ? json_decode($body, true) : null;
    $data = is_array($data) ? $data : null;
    $error = null;
    if ($code < 200 || $code >= 300) {
        $error = $data; // what it said went wrong, if it did
        return null;
    }
    return $data;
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
