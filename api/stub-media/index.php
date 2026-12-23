<?php
/**
 * The photos and videos on a concert's stub (see lib/media.php). ?id= is your concert's id (or ?festival= your festival's).
 *   GET    → {items: [...], limits: {...}, available}: everything that's ready or being made
 *          smaller (status processing, with progress 0 to 1), and your own uploads on their way
 *   POST   {kind: "photo" | "video", size: bytes} → {id, chunk}: starts an upload (sharing the concert's
 *          stub if it wasn't shared yet, so friends you add later see it too)
 *   DELETE ?media=<id> → takes away one of your own
 */
require __DIR__ . '/../lib/bootstrap.php';
require __DIR__ . '/../lib/stubs.php';
require __DIR__ . '/../lib/media.php';

$method = method('GET', 'POST', 'DELETE');
$userId = require_user();

if ($method === 'DELETE') {
    $row = media_row(query_int('media'));
    if ((int) $row['user_id'] !== $userId) {
        respond(['status' => 0, 'message' => 'You can only remove photos and videos you added.'], 403);
    }
    media_delete_where('id = ?', [(int) $row['id']]);
    respond(['status' => 1, 'message' => 'Removed']);
}

$concert = my_event($userId);
if ($method === 'GET') {
    $stubId = $concert['stub_id'] === null ? null : (int) $concert['stub_id'];
    media_wake(); // carries on with waiting videos if their worker was stopped
    respond([
        'items' => $stubId ? stub_media_list($stubId, $userId) : [],
        'limits' => media_limits(),
        'available' => media_available(),
    ]);
}

if (!media_available()) {
    respond(['status' => -1, 'message' => 'Photos and videos aren’t set up here yet.'], 503);
}
$in = json_body_raw();
$size = is_int($in['size'] ?? null) ? $in['size'] : 0;
$kind = is_string($in['kind'] ?? null) ? $in['kind'] : '';
$stubId = ensure_stub($concert, $userId);
$id = media_start($stubId, $userId, $kind, $size);
respond(['status' => 1, 'id' => $id, 'chunk' => MEDIA_CHUNK], 201);
