<?php
/**
 * Sending email. Config ([crowdnote] group):
 *   mail_from   the address emails come from, on a domain this server is allowed to send for (production)
 *   mail_dir    instead of sending, write each email into this folder as .html and .txt (development, tests)
 *   site_url    this site's address, for links in emails, e.g. https://crowdnote.example.com. Needed with
 *               mail_from: the address a request came in on can be made up by whoever sent it.
 */

function mail_ready(): bool
{
    return config('crowdnote', 'mail_dir') !== null
        || (config('crowdnote', 'mail_from') !== null && config('crowdnote', 'site_url') !== null);
}

/** The site's address for links in emails, without a slash at the end. */
function mail_site(): string
{
    return rtrim(config('crowdnote', 'site_url') ?? site_origin(), '/');
}

/** Sends one email. Returns whether it was handed over (which isn't a promise that it arrives). */
function send_mail(string $to, string $subject, string $text, string $html): bool
{
    $dir = config('crowdnote', 'mail_dir');
    if ($dir !== null) {
        if (!is_dir($dir)) {
            mkdir($dir, 0700, true);
        }
        $file = $dir . '/' . gmdate('Ymd-His') . '-' . bin2hex(random_bytes(3));
        return file_put_contents("$file.txt", "To: $to\nSubject: $subject\n\n$text") !== false
            && file_put_contents("$file.html", $html) !== false;
    }
    $from = (string) config('crowdnote', 'mail_from');
    if (!filter_var($from, FILTER_VALIDATE_EMAIL) || !filter_var($to, FILTER_VALIDATE_EMAIL)) {
        return false;
    }
    $boundary = 'cn' . bin2hex(random_bytes(12));
    $part = fn (string $type, string $body) => "--$boundary\r\nContent-Type: $type; charset=utf-8\r\n"
        . "Content-Transfer-Encoding: base64\r\n\r\n" . chunk_split(base64_encode($body));
    return mail(
        $to,
        mb_encode_mimeheader(mail_line($subject, 150), 'UTF-8', 'B', "\r\n", 9),
        $part('text/plain', $text) . $part('text/html', $html) . "--$boundary--\r\n",
        [
            'From' => "CrowdNote <$from>",
            'MIME-Version' => '1.0',
            'Content-Type' => "multipart/alternative; boundary=\"$boundary\"",
            'Message-ID' => '<' . bin2hex(random_bytes(12)) . '@' . substr(strrchr($from, '@'), 1) . '>',
            'Auto-Submitted' => 'auto-generated',
        ],
        '-f' . $from
    );
}

/** Text someone typed, made fit for an email: one line, not too long, and nothing that turns into a link. */
function mail_line(string $text, int $max = 80): string
{
    $text = trim(preg_replace('/[\s\p{C}]+/u', ' ', $text) ?? '');
    $text = preg_replace('#\b(https?|ftp)://#i', '', $text);
    $text = preg_replace('/(?<=\w)\.(?=\w)/u', ".\u{200B}", $text); // "evil.example" isn't made a link
    return mb_strlen($text) > $max ? mb_substr($text, 0, $max - 1) . '…' : $text;
}
