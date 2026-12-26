<?php
/**
 * Making videos smaller, in the background. An uploaded video that needs it is put aside as
 * media/tmp/<id>.src with status 'processing' (media_queue_video), and a worker (media-worker.php, one
 * at a time, low priority) turns it into H.264 at most 1080p, 30 frames a second and about 6 Mbit/s, then
 * deletes the original.
 *
 * It takes minutes, and a shared server may stop a long job, so it's done in MEDIA_PIECE_SECONDS
 * pieces kept in media/tmp/<id>.pieces/: a new worker carries on with the first missing piece. Opening
 * any show's photos and videos starts a worker again if there's work and none is running.
 *
 * Needs an ffmpeg with libx264 (SiteGround's own has no H.264 encoder: set ffmpeg_path to one that has).
 * Without it, videos are kept in the size they came (see media_make_video).
 */

const MEDIA_LONG_SIDE = 1920;
const MEDIA_SHORT_SIDE = 1080;
const MEDIA_FPS = 30;
const MEDIA_PIECE_SECONDS = 10;
/** Below this many bits a second, an H.264 video that's already small enough is left as it is. */
const MEDIA_SMALL_ENOUGH = 8_500_000;
/** How often a piece may fail, or its worker be stopped, before the video is given up on. */
const MEDIA_TRIES = 5;

function media_can_encode(): bool
{
    $ffmpeg = media_tool('ffmpeg');
    if (!$ffmpeg || !media_tool('ffprobe')) {
        return false;
    }
    exec(escapeshellarg($ffmpeg) . ' -hide_banner -encoders 2>/dev/null', $lines);
    return (bool) preg_grep('/\blibx264\b/', $lines);
}

function media_src(int $id): string
{
    return media_dir() . "/tmp/$id.src";
}

function media_pieces(int $id): string
{
    return media_dir() . "/tmp/$id.pieces";
}

/** What ffprobe says about a file: ['format' => ..., 'video' => its first real video stream, 'audio' => ...], or null. */
function media_probe(string $path): ?array
{
    exec(escapeshellarg((string) media_tool('ffprobe')) . ' -v error -print_format json -show_format -show_streams ' . escapeshellarg($path) . ' 2>/dev/null', $lines, $code);
    $probe = $code === 0 ? json_decode(implode("\n", $lines), true) : null;
    $found = ['format' => $probe['format'] ?? [], 'video' => null, 'audio' => null];
    foreach ($probe['streams'] ?? [] as $stream) {
        $type = $stream['codec_type'] ?? '';
        if (array_key_exists($type, $found) && $found[$type] === null && empty($stream['disposition']['attached_pic'])) {
            $found[$type] = $stream;
        }
    }
    return $found['video'] ? $found : null;
}

/** Width and height as they're shown (phones store upright videos sideways, with a rotation). */
function media_shown_size(array $video): array
{
    $size = [(int) ($video['width'] ?? 0), (int) ($video['height'] ?? 0)];
    foreach ($video['side_data_list'] ?? [] as $side) {
        if (isset($side['rotation']) && abs((int) $side['rotation']) % 180 === 90) {
            return array_reverse($size);
        }
    }
    return $size;
}

/** The size to make it: at most 1080p, even numbers (H.264 wants them), never bigger than it was. */
function media_target_size(int $w, int $h): array
{
    $k = min(1, MEDIA_LONG_SIDE / max($w, $h, 1), MEDIA_SHORT_SIDE / max(min($w, $h), 1));
    return [max(2, 2 * (int) round($w * $k / 2)), max(2, 2 * (int) round($h * $k / 2))];
}

/** Frames a second to make it, as [numerator, denominator]: its own rate, or half (or 30) if that's over 30. */
function media_target_fps(array $video): array
{
    foreach (['avg_frame_rate', 'r_frame_rate'] as $key) {
        if (preg_match('#^(\d+)/(\d+)$#', (string) ($video[$key] ?? ''), $m) && $m[1] > 0 && $m[2] > 0) {
            $rate = $m[1] / $m[2];
            // phones' averages are a little off (29.98): use the standard rate they mean
            foreach ([[24000, 1001], [24, 1], [25, 1], [30000, 1001], [30, 1], [50, 1], [60000, 1001], [60, 1]] as [$n, $d]) {
                if (abs($rate - $n / $d) < 0.012) {
                    return $n / $d > MEDIA_FPS + 0.5 ? [intdiv($n, 2), $d] : [$n, $d];
                }
            }
            return $rate < 10 ? [10, 1] : [min(MEDIA_FPS, (int) round($rate)), 1];
        }
    }
    return [MEDIA_FPS, 1];
}

