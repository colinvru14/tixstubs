<?php
/** Small things the site remembers for itself (site_state): keys it makes the first time they're needed, and when background work ran. */

function site_state(string $name): ?string
{
    $stmt = db()->prepare('SELECT value FROM site_state WHERE name = ?');
    $stmt->execute([$name]);
    $value = $stmt->fetchColumn();
    return $value === false ? null : $value;
}

function set_site_state(string $name, string $value): void
{
    db()->prepare('REPLACE INTO site_state (name, value) VALUES (?, ?)')->execute([$name, $value]);
}

/** A key made once and kept: whoever is first makes the one everybody uses. */
function site_secret(string $name, Closure $make): string
{
    static $known = [];
    if (!isset($known[$name]) && ($known[$name] = site_state($name)) === null) {
        db()->prepare('INSERT IGNORE INTO site_state (name, value) VALUES (?, ?)')->execute([$name, $make()]);
        $known[$name] = site_state($name);
    }
    return $known[$name];
}
