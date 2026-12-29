<?php
/**
 * Things that broke, on the server or in someone's browser: kept in error_reports, the same one as one row, and emailed
 * to ERRORS_TO once a day at most (send_error_summary, from notify.php). They don't say whose they were, and anything
 * in them that could be private (what's after ? or # in an address, emails, codes) is taken out before they're kept.
 */
const ERRORS_TO = 'errors@crowdnote.colinmatti.com';
const ERRORS_KEEP_DAYS = 30;
const ERRORS_NEW_A_DAY = 200;    // different ones; more than that isn't worth reading
const ERRORS_LISTED = 20;        // in one email
const ERRORS_EVERY = 20 * 3600;
const BACKUP_LATE = 3 * 86400;   // see scripts/backup.sh
const BACKUP_NAG = 7 * 86400;

/** Takes out what could be private, and what makes the same problem look like another. */
function clean_error(string $text, int $max): string
{
    $text = mb_scrub($text, 'UTF-8');
    $text = preg_replace('~(https?://[^\s?#)\'"]*)[?#][^\s)\'":]*~i', '$1', $text) ?? '';
    $text = preg_replace('/[^\s@<>"\'(]+@[^\s@<>"\')]+\.[a-z]{2,}/i', '(email)', $text) ?? '';
    $text = preg_replace('/\b(?=[\w-]*\d)[\w-]{24,}/', '(code)', $text) ?? '';
    return mb_substr(trim(preg_replace('/[^\P{C}\n]+/u', '', $text) ?? ''), 0, $max);
}

/** Keeps one. Never fails: whatever called it has its own problem already. */
function record_error(string $source, string $message, string $detail = '', string $page = '', string $browser = ''): void
{
    try {
        $message = clean_error($message, 500);
        $detail = clean_error($detail, 4000);
        if ($message === '') {
            return;
        }
        $page = preg_replace('~/\d+(?=/|$)~', '/#', preg_replace('~^(/u/).*~', '$1…', strtok($page, '?#') ?: '')) ?? '';
        $now = gmdate('Y-m-d H:i:s');
        $key = hash('sha256', $source . '|' . preg_replace('/\d+/', '#', $message) . '|' . strtok($detail, "\n"));
        $stmt = db()->prepare('UPDATE error_reports SET times = times + 1, waiting = waiting + 1, last_at = ?, page = ?, browser = ? WHERE error_key = ?');
        $stmt->execute([$now, mb_substr($page, 0, 200), clean_error($browser, 300), $key]);
        if ($stmt->rowCount()) {
            return;
        }
        $stmt = db()->prepare('SELECT COUNT(*) FROM error_reports WHERE first_at > ?');
        $stmt->execute([gmdate('Y-m-d H:i:s', time() - 86400)]);
        if ((int) $stmt->fetchColumn() < ERRORS_NEW_A_DAY) {
            db()->prepare('INSERT INTO error_reports (error_key, source, message, detail, page, browser, first_at, last_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                ON DUPLICATE KEY UPDATE times = times + 1, waiting = waiting + 1')
                ->execute([$key, $source, $message, $detail, mb_substr($page, 0, 200), clean_error($browser, 300), $now, $now]);
        }
    } catch (Throwable $e) {
        error_log('[crowdnote api] could not keep an error: ' . $e->getMessage());
    }
}

/** An exception, without the values that were passed around (a password could be one). */
function record_exception(Throwable $e): void
{
    $place = fn (?string $file, ?int $line) => substr((string) strstr((string) $file, '/api/'), 1) . ":$line";
    $lines = [$place($e->getFile(), $e->getLine())];
    foreach (array_slice($e->getTrace(), 0, 12) as $step) {
        $lines[] = $place($step['file'] ?? null, $step['line'] ?? null) . ' ' . $step['function'];
    }
    record_error('server', get_class($e) . ': ' . $e->getMessage(), implode("\n", $lines), (string) ($_SERVER['REQUEST_URI'] ?? ''));
}

