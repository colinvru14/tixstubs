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
function send_mail(string $to, string $subject, string $text, string $html, array $headers = []): bool
{
    $dir = config('crowdnote', 'mail_dir');
    if ($dir !== null) {
        if (!is_dir($dir)) {
            mkdir($dir, 0700, true);
        }
        $file = $dir . '/' . gmdate('Ymd-His') . '-' . bin2hex(random_bytes(3));
        return file_put_contents("$file.txt", "To: $to\nSubject: $subject\n" . implode('', array_map(fn ($k, $v) => "$k: $v\n", array_keys($headers), $headers)) . "\n$text") !== false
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
        ] + $headers,
        '-f' . $from
    );
}

/**
 * Sends an email that looks like CrowdNote: a line or two, maybe a picture card, and a button.
 * $cardText and $cardHtml are the same card for each version ('' for none; the HTML goes in as it is).
 * $note is small print under the button, $why goes at the very bottom, with $extra [label, link] after it.
 * $headers are extra ones for the email, which nobody typed.
 */
function send_page(string $to, string $subject, string $lead, string $cardText, string $cardHtml, string $button, string $link, string $note, string $why, ?array $extra = null, array $headers = []): bool
{
    $text = "$lead\n\n" . ($cardText !== '' ? "$cardText\n\n" : '') . "$button:\n$link\n\n" . ($note !== '' ? "$note\n\n" : '')
        . "--\n$why\n" . ($extra ? "$extra[0]: $extra[1]\n" : '') . "Questions? support@colinmatti.com\n";
    $e = fn (string $s) => htmlspecialchars($s, ENT_QUOTES);
    $html = '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>' . $e($subject) . '</title></head>'
        . '<body style="margin:0;background:#0f1023;font-family:-apple-system,BlinkMacSystemFont,\'Segoe UI\',Roboto,Helvetica,Arial,sans-serif">'
        . '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#0f1023"><tr><td align="center" style="padding:32px 14px">'
        . '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:540px;background:#181a36;border-radius:26px"><tr><td style="padding:30px">'
        . '<div style="padding-bottom:22px;font-size:18px;font-weight:800;color:#ffffff"><img src="' . $e(mail_site()) . '/email-logo.png" width="28" height="28" alt="" style="vertical-align:middle;margin-right:8px">CrowdNote</div>'
        . '<p style="margin:0 0 24px;font-size:17px;line-height:1.55;color:#e6e9f7">' . $e($lead) . '</p>' . $cardHtml
        . '<table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="background:#5b6fe0;border-radius:999px"><a href="' . $e($link) . '" style="display:inline-block;padding:15px 30px;font-size:16px;font-weight:700;color:#ffffff;text-decoration:none">' . $e($button) . '</a></td></tr></table>'
        . ($note !== '' ? '<p style="margin:18px 0 0;font-size:13px;color:#9aa0b8">' . $e($note) . '</p>' : '')
        . '</td></tr></table><p style="max-width:500px;margin:20px auto 0;font-size:12px;line-height:1.6;color:#8e95b3">' . $e($why)
        . ($extra ? ' <a href="' . $e($extra[1]) . '" style="color:#a9b8f3">' . $e($extra[0]) . '</a>.' : '') . ' Questions? support@colinmatti.com</p>'
        . '</td></tr></table></body></html>';
    return send_mail($to, $subject, $text, $html, $headers);
}

/** Text someone typed, made fit for an email: one line, not too long, and nothing that turns into a link. */
function mail_line(string $text, int $max = 80): string
{
    $text = trim(preg_replace('/[\s\p{C}]+/u', ' ', $text) ?? '');
    $text = preg_replace('#\b(https?|ftp)://#i', '', $text);
    $text = preg_replace('/(?<=\w)\.(?=\w)/u', ".\u{200B}", $text); // "evil.example" isn't made a link
    return mb_strlen($text) > $max ? mb_substr($text, 0, $max - 1) . '…' : $text;
}
