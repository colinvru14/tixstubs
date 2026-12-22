<?php
/**
 * Profile photos. The app crops the picture to a square in the browser and uploads it; here it's
 * checked, scaled to AVATAR_SIZE and saved again as WebP, which also drops everything else the file
 * carried (EXIF data such as where the photo was taken). users.photo holds the file's name.
 *
 * Config ([crowdnote] group): upload_dir, a folder OUTSIDE the website folder, since every deploy
 * replaces the website folder (rsync --delete). Without it, photos are off and the app says so.
 * Photos are served by api/avatar/, to people who are logged in.
 */

const AVATAR_SIZE = 400;
const AVATAR_MAX_BYTES = 8 * 1024 * 1024;
const AVATAR_NAME = '/^[0-9a-f]{32}\.webp$/';

/** The folder photos are kept in, made if needed, or null if photos aren't set up here. */
function avatar_dir(): ?string
{
    $base = config('crowdnote', 'upload_dir');
    if (!$base) {
        return null;
    }
    $dir = rtrim($base, '/') . '/avatars';
    if (!is_dir($dir) && !@mkdir($dir, 0700, true)) {
        error_log("[crowdnote api] can't make the photo folder $dir");
        return null;
    }
    return $dir;
}

/** Can GD read and write what we need? (It can on SiteGround and MAMP.) */
function photos_available(): bool
{
    return avatar_dir() !== null && function_exists('imagewebp') && function_exists('imagecreatefromstring');
}

/**
 * Saves an uploaded picture as the user's photo, replacing any old one.
 * Returns the new file name, or answers 400/413/422 with what's wrong.
 */
function save_avatar(int $userId, array $upload): string
{
    if (($upload['error'] ?? UPLOAD_ERR_NO_FILE) === UPLOAD_ERR_INI_SIZE || ($upload['size'] ?? 0) > AVATAR_MAX_BYTES) {
        respond(['status' => 0, 'message' => 'That picture is too big. Pick one under 8 MB.'], 413);
    }
    if (($upload['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK || !is_uploaded_file($upload['tmp_name'] ?? '')) {
        respond(['status' => 0, 'message' => 'No picture came through. Please try again.'], 400);
    }
    $info = @getimagesize($upload['tmp_name']);
    if (!$info || !in_array($info[2], [IMAGETYPE_JPEG, IMAGETYPE_PNG, IMAGETYPE_WEBP], true)) {
        respond(['status' => 0, 'message' => 'That file isn’t a JPEG, PNG or WebP picture.'], 422);
    }
    [$w, $h] = $info;
    if ($w < 32 || $h < 32 || $w * $h > 40_000_000) {
        respond(['status' => 0, 'message' => 'That picture is too small or too large to use.'], 422);
    }
    $src = @imagecreatefromstring((string) file_get_contents($upload['tmp_name']));
    if (!$src) {
        respond(['status' => 0, 'message' => 'That picture couldn’t be read. Try another one.'], 422);
    }

    // the middle square, in case what arrived isn't square, scaled to AVATAR_SIZE
    $side = min($w, $h);
    $out = imagecreatetruecolor(AVATAR_SIZE, AVATAR_SIZE);
    imagefill($out, 0, 0, imagecolorallocate($out, 255, 255, 255)); // transparent PNGs go on white
    imagecopyresampled($out, $src, 0, 0, intdiv($w - $side, 2), intdiv($h - $side, 2), AVATAR_SIZE, AVATAR_SIZE, $side, $side);
    imagedestroy($src);

    $dir = avatar_dir();
    $name = bin2hex(random_bytes(16)) . '.webp';
    $tmp = "$dir/.$name.tmp";
    $ok = imagewebp($out, $tmp, 85);
    imagedestroy($out);
    if (!$ok || !rename($tmp, "$dir/$name")) {
        @unlink($tmp);
        respond(['status' => -1, 'message' => 'The picture couldn’t be saved. Please try again.'], 500);
    }
    chmod("$dir/$name", 0600);

    $old = current_photo($userId);
    db()->prepare('UPDATE users SET photo = ? WHERE id = ?')->execute([$name, $userId]);
    remove_photo_file($old);
    return $name;
}

/** Takes the user's photo away (back to initials). */
function delete_avatar(int $userId): void
{
    $old = current_photo($userId);
    db()->prepare("UPDATE users SET photo = '' WHERE id = ?")->execute([$userId]);
    remove_photo_file($old);
}

function current_photo(int $userId): string
{
    $stmt = db()->prepare('SELECT photo FROM users WHERE id = ?');
    $stmt->execute([$userId]);
    return (string) $stmt->fetchColumn();
}

function remove_photo_file(string $name): void
{
    $dir = avatar_dir();
    if ($dir && preg_match(AVATAR_NAME, $name)) {
        @unlink("$dir/$name");
    }
}
