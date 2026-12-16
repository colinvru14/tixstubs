<?php
require __DIR__ . '/../lib/bootstrap.php';

method('POST');
$in = json_body();

$username = $in['username'] ?? '';
$password = $in['password'] ?? '';
$fname = $in['fname'] ?? '';
$lname = $in['lname'] ?? '';
$email = $in['email'] ?? '';

$errors = [];

if ($username === '') {
    $errors[] = 'Username is required.';
} elseif (!preg_match('/^[a-zA-Z0-9]{6,20}$/', $username)) {
    $errors[] = 'Username must be 6 to 20 letters or numbers.';
}

// Passwords are hashed, so any characters are fine. bcrypt only uses the first 72 bytes.
if ($password === '') {
    $errors[] = 'Password is required.';
} elseif (strlen($password) < 8) {
    $errors[] = 'Password must be at least 8 characters.';
} elseif (strlen($password) > 72) {
    $errors[] = 'Password must be at most 72 characters.';
}

foreach (['First name' => $fname, 'Last name' => $lname] as $label => $name) {
    if ($name === '') {
        $errors[] = "$label is required.";
    } elseif (mb_strlen($name) > 30 || !preg_match("/^\\p{L}+(?:[ '\\-]\\p{L}+)*$/u", $name)) {
        $errors[] = "$label must be letters only (spaces, hyphens and apostrophes are fine), up to 30.";
    }
}

if ($email === '') {
    $errors[] = 'Email is required.';
} elseif (strlen($email) > 100 || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
    $errors[] = 'Email must be a valid address.';
}

if (!$errors) {
    $stmt = db()->prepare('SELECT 1 FROM users WHERE username = ?');
    $stmt->execute([$username]);
    if ($stmt->fetchColumn()) {
        $errors[] = 'That username is taken.';
    }
}

if ($errors) {
    respond(['status' => 0, 'message' => implode(' ', $errors)]);
}

try {
    $stmt = db()->prepare('INSERT INTO users (fname, lname, username, password, email) VALUES (?, ?, ?, ?, ?)');
    $stmt->execute([$fname, $lname, $username, password_hash($password, PASSWORD_DEFAULT), $email]);
} catch (PDOException $e) {
    if ($e->getCode() === '23000') { // unique index: someone took the username a moment ago
        respond(['status' => 0, 'message' => 'That username is taken.']);
    }
    throw $e;
}

log_in((int) db()->lastInsertId());
respond(['status' => 1, 'message' => 'Signup successful', 'fname' => $fname, 'lname' => $lname]);
