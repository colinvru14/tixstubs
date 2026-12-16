<?php
require __DIR__ . '/../lib/bootstrap.php';

method('GET');
$userId = require_user();
$id = query_id();

$stmt = db()->prepare('SELECT id, festival, start_date, end_date, location, cover_img FROM festivals WHERE id = ? AND user_id = ?');
$stmt->execute([$id, $userId]);
$festival = $stmt->fetch();
$festival ? respond($festival) : respond(['status' => 0, 'message' => 'Festival not found'], 404);
