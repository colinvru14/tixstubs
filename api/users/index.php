<?php
/**
 * GET ?q=... → up to 8 people whose username or name starts with it (for adding friends to a stub).
 * Needs at least 2 characters; never includes the person asking.
 */
require __DIR__ . '/../lib/bootstrap.php';

method('GET');
$userId = require_user();

$q = trim((string) ($_GET['q'] ?? ''));
$q = ltrim($q, '@');
if (mb_strlen($q) < 2 || mb_strlen($q) > 64) {
    respond([]);
}
$like = addcslashes($q, '\\%_') . '%';
$stmt = db()->prepare(
    "SELECT username, fname, lname FROM users
      WHERE id <> ? AND (username LIKE ? OR fname LIKE ? OR lname LIKE ? OR CONCAT(fname, ' ', lname) LIKE ?)
      ORDER BY (username = ?) DESC, (username LIKE ?) DESC, fname, lname LIMIT 8"
);
$stmt->execute([$userId, $like, $like, $like, $like, $q, $like]);
respond($stmt->fetchAll());
