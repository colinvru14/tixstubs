<?php
/**
 * POST {provider: "google" | "apple"} → {url}: the provider's sign-in page to send the browser to.
 * With {client: "ios"} or "android", from the apps, also {state, nonce} (see lib/oauth.php).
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
$app = in_array($in['client'] ?? '', ['ios', 'android'], true) ? $in['client'] : '';
$start = oauth_start($provider, $app);
respond(['status' => 1] + ($app !== '' ? $start : ['url' => $start['url']]));
