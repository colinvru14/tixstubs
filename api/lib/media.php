<?php
/**
 * Photos and videos on a stub: everyone on it sees everyone's, and adds their own.
 *
 * Uploading goes in pieces (big phone videos, flaky connections): start one (stub-media/ POST),
 * send the file in MEDIA_CHUNK pieces (stub-media/chunk/ PUT), then finish (stub-media/finish/),
 * which checks the file and makes what's served:
 *   - photos are read with GD, turned upright (EXIF orientation), scaled to MEDIA_PHOTO_SIDE and saved
 *     again as WebP, with a smaller thumbnail. Saving again drops EXIF data such as the location.
 *   - videos are checked with ffprobe (a real video, at most MEDIA_VIDEO_SECONDS long). Ones that are
 *     already small are copied into a fresh MP4 without re-encoding; the rest are made smaller in the
 *     background (media-queue.php), with status 'processing' until then. Either way the metadata
 *     (location, device) is dropped and the index is at the front, so playback starts straight away.
 *     ffmpeg also takes a frame for the thumbnail. Without ffmpeg (a dev machine), an MP4/MOV/WebM is
 *     kept as it came, without a thumbnail.
 * Files live in upload_dir/media (outside the website folder) and are served by api/media/ to the
 * people on the stub, with Range support so videos can seek.
 *
 * Config ([crowdnote] group): upload_dir (required), ffmpeg_path and ffprobe_path (optional; looked
 * for in the usual folders otherwise),
 * php_path (optional: the command-line PHP). ffmpeg runs with one thread: on SiteGround's shared servers
 * it can't start its worker threads, and the JPEG encoder then fails to open.
 */
require_once __DIR__ . '/media-queue.php';
require_once __DIR__ . '/push.php';
// uses person(), utc_iso() and utc_now() from stubs.php, which every media endpoint loads

const MEDIA_CHUNK = 4 * 1024 * 1024;
const MEDIA_PHOTO_MAX = 30 * 1024 * 1024;
const MEDIA_VIDEO_MAX = 500 * 1024 * 1024;
const MEDIA_VIDEO_SECONDS = 120;
const MEDIA_PHOTO_SIDE = 2560;
const MEDIA_THUMB_SIDE = 640;
const MEDIA_PER_STUB = 500;
const MEDIA_FILE = '/^[0-9a-f]{32}\.(webp|mp4|webm)$/';

function media_dir(): ?string
{
    $base = config('crowdnote', 'upload_dir');
    if (!$base) {
        return null;
    }
    $dir = rtrim($base, '/') . '/media';
    if (!is_dir("$dir/tmp") && !@mkdir("$dir/tmp", 0700, true)) {
        error_log("[crowdnote api] can't make the media folder $dir");
        return null;
    }
    return $dir;
}

function media_available(): bool
{
    return media_dir() !== null && function_exists('imagewebp');
}

/** The limits the app checks before uploading (the server checks them again). */
function media_limits(): array
{
    return [
        'chunk' => MEDIA_CHUNK,
        'photo_bytes' => MEDIA_PHOTO_MAX,
        'video_bytes' => MEDIA_VIDEO_MAX,
        'video_seconds' => MEDIA_VIDEO_SECONDS,
    ];
}

function media_tool(string $name): ?string
{
    $configured = config('crowdnote', "{$name}_path");
    if ($configured) {
        return is_executable($configured) ? $configured : null;
    }
    if (!function_exists('exec')) {
        return null;
    }
    foreach (['/usr/local/bin', '/usr/bin', '/opt/homebrew/bin'] as $dir) {
        if (is_executable("$dir/$name")) {
            return "$dir/$name";
        }
    }
    return null;
}

/** A media row, or a 404. */
function media_row(int $mediaId): array
{
    $stmt = db()->prepare('SELECT * FROM stub_media WHERE id = ?');
    $stmt->execute([$mediaId]);
    $row = $stmt->fetch();
    if (!$row) {
        respond(['status' => 0, 'message' => 'That photo or video isn’t here any more.'], 404);
    }
    return $row;
}

/** One item for the app. */
function media_item(array $row, int $userId): array
{
    return [
        'id' => (int) $row['id'],
        'kind' => $row['kind'],
        'status' => $row['status'],
        'file' => $row['file'],
        'thumb' => $row['thumb'],
        'width' => (int) $row['width'],
        'height' => (int) $row['height'],
        'duration' => $row['duration'] === null ? null : (float) $row['duration'],
        'progress' => $row['status'] === 'processing' ? media_progress((int) $row['id']) : null,
        'created_at' => utc_iso($row['created_at']),
        'mine' => (int) $row['user_id'] === $userId,
        'by' => person($row),
    ];
}

