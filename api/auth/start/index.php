<?php
/**
 * POST {provider: "google" | "apple"} → {url}: the provider's sign-in page to send the browser to.
 * With {client: "ios"}, from the iPhone app, also {state, nonce} for Apple's own sheet (see lib/oauth.php).
 */
require __DIR__ . '/../../lib/bootstrap.php';
require __DIR__ . '/../../lib/oauth.php';

method('POST');
$in = json_body();
$provider = $in['provider'] ?? '';
if (!in_array($provider, OAUTH_PROVIDERS, true)) {
    respond(['status' => -1, 'message' => 'Unknown sign-in provider.'], 400);
}
if (!oauth_ready($provider)) {
    respond(['status' => -1, 'message' => 'Signing in with ' . provider_name($provider) . " isn't set up yet."], 503);
}
$ios = ($in['client'] ?? '') === 'ios';
$start = oauth_start($provider, $ios);
respond(['status' => 1] + ($ios ? $start : ['url' => $start['url']]));
