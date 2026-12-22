<?php
/**
 * Signing in with Google or Apple (OpenID Connect, authorization code flow).
 *
 *   1. POST auth/start/ {provider}: we keep a one-time state and nonce in the session and send the
 *      browser to the provider.
 *   2. The provider sends it back with a code: Google to the app's /auth/google page; Apple (which
 *      posts a form, and can't come back to a page) to api/auth/apple/return/, which passes the code
 *      on to /auth/apple.
 *   3. That page posts the code to auth/finish/. We trade it for an ID token, straight from the
 *      provider over HTTPS (so, as OpenID Connect allows, the token's signature needn't be checked
 *      again), check it's for us, recent and carries our nonce, and then:
 *        - someone who has signed in this way before is logged in;
 *        - someone whose email already has a password account is asked to log in with the password
 *          once, which connects the two (we never connect them on the email alone: emails on
 *          password accounts aren't verified, so someone could have signed up with yours);
 *        - anyone else picks a username to finish making their account (auth/complete/).
 *
 * The iPhone app does the same with {client: "ios"} at step 1:
 *   - Google: in the system's sign-in sheet, with the website's client. The state starts with "ios-", which
 *     tells the /auth/google page to hand the answer to the app (crowdnote://auth/google) and not use it.
 *   - Apple: with the phone's own sheet, given our nonce. Its code is for the app's bundle id, so that's who
 *     we trade it as. The app and the Services ID are the same team's, so a person has the same id in both.
 *
 * Config ([crowdnote] group):
 *   google_client_id, google_client_secret    a "Web application" OAuth client at console.cloud.google.com
 *   apple_client_id                           the Services ID (e.g. com.colinmatti.crowdnote.web)
 *   apple_app_id                              the iPhone app's bundle id, if not APPLE_APP_ID below
 *   apple_team_id, apple_key_id               from developer.apple.com
 *   apple_private_key_file                    the path to the .p8 key, outside the web root
 * The *_auth_url, *_token_url and *_issuer settings point somewhere else only for tests.
 */
require_once __DIR__ . '/accounts.php';

const OAUTH_PROVIDERS = ['google', 'apple'];
const APPLE_APP_ID = 'com.colinmatti.crowdnote';
const OAUTH_STATE_LIFETIME = 600;  // 10 minutes to get through the provider's page
const OAUTH_PENDING_LIFETIME = 1800; // and 30 to finish signing up or log in to connect

function oauth_ready(string $provider): bool
{
    if ($provider === 'google') {
        return (bool) (config('crowdnote', 'google_client_id') && config('crowdnote', 'google_client_secret'));
    }
    if ($provider === 'apple') {
        $file = config('crowdnote', 'apple_private_key_file');
        return config('crowdnote', 'apple_client_id') && config('crowdnote', 'apple_team_id')
            && config('crowdnote', 'apple_key_id') && $file && is_readable($file);
    }
    return false;
}

function oauth_setting(string $provider, string $what): string
{
    $defaults = [
        'google' => [
            'auth_url' => 'https://accounts.google.com/o/oauth2/v2/auth',
            'token_url' => 'https://oauth2.googleapis.com/token',
            'issuer' => 'https://accounts.google.com',
        ],
        'apple' => [
            'auth_url' => 'https://appleid.apple.com/auth/authorize',
            'token_url' => 'https://appleid.apple.com/auth/token',
            'issuer' => 'https://appleid.apple.com',
        ],
    ];
    return config('crowdnote', "{$provider}_{$what}", $defaults[$provider][$what]);
}

/** Where the provider sends people back to. */
function oauth_redirect_uri(string $provider): string
{
    $configured = config('crowdnote', "{$provider}_redirect_uri");
    if ($configured) {
        return $configured;
    }
    return site_origin() . ($provider === 'apple' ? '/api/auth/apple/return/' : '/auth/google');
}

/**
 * Remembers a one-time state for this browser (or the iPhone app) and returns
 * ['url' => the provider's sign-in page, 'state', 'nonce'].
 */
