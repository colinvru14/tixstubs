<?php
/** POST {provider: "google" | "apple"} → {url}: the provider's sign-in page to send the browser to. */
require __DIR__ . '/../../lib/bootstrap.php';
require __DIR__ . '/../../lib/oauth.php';

method('POST');
$provider = json_body()['provider'] ?? '';
if (!in_array($provider, OAUTH_PROVIDERS, true)) {
    respond(['status' => -1, 'message' => 'Unknown sign-in provider.'], 400);
}
if (!oauth_ready($provider)) {
    respond(['status' => -1, 'message' => 'Signing in with ' . provider_name($provider) . " isn't set up yet."], 503);
}
respond(['status' => 1, 'url' => oauth_start($provider)]);
