<?php
/**
 * GET ?f=<file name> → a profile photo (image/webp), to anyone logged in. Names are random and change
 * with every new photo, so the browser may keep one for good; a removed photo is gone from here.
 */
require __DIR__ . '/../lib/bootstrap.php';
require __DIR__ . '/../lib/photos.php';

method('GET');
require_user();
$name = (string) ($_GET['f'] ?? '');
$dir = avatar_dir();
if (!$dir || !preg_match(AVATAR_NAME, $name) || !is_file("$dir/$name")) {
    respond(['status' => 0, 'message' => 'No such photo'], 404);
}
header('Content-Type: image/webp');
header('Cache-Control: private, max-age=31536000, immutable');
header('Content-Length: ' . filesize("$dir/$name"));
readfile("$dir/$name");
exit;