function oauth_start(string $provider, bool $ios = false): array
{
    $state = ($ios ? 'ios-' : '') . bin2hex(random_bytes(16));
    $nonce = bin2hex(random_bytes(16));
    $redirect = oauth_redirect_uri($provider);
    start_session();
    $pending = array_filter($_SESSION['oauth_states'] ?? [], fn ($s) => $s['at'] > time() - OAUTH_STATE_LIFETIME);
    $pending[$state] = ['provider' => $provider, 'nonce' => $nonce, 'redirect' => $redirect, 'ios' => $ios, 'at' => time()];
    $_SESSION['oauth_states'] = array_slice($pending, -5, null, true); // a few tabs at once at most
    session_write_close();

    $params = [
        'client_id' => config('crowdnote', "{$provider}_client_id"),
        'redirect_uri' => $redirect,
        'response_type' => 'code',
        'state' => $state,
        'nonce' => $nonce,
    ];
    if ($provider === 'google') {
        $params += ['scope' => 'openid email profile', 'prompt' => 'select_account'];
    } else {
        // asking for name or email makes Apple post its answer as a form
        $params += ['scope' => 'name email', 'response_mode' => 'form_post'];
    }
    $url = oauth_setting($provider, 'auth_url');
    return ['url' => $url . (str_contains($url, '?') ? '&' : '?') . http_build_query($params), 'state' => $state, 'nonce' => $nonce];
}

/** Takes back the state saved by oauth_start (each works once). Returns it, or null if it's unknown or old. */
function oauth_take_state(string $provider, string $state): ?array
{
    start_session();
    $saved = $_SESSION['oauth_states'][$state] ?? null;
    unset($_SESSION['oauth_states'][$state]);
    session_write_close();
    if (!$saved || $saved['provider'] !== $provider || $saved['at'] < time() - OAUTH_STATE_LIFETIME) {
        return null;
    }
    return $saved;
}

/**
 * Trades the code for the person's identity: ['sub', 'email', 'email_verified', 'fname', 'lname'],
 * or null if the provider says no or the ID token isn't right.
 */
function oauth_identity(string $provider, string $code, array $saved): ?array
{
    $native = $provider === 'apple' && !empty($saved['ios']); // from the phone's own sheet
    $clientId = $native ? config('crowdnote', 'apple_app_id', APPLE_APP_ID) : config('crowdnote', "{$provider}_client_id");
    $secret = $provider === 'apple' ? apple_client_secret($clientId) : config('crowdnote', 'google_client_secret');
    if ($secret === null || $code === '') {
        return null;
    }
    $ch = curl_init(oauth_setting($provider, 'token_url'));
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => 10,
        CURLOPT_POST => true,
        CURLOPT_HTTPHEADER => ['Accept: application/json', 'Content-Type: application/x-www-form-urlencoded'],
        CURLOPT_USERAGENT => 'CrowdNote',
        CURLOPT_POSTFIELDS => http_build_query([
            'grant_type' => 'authorization_code',
            'code' => $code,
            'client_id' => $clientId,
            'client_secret' => $secret,
        ] + ($native ? [] : ['redirect_uri' => $saved['redirect']])),
    ]);
    $body = curl_exec($ch);
    $status = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
    curl_close($ch);
    $tokens = is_string($body) ? json_decode($body, true) : null;
    if ($status !== 200 || !is_string($tokens['id_token'] ?? null)) {
        return null;
    }

    $claims = jwt_claims($tokens['id_token']);
    $issuers = [oauth_setting($provider, 'issuer'), preg_replace('#^https://#', '', oauth_setting($provider, 'issuer'))];
    $audience = (array) ($claims['aud'] ?? []);
    if (!$claims
        || !in_array($claims['iss'] ?? '', $issuers, true)
        || !in_array($clientId, $audience, true)
        || (int) ($claims['exp'] ?? 0) < time() - 60
        || !hash_equals($saved['nonce'], (string) ($claims['nonce'] ?? ''))
        || empty($claims['sub'])) {
        return null;
    }
    $verified = $claims['email_verified'] ?? false;
    return [
        'sub' => mb_substr((string) $claims['sub'], 0, 255),
        'email' => mb_substr((string) ($claims['email'] ?? ''), 0, 100),
        'email_verified' => $verified === true || $verified === 'true',
        'fname' => (string) ($claims['given_name'] ?? ''),
        'lname' => (string) ($claims['family_name'] ?? ''),
    ];
}