/** Is it fine as it is? (Small, and in a format every browser plays.) */
function media_small_enough(array $probe, float $duration, int $bytes): bool
{
    $v = $probe['video'];
    [$w, $h] = media_shown_size($v);
    return ($v['codec_name'] ?? '') === 'h264'
        && in_array($v['pix_fmt'] ?? '', ['yuv420p', 'yuvj420p'], true)
        && media_target_size($w, $h) === [$w, $h]
        && in_array($probe['audio']['codec_name'] ?? 'aac', ['aac', 'mp3'], true)
        && $bytes * 8 / max($duration, 0.1) <= MEDIA_SMALL_ENOUGH;
}

function media_piece_frames(array $fps): int
{
    return (int) round(MEDIA_PIECE_SECONDS * $fps[0] / $fps[1]);
}

/** How many pieces a video takes. */
function media_piece_count(float $duration, array $fps): int
{
    return max(1, (int) ceil(round($duration * $fps[0] / $fps[1], 1) / media_piece_frames($fps)));
}

/** How far along a waiting video is, 0 to 1. */
function media_progress(int $id): float
{
    $dir = media_dir();
    if (!$dir) {
        return 0;
    }
    $pieces = media_pieces($id);
    $total = (int) @file_get_contents("$pieces/total");
    return $total > 0 ? round(min(1, count(glob("$pieces/*.mp4") ?: []) / $total), 2) : 0;
}

/** Clears a video's original and pieces. */
function media_clear_work(int $id): void
{
    @unlink(media_src($id));
    $pieces = media_pieces($id);
    foreach (glob("$pieces/*") ?: [] as $f) {
        @unlink($f);
    }
    @rmdir($pieces);
}

/** Starts a worker if there's a video waiting and none is running. Quick: it doesn't wait for it. */
function media_wake(): void
{
    $dir = media_dir();
    if (!$dir || !function_exists('exec')) {
        return;
    }
    if (!db()->query("SELECT 1 FROM stub_media WHERE status = 'processing' LIMIT 1")->fetchColumn()) {
        return;
    }
    $lock = fopen("$dir/tmp/worker.lock", 'c');
    if (!$lock || !flock($lock, LOCK_EX | LOCK_NB)) {
        return; // one is at it
    }
    flock($lock, LOCK_UN);
    fclose($lock);
    $php = media_php();
    if (!$php) {
        error_log('[crowdnote api] no PHP command to run the video worker with (set php_path)');
        return;
    }
    $run = is_executable('/usr/bin/setsid') ? 'setsid nohup nice -n 19' : 'nohup nice -n 19';
    // the web server's open connections (3 and up) mustn't stay open in the worker
    $close = implode(' ', array_map(fn ($fd) => "$fd>&-", range(3, 9)));
    exec("$run " . escapeshellarg($php) . ' ' . escapeshellarg(__DIR__ . '/media-worker.php') . " </dev/null >/dev/null 2>&1 $close &");
}

/** The command-line PHP. (PHP_BINARY is the web server's one, which may not be.) */
function media_php(): ?string
{
    $configured = config('crowdnote', 'php_path');
    $own = in_array(PHP_SAPI, ['cli', 'cli-server'], true) ? PHP_BINARY : null;
    foreach (array_filter([$configured, $own, '/usr/local/bin/php82', '/usr/local/bin/php', '/usr/bin/php']) as $php) {
        if (@is_executable($php)) {
            return $php;
        }
    }
    return null;
}

/** The worker: takes waiting videos in turn until there are none. */
function media_work(): void
{
    $dir = media_dir();
    $lock = $dir ? fopen("$dir/tmp/worker.lock", 'c') : false;
    if (!$lock || !flock($lock, LOCK_EX | LOCK_NB)) {
        return;
    }
    while (true) {
        $next = null;
        foreach (db(true)->query("SELECT * FROM stub_media WHERE status = 'processing' ORDER BY id")->fetchAll() as $row) {
            if (is_file(media_src((int) $row['id']))) {
                $next = $row;
                break;
            }
        }
        if (!$next) {
            return;
        }
        $error = media_shrink($next);
        if ($error !== null) {
            error_log("[crowdnote api] video {$next['id']} given up on: $error");
            db(true)->prepare("UPDATE stub_media SET status = 'failed' WHERE id = ? AND status = 'processing'")->execute([$next['id']]);
            media_clear_work((int) $next['id']);
        }
    }
}

/** Runs ffmpeg with one thread. Returns null if it went well, or what it said. */
function media_ffmpeg(array $args): ?string
{
    exec(implode(' ', array_map('escapeshellarg', [media_tool('ffmpeg'), '-nostdin', '-v', 'error', '-y', ...$args])) . ' 2>&1 </dev/null', $out, $code);
    return $code === 0 ? null : "ffmpeg answered $code: " . implode(' | ', array_slice($out, -3));
}

