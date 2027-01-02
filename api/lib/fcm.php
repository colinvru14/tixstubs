<?php
/**
 * Carrying notifications to the Android app, through Google's push service (Firebase Cloud Messaging, its HTTP v1 API).
 * push.php decides what to send, and to whom.
 *
 * They're sent as data: the app puts the notification together itself, so it looks and opens the same as the ones it
 * makes on the phone (Push.kt in crowdnote-android).
 *
 * Config ([crowdnote] group):
 *   fcm_service_account_file     the JSON key of a service account that may send messages, from the Firebase console >
 *                                Project settings > Service accounts, outside the web root
 *   fcm_url, fcm_token_url       somewhere else than Google, only for tests
 */
require_once __DIR__ . '/jwt.php';

/** {project_id, client_email, private_key, ...}, or null if it isn't set up. */
function fcm_account(): ?array
{
    static $account = false;
    if ($account === false) {
        $file = (string) config('crowdnote', 'fcm_service_account_file');
        $read = $file !== '' && is_readable($file) ? json_decode((string) file_get_contents($file), true) : null;
        $account = is_array($read) && !empty($read['project_id']) && !empty($read['client_email']) && !empty($read['private_key']) ? $read : null;
    }
    return $account;
}

/** Whether the Android app can get them. Without it, the app asks for what's new itself now and then. */
function fcm_ready(): bool
{
    return config('crowdnote', 'push_dir') !== null || fcm_account() !== null;
}

/** Our pass for Google. It lasts an hour, so it's kept (outside the web root). */
function fcm_token(): ?string
{
    $account = fcm_account();
    if ($account === null) {
        return null;
    }
    $dir = config('crowdnote', 'session_dir');
    $file = $dir ? rtrim($dir, '/') . '/fcm-' . substr(hash('sha256', $account['client_email'] . $account['private_key']), 0, 16) . '.token' : null;
    if ($file && is_file($file) && time() - filemtime($file) < 50 * 60 && ($kept = (string) file_get_contents($file)) !== '') {
        return $kept;
    }
    $url = config('crowdnote', 'fcm_token_url', 'https://oauth2.googleapis.com/token');
    $now = time();
    $signed = base64url(json_encode(['alg' => 'RS256', 'typ' => 'JWT'])) . '.' . base64url(json_encode([
        'iss' => $account['client_email'], 'scope' => 'https://www.googleapis.com/auth/firebase.messaging', 'aud' => $url, 'iat' => $now, 'exp' => $now + 3600,
    ], JSON_UNESCAPED_SLASHES));
    $key = openssl_pkey_get_private($account['private_key']);
    if ($key === false || !openssl_sign($signed, $signature, $key, OPENSSL_ALGO_SHA256)) {
        error_log('[crowdnote api] the key in fcm_service_account_file is not a private key');
        return null;
    }
    $call = curl_init($url);
    curl_setopt_array($call, [
        CURLOPT_POSTFIELDS => http_build_query(['grant_type' => 'urn:ietf:params:oauth:grant-type:jwt-bearer', 'assertion' => "$signed." . base64url($signature)]),
        CURLOPT_RETURNTRANSFER => true, CURLOPT_CONNECTTIMEOUT => 5, CURLOPT_TIMEOUT => 10,
    ]);
    $answer = json_decode((string) curl_exec($call), true);
    $token = $answer['access_token'] ?? null;
    if (!is_string($token) || $token === '') {
        error_log('[crowdnote api] Google gave no pass for notifications: ' . curl_getinfo($call, CURLINFO_RESPONSE_CODE) . ' ' . ($answer['error'] ?? curl_error($call)));
        return null;
    }
    if ($file) {
        $new = "$file." . bin2hex(random_bytes(4)); // swapped in whole, in case someone's reading it
        $mask = umask(0077);
        if (@file_put_contents($new, $token) !== false) {
            rename($new, $file);
        }
        umask($mask);
    }
    return $token;
}

/** Hands these to Google, all at once. $sends: rows of push_devices, each with its "data". Phones that no longer have the app are forgotten. */
function fcm_deliver(array $sends, bool $quiet): void
{
    $token = $sends ? fcm_token() : null;
    if ($token === null) {
        return;
    }
    $url = config('crowdnote', 'fcm_url', 'https://fcm.googleapis.com') . '/v1/projects/' . rawurlencode(fcm_account()['project_id']) . '/messages:send';
    $calls = [];
    foreach ($sends as $i => $send) {
        $calls[$i] = curl_init($url);
        curl_setopt_array($calls[$i], [
            CURLOPT_POSTFIELDS => json_encode(['message' => [
                'token' => $send['token'],
                'data' => $send['data'],
                'android' => ['priority' => $quiet ? 'NORMAL' : 'HIGH', 'ttl' => 2 * 86400 . 's'],
            ]], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE),
            CURLOPT_RETURNTRANSFER => true, CURLOPT_CONNECTTIMEOUT => 5, CURLOPT_TIMEOUT => 10,
            CURLOPT_HTTPHEADER => ["Authorization: Bearer $token", 'Content-Type: application/json'],
        ]);
    }
    foreach (push_run($calls) as $i => [$code, $body, $error]) {
        if ($code === 200) {
            continue;
        }
        $said = json_decode($body, true)['error'] ?? [];
        $reason = array_values(array_filter(array_column($said['details'] ?? [], 'errorCode')))[0] ?? $said['status'] ?? $error;
        if (in_array($reason, ['UNREGISTERED', 'SENDER_ID_MISMATCH'], true)) {
            // by who has it too: it may have been given to someone else in the meantime
            db()->prepare('DELETE FROM push_devices WHERE id = ? AND user_id = ?')->execute([$sends[$i]['id'], $sends[$i]['user_id']]);
        } else {
            error_log("[crowdnote api] Google didn't take a notification: $code $reason");
        }
    }
}