/** The claims in a JWT's payload (not checking the signature: see the top of this file). */
function jwt_claims(string $jwt): ?array
{
    $parts = explode('.', $jwt);
    if (count($parts) !== 3) {
        return null;
    }
    $json = base64_decode(strtr($parts[1], '-_', '+/'), true);
    $claims = $json === false ? null : json_decode($json, true);
    return is_array($claims) ? $claims : null;
}

function base64url(string $bytes): string
{
    return rtrim(strtr(base64_encode($bytes), '+/', '-_'), '=');
}

/**
 * Apple's "client secret" is a short-lived JWT signed (ES256) with our private key,
 * for the Services ID (the website) or the bundle id (the iPhone app).
 * Returns null if the key can't be read.
 */
function apple_client_secret(string $clientId): ?string
{
    $key = openssl_pkey_get_private((string) @file_get_contents((string) config('crowdnote', 'apple_private_key_file')));
    if ($key === false) {
        error_log('[crowdnote api] apple_private_key_file is missing or not a private key');
        return null;
    }
    $header = base64url(json_encode(['alg' => 'ES256', 'kid' => config('crowdnote', 'apple_key_id')]));
    $payload = base64url(json_encode([
        'iss' => config('crowdnote', 'apple_team_id'),
        'iat' => time(),
        'exp' => time() + 300,
        'aud' => oauth_setting('apple', 'issuer'),
        'sub' => $clientId,
    ]));
    if (!openssl_sign("$header.$payload", $der, $key, OPENSSL_ALGO_SHA256)) {
        return null;
    }
    return "$header.$payload." . base64url(der_to_jose($der));
}

/** OpenSSL signs ECDSA as DER (SEQUENCE of two INTEGERs); a JWT wants the two 32-byte numbers joined. */
function der_to_jose(string $der): string
{
    $pos = 2 + (ord($der[1]) & 0x80 ? ord($der[1]) & 0x7f : 0); // past SEQUENCE and its length
    $out = '';
    for ($i = 0; $i < 2; $i++) {
        $len = ord($der[$pos + 1]);
        $int = ltrim(substr($der, $pos + 2, $len), "\0");
        $out .= str_pad($int, 32, "\0", STR_PAD_LEFT);
        $pos += 2 + $len;
    }
    return $out;
}

/** The account that has signed in with this identity before, or null. */
function identity_user(string $provider, string $sub): ?int
{
    $stmt = db()->prepare('SELECT user_id FROM user_identities WHERE provider = ? AND subject = ?');
    $stmt->execute([$provider, $sub]);
    $id = $stmt->fetchColumn();
    return $id === false ? null : (int) $id;
}

function add_identity(int $userId, string $provider, string $sub, string $email): void
{
    db()->prepare('INSERT IGNORE INTO user_identities (user_id, provider, subject, email) VALUES (?, ?, ?, ?)')
        ->execute([$userId, $provider, $sub, $email]);
}

/** A password account with this email (any case), or null. */
function user_with_email(string $email): ?int
{
    if ($email === '') {
        return null;
    }
    $stmt = db()->prepare('SELECT id FROM users WHERE LOWER(email) = LOWER(?) ORDER BY id LIMIT 1');
    $stmt->execute([$email]);
    $id = $stmt->fetchColumn();
    return $id === false ? null : (int) $id;
}

/**
 * After a password login: if this browser came from Google or Apple with the same email in the last
 * half hour, connect that sign-in to the account. Returns the provider connected, or null.
 */
function connect_pending_identity(int $userId): ?string
{
    start_session();
    $link = $_SESSION['oauth_link'] ?? null;
    unset($_SESSION['oauth_link']);
    session_write_close();
    if (!$link || $link['at'] < time() - OAUTH_PENDING_LIFETIME) {
        return null;
    }
    $stmt = db()->prepare('SELECT email FROM users WHERE id = ?');
    $stmt->execute([$userId]);
    if (strcasecmp((string) $stmt->fetchColumn(), $link['email']) !== 0) {
        return null; // logged in to a different account: leave it
    }
    add_identity($userId, $link['provider'], $link['sub'], $link['email']);
    return $link['provider'];
}

function provider_name(string $provider): string
{
    return $provider === 'apple' ? 'Apple' : 'Google';
}
