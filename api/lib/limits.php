<?php
/**
 * Limits on how often something can be tried (guessing passwords, asking for reset emails). Who tried is only
 * kept as a keyed hash, for a day at most.
 */

const LOGIN_WINDOW = 15 * 60;
const LOGIN_TRIES = 10;          // wrong passwords for one username from one place
const LOGIN_TRIES_USER = 40;     // for one username from everywhere
const LOGIN_TRIES_PLACE = 50;    // from one place, for any username

/** The address a request came from. An IPv6 connection has a whole /64 to itself, so that counts as one. */
function client_place(): string
{
    $ip = (string) ($_SERVER['REMOTE_ADDR'] ?? '');
    $raw = @inet_pton($ip);
    return $raw !== false && strlen($raw) === 16 ? bin2hex(substr($raw, 0, 8)) : $ip;
}

function attempt_key(string $kind, string $who): string
{
    return hash_hmac('sha256', "$kind|$who", (string) config('client', 'password'));
}

/**
 * Counts a try. Returns its id, or null if there have been $max in the last $seconds already. It's counted
 * before the answer is known, so many tries at the same moment can't slip past.
 */
function take_attempt(string $kind, string $who, int $max, int $seconds): ?int
{
    $key = attempt_key($kind, $who);
    db()->prepare('DELETE FROM attempts WHERE created_at < ?')->execute([gmdate('Y-m-d H:i:s', time() - 86400)]);
    db()->prepare('INSERT INTO attempts (attempt_key, created_at) VALUES (?, ?)')->execute([$key, gmdate('Y-m-d H:i:s')]);
    $id = (int) db()->lastInsertId();
    $stmt = db()->prepare('SELECT COUNT(*) FROM attempts WHERE attempt_key = ? AND created_at > ? AND id <= ?');
    $stmt->execute([$key, gmdate('Y-m-d H:i:s', time() - $seconds), $id]);
    if ((int) $stmt->fetchColumn() > $max) {
        forget_attempts([$id]); // so waiting is enough, however often they press the button
        return null;
    }
    return $id;
}

/** Takes tries back that turned out fine. */
function forget_attempts(array $ids): void
{
    foreach (array_filter($ids) as $id) {
        db()->prepare('DELETE FROM attempts WHERE id = ?')->execute([$id]);
    }
}

function clear_attempts(string $kind, string $who): void
{
    db()->prepare('DELETE FROM attempts WHERE attempt_key = ?')->execute([attempt_key($kind, $who)]);
}
