<?php
/**
 * Forgotten passwords: an email to the account's address with a link that sets a new one. The link has a
 * secret in it (only its hash is kept), works once, and for an hour.
 */
require_once __DIR__ . '/accounts.php';
require_once __DIR__ . '/limits.php';
require_once __DIR__ . '/mailer.php';

const RESET_MINUTES = 60;
const RESETS_PER_ADDRESS = 3;   // an hour
const RESETS_PER_PLACE = 10;    // an hour, from one connection

/** The account a link is for: {id, username, fname, lname, email, password}. Null if it's used, old or made up. */
function reset_account(string $token, bool $lock = false): ?array
{
    if (!preg_match('/^[0-9a-f]{64}$/', $token)) {
        return null;
    }
    $stmt = db()->prepare(
        'SELECT u.id, u.username, u.fname, u.lname, u.email, u.password FROM password_resets r JOIN users u ON u.id = r.user_id
          WHERE r.token_hash = ? AND r.created_at > ?' . ($lock ? ' FOR UPDATE' : '')
    );
    $stmt->execute([hash('sha256', $token), gmdate('Y-m-d H:i:s', time() - RESET_MINUTES * 60)]);
    return $stmt->fetch() ?: null;
}

/** The accounts someone could mean by a username or an email address. */
function reset_accounts_for(string $who): array
{
    $stmt = db()->prepare('SELECT id, username, fname, email, password FROM users WHERE ' . (str_contains($who, '@') ? 'LOWER(email) = LOWER(?)' : 'username = ?') . ' ORDER BY id LIMIT 5');
    $stmt->execute([$who]);
    return array_values(array_filter($stmt->fetchAll(), fn ($u) => filter_var($u['email'], FILTER_VALIDATE_EMAIL)));
}

function send_reset_email(array $user): bool
{
    $site = mail_site();
    $name = mail_line($user['fname'], 30);
    if ($user['password'] === '') { // made with Google or Apple: there's no password to reset
        $stmt = db()->prepare('SELECT provider FROM user_identities WHERE user_id = ? ORDER BY provider');
        $stmt->execute([$user['id']]);
        $with = implode(' or ', array_map('ucfirst', $stmt->fetchAll(PDO::FETCH_COLUMN))) ?: 'Google or Apple';
        return send_page(
            $user['email'],
            'How to log in to CrowdNote',
            "Hi $name. Your account @{$user['username']} doesn’t have a password. It signs in with $with, so pick that button on the login page.",
            '',
            '',
            'Go to the login page',
            "$site/login",
            '',
            'You got this because someone asked to reset the password for this address. If it wasn’t you, you can ignore it.'
        );
    }
    $token = bin2hex(random_bytes(32));
    db()->prepare('DELETE FROM password_resets WHERE created_at < ?')->execute([gmdate('Y-m-d H:i:s', time() - RESET_MINUTES * 60)]);
    db()->prepare('INSERT INTO password_resets (token_hash, user_id, created_at) VALUES (?, ?, ?)')->execute([hash('sha256', $token), $user['id'], gmdate('Y-m-d H:i:s')]);
    return send_page(
        $user['email'],
        'Reset your CrowdNote password',
        "Hi $name. Use this button to pick a new password for @{$user['username']}.",
        '',
        '',
        'Pick a new password',
        "$site/reset#$token",
        'The link works once, for an hour.',
        'If you didn’t ask for this, you can ignore it. Your password stays as it is.'
    );
}

/** Sets a new password and logs the account out everywhere. A new email nobody confirmed yet is dropped, in case someone else asked for it. */
function set_password(array $user, string $password): void
{
    db()->prepare("UPDATE users SET password = ?, login_version = login_version + 1, new_email = '' WHERE id = ?")->execute([password_hash($password, PASSWORD_DEFAULT), $user['id']]);
    db()->prepare('DELETE FROM password_resets WHERE user_id = ?')->execute([$user['id']]);
    clear_attempts('login-user', mb_strtolower($user['username']));
}

function send_password_changed(array $user): void
{
    if (!mail_ready() || !filter_var($user['email'], FILTER_VALIDATE_EMAIL)) {
        return;
    }
    send_page(
        $user['email'],
        'Your CrowdNote password was changed',
        'Hi ' . mail_line($user['fname'], 30) . ". The password for @{$user['username']} was just changed, and every other device was logged out.",
        '',
        '',
        'Open CrowdNote',
        mail_site(),
        '',
        'If this wasn’t you, use “Forgot your password?” on the login page now to take your account back.'
    );
}
