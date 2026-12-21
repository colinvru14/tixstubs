<?php
/** Rules for a new account, shared by signing up with a password and with Google or Apple. */

/** Problems with a username, first and last name (an empty list if they're fine and the username is free). */
function account_errors(string $username, string $fname, string $lname): array
{
    $errors = [];
    if ($username === '') {
        $errors[] = 'Username is required.';
    } elseif (!preg_match('/^[a-zA-Z0-9]{6,20}$/', $username)) {
        $errors[] = 'Username must be 6 to 20 letters or numbers.';
    }
    foreach (['First name' => $fname, 'Last name' => $lname] as $label => $name) {
        if ($name === '') {
            $errors[] = "$label is required.";
        } elseif (mb_strlen($name) > 30 || !preg_match("/^\\p{L}+(?:[ '\\-]\\p{L}+)*$/u", $name)) {
            $errors[] = "$label must be letters only (spaces, hyphens and apostrophes are fine), up to 30.";
        }
    }
    if (!$errors && username_taken($username)) {
        $errors[] = 'That username is taken.';
    }
    return $errors;
}

function username_taken(string $username): bool
{
    $stmt = db()->prepare('SELECT 1 FROM users WHERE username = ?');
    $stmt->execute([$username]);
    return (bool) $stmt->fetchColumn();
}

/**
 * Creates the account and returns its id. $password is '' for someone who signs in with Google or
 * Apple only: an empty hash never matches, so the password form can't be used for that account.
 * Returns null if the username was taken a moment ago.
 */
function create_account(string $username, string $fname, string $lname, string $email, string $password): ?int
{
    try {
        db()->prepare('INSERT INTO users (fname, lname, username, password, email) VALUES (?, ?, ?, ?, ?)')
            ->execute([$fname, $lname, $username, $password === '' ? '' : password_hash($password, PASSWORD_DEFAULT), $email]);
    } catch (PDOException $e) {
        if ($e->getCode() === '23000') { // the unique index on username
            return null;
        }
        throw $e;
    }
    return (int) db()->lastInsertId();
}

/** A free username to suggest, from a name or an email address: "alexkim", "alexkim7". */
function suggest_username(string ...$from): string
{
    $base = '';
    foreach ($from as $text) {
        $ascii = iconv('UTF-8', 'ASCII//TRANSLIT//IGNORE', $text);
        $base .= preg_replace('/[^a-z0-9]/', '', strtolower($ascii !== false ? $ascii : ''));
        if (strlen($base) >= 6) {
            break;
        }
    }
    $base = substr($base !== '' ? $base : 'fan', 0, 16);
    $base = str_pad($base, 6, (string) random_int(0, 9));
    if (!username_taken($base)) {
        return $base;
    }
    for ($i = 0; $i < 20; $i++) {
        $try = $base . random_int(1, $i < 10 ? 99 : 9999);
        if (!username_taken($try)) {
            return $try;
        }
    }
    return 'fan' . random_int(100000, 999999);
}
