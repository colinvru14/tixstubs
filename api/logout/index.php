<?php
require __DIR__ . '/../lib/bootstrap.php';

method('POST');
start_session();
$_SESSION = [];
$params = session_get_cookie_params();
setcookie(session_name(), '', [
    'expires' => time() - 3600,
    'path' => $params['path'],
    'secure' => $params['secure'],
    'httponly' => true,
    'samesite' => 'Lax',
]);
session_destroy();
respond(['status' => 1, 'message' => 'Logged out']);