/** Emails what's new since the last one, and says so if the daily backup has stopped. Returns how many errors it told of. */
function send_error_summary(): int
{
    db()->prepare('DELETE FROM error_reports WHERE last_at < ?')->execute([gmdate('Y-m-d H:i:s', time() - ERRORS_KEEP_DAYS * 86400)]);
    if (!mail_ready()) {
        return 0;
    }
    $backup = site_state('backup_at');
    if ($backup !== null && (int) $backup < time() - BACKUP_LATE && (int) site_state('backup_told') < time() - BACKUP_NAG) {
        $days = intdiv(time() - (int) $backup, 86400);
        if (send_page(ERRORS_TO, "CrowdNote hasn’t been backed up for $days days", "The last daily backup was $days days ago. It runs on your Mac, so check that it’s been on and online, and look in ~/CrowdNote-backups/backup.log.",
            '', '', 'Open CrowdNote', mail_site(), '', 'Sent by CrowdNote because its daily backup stopped.')) {
            set_site_state('backup_told', (string) time());
        }
    }
    if ((int) site_state('errors_sent_at') > time() - ERRORS_EVERY) {
        return 0;
    }
    $rows = db()->query('SELECT * FROM error_reports WHERE waiting > 0 ORDER BY waiting DESC, last_at DESC')->fetchAll();
    if (!$rows) {
        return 0;
    }
    $e = fn (string $s) => htmlspecialchars($s, ENT_QUOTES);
    $text = $html = '';
    foreach (array_slice($rows, 0, ERRORS_LISTED) as $row) {
        $about = implode(' · ', array_filter([
            $row['source'] === 'server' ? 'On the server' : 'In a browser',
            $row['waiting'] . ($row['waiting'] == 1 ? ' time' : ' times'),
            $row['page'],
            'last at ' . substr($row['last_at'], 0, 16) . ' UTC',
        ], fn ($part) => $part !== ''));
        $steps = implode("\n", array_slice(explode("\n", $row['detail']), 0, 5));
        $text .= "{$row['message']}\n$about\n" . ($row['browser'] !== '' ? "{$row['browser']}\n" : '') . "$steps\n\n";
        $html .= '<div style="margin:0 0 16px;padding:16px;background:#10122a;border-radius:16px"><strong style="font-size:15px;color:#ffffff;word-break:break-word">' . $e($row['message']) . '</strong>'
            . '<p style="margin:6px 0 0;font-size:13px;color:#a9b8f3">' . $e($about) . '</p>'
            . ($row['browser'] !== '' ? '<p style="margin:4px 0 0;font-size:12px;color:#8e95b3">' . $e($row['browser']) . '</p>' : '')
            . '<pre style="margin:10px 0 0;font-size:12px;line-height:1.5;color:#c3c9e4;white-space:pre-wrap;word-break:break-word">' . $e($steps) . '</pre></div>';
    }
    $count = count($rows);
    $more = $count > ERRORS_LISTED ? 'And ' . ($count - ERRORS_LISTED) . ' more, in the error_reports table.' : '';
    $sent = send_page(ERRORS_TO, 'CrowdNote: ' . ($count === 1 ? 'something broke' : "$count things broke"),
        $count === 1 ? 'Something broke since the last of these emails.' : "$count different things broke since the last of these emails, the most frequent first.",
        trim($text), $html, 'Open CrowdNote', mail_site(), $more, 'Sent once a day at most, only when something broke.');
    if (!$sent) {
        return 0;
    }
    set_site_state('errors_sent_at', (string) time());
    $stmt = db()->prepare('UPDATE error_reports SET waiting = GREATEST(0, waiting - ?) WHERE error_key = ?'); // it may have happened again just now
    foreach ($rows as $row) {
        $stmt->execute([$row['waiting'], $row['error_key']]);
    }
    return $count;
}
