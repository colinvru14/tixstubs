<?php
/**
 * Where the user goes to shows, for Discover.
 *   GET    → {area: {label, lat, lng, radius_km} or null, suggestions: [cities from their own shows], radii}
 *   POST   {city} | {lat, lng} [, radius_km] → sets it (a city is found through Ticketmaster); 422 if it can't be found
 *   POST   {radius_km} alone → changes how far they'll go
 *   DELETE → forgets it
 * A spot from the browser is kept rounded to about a kilometre.
 */
require __DIR__ . '/../../lib/bootstrap.php';
require __DIR__ . '/../../lib/discover.php';

$method = method('GET', 'POST', 'DELETE');
$userId = require_user();

if ($method === 'DELETE') {
    db()->prepare('DELETE FROM user_areas WHERE user_id = ?')->execute([$userId]);
    db()->prepare('DELETE FROM discover_cache WHERE user_id = ?')->execute([$userId]);
    respond(['status' => 1, 'area' => null]);
}

if ($method === 'POST') {
    $body = json_body();
    $current = user_area($userId);
    $radius = isset($body['radius_km']) ? (int) $body['radius_km'] : ($current['radius_km'] ?? 50);
    if (!in_array($radius, DISCOVER_RADII, true)) {
        respond(['status' => -1, 'message' => 'Pick one of ' . implode(', ', DISCOVER_RADII) . ' km.'], 422);
    }
    if (!config('crowdnote', 'ticketmaster_key') && (isset($body['city']) || isset($body['lat']))) {
        respond(['status' => -1, 'message' => "Finding shows isn't set up on this server yet."], 503);
    }

    if (isset($body['city'])) {
        $city = $body['city'];
        if ($city === '' || mb_strlen($city) > 80) {
            respond(['status' => -1, 'message' => 'Type the city you go to shows in.'], 422);
        }
        $place = area_from_city($city);
        if (!$place) {
            respond(['status' => -1, 'message' => "We couldn't find $city. Check the spelling, or try the nearest big city."], 422);
        }
        save_area($userId, $place['label'], $place['lat'], $place['lng'], $radius);
    } elseif (isset($body['lat'], $body['lng'])) {
        $lat = filter_var($body['lat'], FILTER_VALIDATE_FLOAT);
        $lng = filter_var($body['lng'], FILTER_VALIDATE_FLOAT);
        if ($lat === false || $lng === false || abs($lat) > 90 || abs($lng) > 180) {
            respond(['status' => -1, 'message' => "That location doesn't look right."], 422);
        }
        save_area($userId, area_label_near($lat, $lng), $lat, $lng, $radius);
    } elseif ($current) {
        save_area($userId, $current['label'], $current['lat'], $current['lng'], $radius);
    } else {
        respond(['status' => -1, 'message' => 'Tell us a city, or use your location.'], 422);
    }
}

respond(['status' => 1, 'area' => user_area($userId), 'suggestions' => area_suggestions($userId), 'radii' => DISCOVER_RADII]);