/** What's on a stub: everything that's ready or being made smaller, plus your own uploads still on their way (or failed). */
function stub_media_list(int $stubId, int $userId): array
{
    $stmt = db()->prepare(
        "SELECT m.*, u.username, u.fname, u.lname, u.photo
           FROM stub_media m JOIN users u ON u.id = m.user_id
          WHERE m.stub_id = ? AND (m.user_id = ? OR (m.status IN ('ready', 'processing') AND m.held = 0 AND m.user_id NOT IN (" . blocked_sql($userId) . ')))
          ORDER BY m.created_at, m.id'
    );
    $stmt->execute([$stubId, $userId]);
    return array_map(fn ($r) => media_item($r, $userId), $stmt->fetchAll());
}

/** Starts an upload. Returns the new row's id, or answers 4xx with what's wrong. */
function media_start(int $stubId, int $userId, string $kind, int $size): int
{
    if (!in_array($kind, ['photo', 'video'], true)) {
        respond(['status' => 0, 'message' => 'Only photos and videos can be added.'], 422);
    }
    $max = $kind === 'photo' ? MEDIA_PHOTO_MAX : MEDIA_VIDEO_MAX;
    if ($size <= 0 || $size > $max) {
        respond(['status' => 0, 'message' => $kind === 'photo' ? 'Photos can be up to 30 MB.' : 'Videos can be up to 500 MB.'], 413);
    }
    media_tidy();
    $stmt = db()->prepare("SELECT COUNT(*) FROM stub_media WHERE stub_id = ? AND status <> 'failed'");
    $stmt->execute([$stubId]);
    if ((int) $stmt->fetchColumn() >= MEDIA_PER_STUB) {
        respond(['status' => 0, 'message' => 'This show has as many photos and videos as it can hold.'], 422);
    }
    $stmt = db()->prepare("SELECT COUNT(*) FROM stub_media WHERE user_id = ? AND status = 'uploading'");
    $stmt->execute([$userId]);
    if ((int) $stmt->fetchColumn() >= 20) {
        respond(['status' => 0, 'message' => 'Let your other uploads finish first.'], 429);
    }
    $dir = media_dir();
    $free = @disk_free_space($dir);
    if ($free !== false && $free < $size * 2 + 1024 ** 3) {
        respond(['status' => -1, 'message' => 'There’s no room for that right now. Please try again later.'], 507);
    }
    db()->prepare("INSERT INTO stub_media (stub_id, user_id, kind, size, created_at) VALUES (?, ?, ?, ?, ?)")
        ->execute([$stubId, $userId, $kind, $size, utc_now()]);
    return (int) db()->lastInsertId();
}

function media_part(int $mediaId): string
{
    return media_dir() . "/tmp/$mediaId.part";
}

/** Adds a piece of an upload at $offset (which must be where the last one ended). Returns the bytes so far. */
function media_append(array $row, int $offset): int
{
    $part = media_part((int) $row['id']);
    $have = is_file($part) ? filesize($part) : 0;
    if ($offset !== $have) {
        respond(['status' => 0, 'message' => 'Out of step', 'received' => $have], 409);
    }
    $in = fopen('php://input', 'rb');
    $out = fopen($part, 'ab');
    if (!$in || !$out) {
        respond(['status' => -1, 'message' => 'The upload couldn’t be saved. Please try again.'], 500);
    }
    $limit = min(MEDIA_CHUNK, (int) $row['size'] - $have);
    $copied = stream_copy_to_stream($in, $out, $limit + 1);
    fclose($in);
    fclose($out);
    clearstatcache(true, $part);
    $now = filesize($part);
    if ($copied === false || $copied > $limit || $now > (int) $row['size']) {
        // more than was promised: start over
        @unlink($part);
        db()->prepare("UPDATE stub_media SET status = 'failed' WHERE id = ?")->execute([$row['id']]);
        respond(['status' => 0, 'message' => 'That file is bigger than it said it would be.'], 413);
    }
    db()->prepare('UPDATE stub_media SET received = ? WHERE id = ?')->execute([$now, $row['id']]);
    return $now;
}

/** Turns a complete upload into what's served, or queues it to be made smaller. Returns the updated row; on a bad file, marks it failed and answers 422. */
function media_finish(array $row): array
{
    $id = (int) $row['id'];
    $part = media_part($id);
    if (!is_file($part) || filesize($part) !== (int) $row['size']) {
        respond(['status' => 0, 'message' => 'The upload isn’t complete yet.', 'received' => is_file($part) ? filesize($part) : 0], 409);
    }
    @set_time_limit(300);
    try {
        $done = $row['kind'] === 'photo' ? media_make_photo($part) : media_make_video($part);
        $later = is_array($done) && !empty($done['later']);
        if ($later && !rename($part, media_src($id))) {
            @unlink(media_dir() . '/' . $done['thumb']);
            $done = 'That video couldn’t be saved. Please try again.';
        }
    } finally {
        @unlink($part);
    }
    if (is_string($done)) {
        db()->prepare("UPDATE stub_media SET status = 'failed' WHERE id = ?")->execute([$id]);
        respond(['status' => 0, 'message' => $done], 422);
    }
    $status = $later ? 'processing' : 'ready';
    db()->prepare(
        "UPDATE stub_media SET status = ?, file = ?, thumb = ?, width = ?, height = ?, duration = ?, size = ?, ready_at = ? WHERE id = ?"
    )->execute([$status, $done['file'], $done['thumb'], $done['width'], $done['height'], $done['duration'], $done['bytes'], $later ? null : utc_now(), $id]);
    if ($later) {
        media_wake();
    } else {
        push_media((int) $row['stub_id'], (int) $row['user_id']);
    }
    return array_merge($row, $done, ['status' => $status]);
}

function media_name(string $ext): string
{
    return bin2hex(random_bytes(16)) . ".$ext";
}

/** A photo, upright and scaled, as WebP plus a thumbnail. Returns the file facts or an error message. */
function media_make_photo(string $path): array|string
{
    $info = @getimagesize($path);
    if (!$info || !in_array($info[2], [IMAGETYPE_JPEG, IMAGETYPE_PNG, IMAGETYPE_WEBP, IMAGETYPE_GIF], true)) {
        return 'That file isn’t a photo we can read (JPEG, PNG, WebP or GIF).';
    }
    if ($info[0] * $info[1] > 60_000_000) {
        return 'That photo is too large to use.';
    }
    $img = @imagecreatefromstring((string) file_get_contents($path));
    if (!$img) {
        return 'That photo couldn’t be read. Try another one.';
    }
    if ($info[2] === IMAGETYPE_JPEG && function_exists('exif_read_data')) {
        $exif = @exif_read_data($path);
        $img = media_upright($img, (int) ($exif['Orientation'] ?? 1));
    }
    $dir = media_dir();
    $file = media_name('webp');
    $thumb = media_name('webp');
    [$w, $h] = media_save_scaled($img, MEDIA_PHOTO_SIDE, "$dir/$file", 82);
    media_save_scaled($img, MEDIA_THUMB_SIDE, "$dir/$thumb", 76);
    imagedestroy($img);
    if (!is_file("$dir/$file") || !is_file("$dir/$thumb")) {
        @unlink("$dir/$file");
        @unlink("$dir/$thumb");
        return 'That photo couldn’t be saved. Please try again.';
    }
    return ['file' => $file, 'thumb' => $thumb, 'width' => $w, 'height' => $h, 'duration' => null, 'bytes' => filesize("$dir/$file")];
}

/**
 * Turns a GD image upright as its EXIF orientation says. (imagerotate turns anticlockwise.)
 *   2 mirrored, 3 upside down, 4 mirrored upside down, 5 mirrored and turned left,
 *   6 turned left (needs a turn right), 7 mirrored and turned right, 8 turned right (needs a turn left)
 */
function media_upright(GdImage $img, int $orientation): GdImage
{
    if (in_array($orientation, [2, 5, 7], true)) {
        imageflip($img, IMG_FLIP_HORIZONTAL);
    } elseif ($orientation === 4) {
        imageflip($img, IMG_FLIP_VERTICAL);
    }
    $angle = [3 => 180, 5 => 90, 6 => 270, 7 => 270, 8 => 90][$orientation] ?? 0;
    if ($angle && ($turned = imagerotate($img, $angle, 0))) {
        imagedestroy($img);
        return $turned;
    }
    return $img;
}

/** Saves $img with its long side at most $side as WebP. Returns the saved width and height. */
function media_save_scaled(GdImage $img, int $side, string $to, int $quality): array
{
    $w = imagesx($img);
    $h = imagesy($img);
    $k = min(1, $side / max($w, $h));
    $nw = max(1, (int) round($w * $k));
    $nh = max(1, (int) round($h * $k));
    $out = imagecreatetruecolor($nw, $nh);
    imagefill($out, 0, 0, imagecolorallocate($out, 255, 255, 255));
    imagecopyresampled($out, $img, 0, 0, 0, 0, $nw, $nh, $w, $h);
    imagewebp($out, $to, $quality);
    imagedestroy($out);
    @chmod($to, 0600);
    return [$nw, $nh];
}

/** What kind of video file this is, from its first bytes: 'mp4' (MP4/MOV), 'webm', or null. */
function media_sniff_video(string $path): ?string
{
    $head = (string) file_get_contents($path, false, null, 0, 16);
    if (strlen($head) >= 12 && substr($head, 4, 4) === 'ftyp') {
        return 'mp4';
    }
    if (str_starts_with($head, "\x1A\x45\xDF\xA3")) {
        return 'webm';
    }
    return null;
}

/** A video, checked and copied into a clean MP4, with a thumbnail. Returns the file facts or an error message. */
function media_make_video(string $path): array|string
{
    $kind = media_sniff_video($path);
    if ($kind === null) {
        return 'That file isn’t a video we can use (MP4, MOV or WebM).';
    }
    $dir = media_dir();
    $ffprobe = media_tool('ffprobe');
    $ffmpeg = media_tool('ffmpeg');

    if (!$ffprobe || !$ffmpeg) {
        // a dev machine without ffmpeg: keep it as it came
        $file = media_name($kind === 'webm' ? 'webm' : 'mp4');
        copy($path, "$dir/$file");
        @chmod("$dir/$file", 0600);
        return ['file' => $file, 'thumb' => '', 'width' => 0, 'height' => 0, 'duration' => null, 'bytes' => filesize("$dir/$file")];
    }

    $probe = media_probe($path);
    if (!$probe) {
        return 'That file isn’t a video we can use.';
    }
    $video = $probe['video'];
    $duration = (float) ($probe['format']['duration'] ?? $video['duration'] ?? 0);
    if ($duration <= 0) {
        return 'That video couldn’t be read.';
    }
    if ($duration > MEDIA_VIDEO_SECONDS + 2) {
        return 'Videos can be up to 2 minutes long. Trim it and try again.';
    }
    [$width, $height] = media_shown_size($video);
    $facts = ['width' => $width, 'height' => $height, 'duration' => round($duration, 2)];

    if (!media_small_enough($probe, $duration, filesize($path)) && media_can_encode()) {
        $thumb = media_make_thumb($path, $duration);
        if ($thumb === '') {
            return 'That video couldn’t be read. Try exporting it as H.264 MP4.'; // not even one frame
        }
        return $facts + ['file' => '', 'thumb' => $thumb, 'bytes' => filesize($path), 'later' => true];
    }

    $codec = (string) ($video['codec_name'] ?? '');
    if (!in_array($codec, ['h264', 'hevc', 'vp8', 'vp9', 'av1'], true)) {
        return 'That video’s format won’t play in browsers. Try exporting it as H.264 MP4.';
    }

    // copy the streams into a clean MP4 (or WebM for VP8 in WebM, which MP4 can't hold)
    $ext = $codec === 'vp8' ? 'webm' : 'mp4';
    $file = media_name($ext);
    $args = [
        $ffmpeg, '-nostdin', '-v', 'error', '-threads', '1', '-y', '-i', $path,
        '-map', '0:v:0', '-map', '0:a:0?', '-c', 'copy', '-map_metadata', '-1', '-map_chapters', '-1',
    ];
    if ($ext === 'mp4') {
        array_push($args, '-movflags', '+faststart');
        if ($codec === 'hevc') {
            array_push($args, '-tag:v', 'hvc1'); // Safari plays HEVC only with this tag
        }
    }
    array_push($args, '-f', $ext, "$dir/$file");
    exec(implode(' ', array_map('escapeshellarg', $args)) . ' 2>&1', $out, $code);
    if ($code !== 0 || !is_file("$dir/$file") || filesize("$dir/$file") === 0) {
        error_log('[crowdnote api] ffmpeg copy failed: ' . implode(' | ', array_slice($out, -3)));
        @unlink("$dir/$file");
        return 'That video couldn’t be processed. Try exporting it as H.264 MP4.';
    }
    @chmod("$dir/$file", 0600);

    return $facts + ['file' => $file, 'thumb' => media_make_thumb("$dir/$file", $duration), 'bytes' => filesize("$dir/$file")];
}

/** A video's thumbnail: a frame a little way in, scaled, saved as WebP. Returns its name, or '' if there isn't one. */
function media_make_thumb(string $path, float $duration): string
{
    $dir = media_dir();
    $thumb = '';
    $jpg = "$dir/tmp/" . bin2hex(random_bytes(8)) . '.jpg';
    $at = sprintf('%.2f', min(1.0, $duration / 2));
    $scale = "scale='if(gt(iw,ih),min(" . MEDIA_THUMB_SIDE . ",iw),-2)':'if(gt(iw,ih),-2,min(" . MEDIA_THUMB_SIDE . ",ih))'";
    exec(implode(' ', array_map('escapeshellarg', [media_tool('ffmpeg'), '-nostdin', '-v', 'error', '-threads', '1', '-y', '-ss', $at, '-i', $path, '-frames:v', '1', '-threads', '1', '-vf', $scale, '-q:v', '3', $jpg])) . ' 2>&1', $out, $code);
    if ($code === 0 && is_file($jpg) && ($img = @imagecreatefromjpeg($jpg))) {
        $thumb = media_name('webp');
        media_save_scaled($img, MEDIA_THUMB_SIDE, "$dir/$thumb", 76);
        imagedestroy($img);
    }
    @unlink($jpg);
    return $thumb;
}

/** Deletes media rows and their files. */
function media_delete_where(string $where, array $args): void
{
    $stmt = db()->prepare("SELECT id, file, thumb FROM stub_media WHERE $where");
    $stmt->execute($args);
    $rows = $stmt->fetchAll();
    if (!$rows) {
        return;
    }
    $dir = media_dir();
    foreach ($rows as $r) {
        foreach ([$r['file'], $r['thumb']] as $f) {
            if ($dir && preg_match(MEDIA_FILE, (string) $f)) {
                @unlink("$dir/$f");
            }
        }
        if ($dir) {
            @unlink("$dir/tmp/{$r['id']}.part");
            media_clear_work((int) $r['id']);
        }
    }
    $ids = array_map(fn ($r) => (int) $r['id'], $rows);
    db()->prepare('DELETE FROM stub_media WHERE id IN (' . implode(',', $ids) . ')')->execute();
}

/** Uploads abandoned for a day, and failed ones after a week, are cleared away. */
function media_tidy(): void
{
    $day = gmdate('Y-m-d H:i:s', time() - 86400);
    $week = gmdate('Y-m-d H:i:s', time() - 7 * 86400);
    media_delete_where("(status = 'uploading' AND created_at < ?) OR (status = 'failed' AND created_at < ?)", [$day, $week]);
    // waiting to be made smaller, but the original has gone (so no worker will ever take it)
    $stmt = db()->prepare("SELECT id FROM stub_media WHERE status = 'processing' AND created_at < ?");
    $stmt->execute([$day]);
    foreach ($stmt->fetchAll(PDO::FETCH_COLUMN) as $id) {
        if (!is_file(media_src((int) $id))) {
            db()->prepare("UPDATE stub_media SET status = 'failed' WHERE id = ?")->execute([$id]);
        }
    }
}

/** Sends a file, with Range support (video seeking needs it). */
function media_send(string $path, string $type): never
{
    $size = filesize($path);
    $start = 0;
    $end = $size - 1;
    if (preg_match('/^bytes=(\d*)-(\d*)$/', $_SERVER['HTTP_RANGE'] ?? '', $m) && ($m[1] !== '' || $m[2] !== '')) {
        if ($m[1] === '') { // the last N bytes
            $start = max(0, $size - (int) $m[2]);
        } else {
            $start = (int) $m[1];
            $end = $m[2] === '' ? $end : min($end, (int) $m[2]);
        }
        if ($start > $end || $start >= $size) {
            header("Content-Range: bytes */$size");
            http_response_code(416);
            exit;
        }
        http_response_code(206);
        header("Content-Range: bytes $start-$end/$size");
    }
    header("Content-Type: $type");
    header('Accept-Ranges: bytes');
    header('Cache-Control: private, max-age=31536000, immutable');
    header('Content-Length: ' . ($end - $start + 1));
    @set_time_limit(0);
    $fh = fopen($path, 'rb');
    fseek($fh, $start);
    $left = $end - $start + 1;
    while ($left > 0 && !feof($fh) && !connection_aborted()) {
        $piece = fread($fh, (int) min(1024 * 1024, $left));
        if ($piece === false || $piece === '') {
            break;
        }
        echo $piece;
        flush();
        $left -= strlen($piece);
    }
    fclose($fh);
    exit;
}
