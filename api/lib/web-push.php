<?php
/**
 * Notifications in browsers (Web Push: RFC 8030, 8188, 8291 and 8292). A browser that allows them gives an address at
 * its maker (Google, Mozilla, Apple or Microsoft) and a public key; what's sent there is encrypted so that only the
 * browser can read it, and signed with a key the site makes for itself the first time. public/sw.js shows them.
 */
require_once __DIR__ . '/site-state.php';
require_once __DIR__ . '/jwt.php';

const WEB_PUSH_BROWSERS = 10; // kept for one person, the latest
/** The only places notifications are sent to: a browser says which, so anything else could be made up. */
const WEB_PUSH_HOSTS = '/^(fcm\.googleapis\.com|[a-z0-9.-]+\.push\.services\.mozilla\.com|[a-z0-9.-]+\.push\.apple\.com|[a-z0-9.-]+\.notify\.windows\.com)$/';
const P256_DER = "\x30\x59\x30\x13\x06\x07\x2a\x86\x48\xce\x3d\x02\x01\x06\x08\x2a\x86\x48\xce\x3d\x03\x01\x07\x03\x42\x00"; // what goes before a bare public key

function from_base64url(string $text): string
{
    return (string) base64_decode(strtr($text, '-_', '+/'), true);
}

function web_push_address_ok(string $url): bool
{
    $p = parse_url($url);
    return strlen($url) <= 1000 && preg_match('/^[\x21-\x7e]+$/', $url) && ($p['scheme'] ?? '') === 'https' && !isset($p['port']) && !isset($p['user'])
        && preg_match(WEB_PUSH_HOSTS, $p['host'] ?? '');
}

/** The site's key: PEM. */
function web_push_key(): string
{
    return site_secret('web_push_key', function (): string {
        openssl_pkey_export(new_p256(), $pem);
        return $pem;
    });
}

function new_p256(): OpenSSLAsymmetricKey
{
    return openssl_pkey_new(['curve_name' => 'prime256v1', 'private_key_type' => OPENSSL_KEYTYPE_EC]) ?: throw new RuntimeException('could not make a key');
}

/** The 65 bytes browsers know a public key by. */
function p256_point(OpenSSLAsymmetricKey $key): string
{
    $ec = openssl_pkey_get_details($key)['ec'];
    return "\x04" . str_pad($ec['x'], 32, "\0", STR_PAD_LEFT) . str_pad($ec['y'], 32, "\0", STR_PAD_LEFT);
}

/** What a browser needs to sign up. */
function web_push_public_key(): string
{
    return base64url(p256_point(openssl_pkey_get_private(web_push_key())));
}

/** $text encrypted for one browser, or null if its key is no good. $own and $salt are only given in tests. */
function web_push_encrypt(string $text, string $p256dh, string $auth, ?OpenSSLAsymmetricKey $own = null, ?string $salt = null): ?string
{
    $theirs = from_base64url($p256dh);
    $secret = from_base64url($auth);
    if (strlen($theirs) !== 65 || strlen($secret) !== 16) {
        return null;
    }
    $public = openssl_pkey_get_public("-----BEGIN PUBLIC KEY-----\n" . chunk_split(base64_encode(P256_DER . $theirs), 64, "\n") . "-----END PUBLIC KEY-----\n");
    $own ??= new_p256();
    $shared = $public ? openssl_pkey_derive($public, $own, 32) : false;
    if ($shared === false) {
        return null;
    }
    $salt ??= random_bytes(16);
    $point = p256_point($own);
    $ikm = hash_hkdf('sha256', $shared, 32, "WebPush: info\0$theirs$point", $secret);
    $key = hash_hkdf('sha256', $ikm, 16, "Content-Encoding: aes128gcm\0", $salt);
    $nonce = hash_hkdf('sha256', $ikm, 12, "Content-Encoding: nonce\0", $salt);
    $sealed = openssl_encrypt("$text\x02", 'aes-128-gcm', $key, OPENSSL_RAW_DATA, $nonce, $tag);
    return $salt . pack('N', 4096) . chr(65) . $point . $sealed . $tag;
}

/** Sends $payload to each of these rows of web_push, all at once, and forgets browsers that have gone. */
function web_push_deliver(array $browsers, string $payload, string $replaces, bool $quiet): void
{
    if (!$browsers) {
        return;
    }
    $key = openssl_pkey_get_private(web_push_key());
    $public = base64url(p256_point($key));
    $contact = config('crowdnote', 'site_url') ?? 'https://crowdnote.colinmatti.com'; // who to ask if something's wrong with these
    $multi = curl_multi_init();
    $calls = [];
    foreach ($browsers as $i => $b) {
        $body = web_push_encrypt($payload, $b['p256dh'], $b['auth']);
        if ($body === null || !web_push_address_ok($b['endpoint'])) {
            continue;
        }
        $claims = base64url('{"typ":"JWT","alg":"ES256"}') . '.' . base64url(json_encode(['aud' => 'https://' . parse_url($b['endpoint'], PHP_URL_HOST), 'exp' => time() + 12 * 3600, 'sub' => $contact], JSON_UNESCAPED_SLASHES));
        openssl_sign($claims, $der, $key, OPENSSL_ALGO_SHA256);
        $calls[$i] = curl_init($b['endpoint']);
        curl_setopt_array($calls[$i], [
            CURLOPT_POSTFIELDS => $body,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_PROTOCOLS => CURLPROTO_HTTPS,
            CURLOPT_CONNECTTIMEOUT => 5,
            CURLOPT_TIMEOUT => 10,
            CURLOPT_HTTPHEADER => [
                "Authorization: vapid t=$claims." . base64url(der_to_jose($der)) . ", k=$public",
                'Content-Encoding: aes128gcm', 'Content-Type: application/octet-stream', 'TTL: ' . 2 * 86400, 'Urgency: ' . ($quiet ? 'low' : 'normal'),
                // one that hasn't been delivered yet is replaced; one that has, by its tag in sw.js
                ...($replaces !== '' ? ['Topic: ' . substr(hash('sha256', $replaces), 0, 32)] : []),
            ],
        ]);
        curl_multi_add_handle($multi, $calls[$i]);
    }
    do {
        $status = curl_multi_exec($multi, $running);
        if ($running) {
            curl_multi_select($multi, 1);
        }
    } while ($running && $status === CURLM_OK);
    foreach ($calls as $i => $call) {
        $code = (int) curl_getinfo($call, CURLINFO_RESPONSE_CODE);
        if ($code === 404 || $code === 410) {
            db()->prepare('DELETE FROM web_push WHERE id = ?')->execute([$browsers[$i]['id']]);
        } elseif ($code < 200 || $code >= 300) {
            error_log('[crowdnote api] ' . parse_url($browsers[$i]['endpoint'], PHP_URL_HOST) . " didn't take a notification: $code " . substr((string) curl_multi_getcontent($call), 0, 200) . curl_error($call));
        }
        curl_multi_remove_handle($multi, $call);
    }
    curl_multi_close($multi);
}