/** Makes one video smaller and swaps it in. Returns null when done (or removed meanwhile), or why it can't be. */
function media_shrink(array $row): ?string
{
    $id = (int) $row['id'];
    $src = media_src($id);
    $probe = media_probe($src);
    if (!$probe) {
        return 'unreadable';
    }
    $video = $probe['video'];
    $duration = (float) $row['duration'];
    $fps = media_target_fps($video);
    $rate = "$fps[0]/$fps[1]";
    [$w, $h] = media_target_size(...media_shown_size($video));
    $filters = ["fps=fps=$rate:start_time=0", "scale=$w:$h:flags=bilinear"];
    if (in_array($video['color_transfer'] ?? '', ['arib-std-b67', 'smpte2084'], true)) {
        // HDR (an iPhone's default): bring the colours back to what ordinary screens show
        $filters[] = 'zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv';
    }
    $filters[] = 'format=yuv420p,setsar=1';

    $pieces = media_pieces($id);
    if (!is_dir($pieces) && !@mkdir($pieces, 0700)) {
        return 'no folder for the pieces';
    }
    $frames = media_piece_frames($fps);
    $total = media_piece_count($duration, $fps);
    file_put_contents("$pieces/total", (string) $total);

    for ($i = 0; $i < $total; $i++) {
        $piece = sprintf('%s/%04d.mp4', $pieces, $i);
        if (is_file($piece)) {
            continue;
        }
        // counted before starting, so a worker that's stopped every time doesn't go on for ever
        $tries = (int) @file_get_contents("$pieces/tries") + 1;
        if ($tries > MEDIA_TRIES) {
            return $why ?? 'stopped too many times';
        }
        file_put_contents("$pieces/tries", (string) $tries);
        // a quarter of a frame early, so rounding can't skip the piece's first frame
        $from = max(0, ($i * $frames - 0.25) * $fps[1] / $fps[0]);
        $why = media_ffmpeg([
            '-threads', '1', '-filter_threads', '1', '-ss', sprintf('%.6f', $from), '-i', $src,
            '-map', '0:v:0', '-an', '-sn', '-dn', '-vf', implode(',', $filters), '-frames:v', (string) $frames,
            '-c:v', 'libx264', '-preset', 'veryfast', '-profile:v', 'high', '-crf', '23', '-maxrate', '6M', '-bufsize', '12M',
            '-threads', '1', '-map_metadata', '-1', '-video_track_timescale', (string) ($fps[1] === 1 ? $fps[0] * 1000 : $fps[0]), '-f', 'mp4', "$piece.part",
        ]);
        // removed while this was going on?
        $still = db(true)->prepare("SELECT 1 FROM stub_media WHERE id = ? AND status = 'processing'");
        $still->execute([$id]);
        if (!$still->fetchColumn()) {
            media_clear_work($id);
            return null;
        }
        if ($why === null && @filesize("$piece.part") > 0) {
            rename("$piece.part", $piece);
            @unlink("$pieces/tries");
        } else {
            $why ??= 'an empty piece';
            $i--; // again, until it's out of tries
        }
    }

    // the pieces in a row, with the original's sound
    $list = '';
    for ($i = 0; $i < $total; $i++) {
        $list .= sprintf("file '%04d.mp4'\n", $i);
    }
    file_put_contents("$pieces/list.txt", $list);
    $dir = media_dir();
    $file = media_name('mp4');
    $sound = ($probe['audio']['codec_name'] ?? '') === 'aac' ? ['-c:a', 'copy'] : ['-c:a', 'aac', '-b:a', '128k', '-ac', '2'];
    $why = media_ffmpeg([
        '-threads', '1', '-f', 'concat', '-safe', '0', '-i', "$pieces/list.txt", '-i', $src,
        '-map', '0:v:0', '-map', '1:a:0?', '-c:v', 'copy', ...$sound,
        '-map_metadata', '-1', '-map_chapters', '-1', '-movflags', '+faststart', '-f', 'mp4', "$dir/$file",
    ]);
    if ($why !== null) {
        @unlink("$dir/$file");
        return $why;
    }
    @chmod("$dir/$file", 0600);
    $done = db(true)->prepare(
        "UPDATE stub_media SET status = 'ready', file = ?, width = ?, height = ?, size = ?, ready_at = ? WHERE id = ? AND status = 'processing'"
    );
    $done->execute([$file, $w, $h, filesize("$dir/$file"), utc_now(), $id]);
    if ($done->rowCount() === 0) {
        @unlink("$dir/$file"); // removed at the last moment
    } else {
        push_media((int) $row['stub_id'], (int) $row['user_id']);
    }
    media_clear_work($id);
    return null;
}
