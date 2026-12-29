<?php
/**
 * Your account page.
 *   GET    → {username, fname, lname, email, email_confirmed, new_email: the one you want instead, until you open its link
 *             (see account/email/), photo, member_since: "YYYY-MM-DD", has_password,
 *             hide_unrated (see account/privacy/),
 *             photos: whether photos are set up here, sign_ins: ["google", "apple"] that are connected}
 *   POST   {fname, lname} → changes your name; 422 with the problems otherwise
 *   DELETE {password} (or {username}, for an account with no password) → deletes the account and
 *          everything in it, as the Privacy Policy says, and logs out
 */
require __DIR__ . '/../lib/bootstrap.php';
require __DIR__ . '/../lib/accounts.php';
require __DIR__ . '/../lib/stubs.php';
require __DIR__ . '/../lib/photos.php';
require __DIR__ . '/../lib/media.php';
require __DIR__ . '/../lib/festival-pages.php';

$method = method('GET', 'POST', 'DELETE');
$userId = require_user();

$stmt = db()->prepare('SELECT username, fname, lname, email, email_confirmed_at, new_email, password, photo, account_made, hide_unrated FROM users WHERE id = ?');
$stmt->execute([$userId]);
$user = $stmt->fetch();
if (!$user) {
    respond(['status' => 0, 'message' => 'Not logged in'], 401);
}

if ($method === 'GET') {
    $stmt = db()->prepare('SELECT provider FROM user_identities WHERE user_id = ? ORDER BY provider');
    $stmt->execute([$userId]);
    respond([
        'status' => 1,
        'username' => $user['username'],
        'fname' => $user['fname'],
        'lname' => $user['lname'],
        'email' => $user['email'],
        'email_confirmed' => $user['email_confirmed_at'] !== null,
        'new_email' => $user['new_email'],
        'photo' => $user['photo'],
        'member_since' => substr((string) $user['account_made'], 0, 10),
        'has_password' => $user['password'] !== '',
        'photos' => photos_available(),
        'sign_ins' => $stmt->fetchAll(PDO::FETCH_COLUMN),
        'hide_unrated' => (bool) $user['hide_unrated'],
    ]);
}

if ($method === 'POST') {
    $in = json_body();
    $fname = $in['fname'] ?? '';
    $lname = $in['lname'] ?? '';
    $errors = name_errors($fname, $lname);
    if ($errors) {
        respond(['status' => 0, 'message' => implode(' ', $errors)], 422);
    }
    db()->prepare('UPDATE users SET fname = ?, lname = ? WHERE id = ?')->execute([$fname, $lname, $userId]);
    respond(['status' => 1, 'fname' => $fname, 'lname' => $lname]);
}

// DELETE: ask for the password again (or, without one, the username typed out) so a slip can't do it
$in = json_body();
$confirmed = $user['password'] !== ''
    ? password_verify($in['password'] ?? '', $user['password'])
    : ($in['username'] ?? '') === $user['username'];
if (!$confirmed) {
    respond(['status' => 0, 'message' => $user['password'] !== '' ? 'That password isn’t right.' : 'Type your username exactly to confirm.'], 403);
}
delete_account($userId);
start_session();
$_SESSION = [];
$params = session_get_cookie_params();
setcookie(session_name(), '', ['expires' => time() - 3600, 'path' => $params['path'], 'secure' => $params['secure'], 'httponly' => true, 'samesite' => 'Lax']);
session_destroy();
respond(['status' => 1, 'message' => 'Account deleted']);

/**
 * Deletes the account and everything that belongs to it: shows and ratings (leaving shared stubs as
 * deleting each show does), comments, photos and videos added to shows, invites, friendships, Spotify,
 * Discover, sign-ins and the profile photo.
 * What friends keep: their own copies of shows you went to together, and their own ratings.
 */
function delete_account(int $userId): void
{
    $photo = current_photo($userId);
    $pdo = db();
    $pdo->beginTransaction();
    try {
        $stmt = $pdo->prepare('SELECT stub_id FROM concerts WHERE user_id = ? UNION SELECT stub_id FROM festivals WHERE user_id = ?');
        $stmt->execute([$userId, $userId]);
        $stubs = $stmt->fetchAll(PDO::FETCH_COLUMN);
        $run = fn (string $sql, array $args) => $pdo->prepare($sql)->execute($args);
        $run('DELETE FROM likes WHERE user_id = ?', [$userId]);
        drop_likes('rating', 'SELECT id FROM concerts WHERE user_id = ?', [$userId]);
        drop_likes('comment', 'SELECT id FROM rating_comments WHERE user_id = ? OR concert_id IN (SELECT id FROM concerts WHERE user_id = ?)', [$userId, $userId]);
        drop_likes('stub_comment', 'SELECT id FROM stub_comments WHERE user_id = ?', [$userId]);
        $run('DELETE FROM stub_comments WHERE user_id = ?', [$userId]);
        media_delete_where('user_id = ?', [$userId]);
        $run('DELETE FROM rating_comments WHERE user_id = ? OR concert_id IN (SELECT id FROM concerts WHERE user_id = ?)', [$userId, $userId]);
        $run('DELETE FROM stub_invites WHERE from_user = ? OR to_user = ?', [$userId, $userId]);
        $run('DELETE FROM email_invites WHERE from_user = ? OR to_user = ?', [$userId, $userId]);
        $run('DELETE FROM friendships WHERE from_user = ? OR to_user = ?', [$userId, $userId]);
        $run('DELETE FROM blocks WHERE user_id = ? OR blocked_id = ?', [$userId, $userId]);
        $run('DELETE FROM friend_alerts WHERE user_id = ? OR friend_id = ?', [$userId, $userId]);
        $run('DELETE FROM reports WHERE reporter_id = ? OR owner_id = ?', [$userId, $userId]);
        $stmt = $pdo->prepare('SELECT page_id FROM festivals WHERE user_id = ? AND page_id IS NOT NULL UNION SELECT page_id FROM concerts WHERE user_id = ? AND page_id IS NOT NULL
            UNION SELECT page_id FROM festival_posts WHERE user_id = ? UNION SELECT page_id FROM show_prices WHERE user_id = ?');
        $stmt->execute([$userId, $userId, $userId, $userId]);
        $pages = $stmt->fetchAll(PDO::FETCH_COLUMN);
        drop_festival_posts('user_id = ?', [$userId]);
        foreach (['concerts', 'festivals', 'show_prices', 'show_watches'] as $table) {
            $run("DELETE FROM $table WHERE user_id = ?", [$userId]);
        }
        array_map(fn ($pageId) => tidy_festival_page((int) $pageId), $pages);
        foreach (array_filter($stubs) as $stubId) {
            tidy_stub((int) $stubId);
        }
        foreach (['password_resets', 'spotify_artists', 'spotify_links', 'user_areas', 'discover_cache', 'user_identities', 'push_devices', 'push_settings', 'web_push', 'email_settings', 'notify_state', 'user_alerts', 'known_shows'] as $table) {
            $run("DELETE FROM $table WHERE user_id = ?", [$userId]);
        }
        $run('DELETE FROM users WHERE id = ?', [$userId]);
        $pdo->commit();
    } catch (Throwable $e) {
        $pdo->rollBack();
        throw $e;
    }
    remove_photo_file($photo);
}
