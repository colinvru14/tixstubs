<?php
require __DIR__ . '/../lib/bootstrap.php';
require __DIR__ . '/../lib/accounts.php';

method('POST');
$in = json_body();

$username = $in['username'] ?? '';
$password = $in['password'] ?? '';
$fname = $in['fname'] ?? '';
$lname = $in['lname'] ?? '';
$email = $in['email'] ?? '';

$errors = account_errors($username, $fname, $lname);

// Passwords are hashed, so any characters are fine. bcrypt only uses the first 72 bytes.
if ($password === '') {
    $errors[] = 'Password is required.';
} elseif (strlen($password) < 8) {
    $errors[] = 'Password must be at least 8 characters.';
} elseif (strlen($password) > 72) {
    $errors[] = 'Password must be at most 72 characters.';
}

if ($email === '') {
    $errors[] = 'Email is required.';
} elseif (strlen($email) > 100 || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
    $errors[] = 'Email must be a valid address.';
}

if ($errors) {
    respond(['status' => 0, 'message' => implode(' ', $errors)]);
}

$id = create_account($username, $fname, $lname, $email, $password);
if ($id === null) { // someone took the username a moment ago
    respond(['status' => 0, 'message' => 'That username is taken.']);
}

log_in($id);
respond(['status' => 1, 'message' => 'Signup successful', 'fname' => $fname, 'lname' => $lname]);
