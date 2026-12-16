<?php
/**
 * Router for PHP's built-in web server, standing in for SiteGround during local development:
 *   - /api/...  runs the matching api/<endpoint>/index.php; api/lib/ is blocked, unknown paths 404.
 *   - with SERVE_BUILD=1 (npm run preview), everything else is served from build/ with the same
 *     fallback to index.html as public/.htaccess. Otherwise the React dev server handles the site.
 */
$root = dirname(__DIR__);
$path = urldecode(parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH) ?? '/');

if (str_contains($path, '..')) {
    http_response_code(400);
    return true;
}

if (str_starts_with($path, '/api/')) {
    if (str_starts_with($path, '/api/lib/')) {
        http_response_code(403);
        echo '403 Forbidden';
        return true;
    }
    $file = $root . $path;
    if (is_dir($file)) {
        $file = rtrim($file, '/') . '/index.php';
    }
    if (is_file($file) && str_ends_with($file, '/index.php')) {
        chdir(dirname($file));
        require $file;
        return true;
    }
    http_response_code(404);
    echo '404 Not Found';
    return true;
}

if (getenv('SERVE_BUILD')) {
    $file = $root . '/build' . $path;
    if ($path !== '/' && is_file($file)) {
        $types = ['js' => 'text/javascript', 'css' => 'text/css', 'json' => 'application/json', 'png' => 'image/png',
                  'jpg' => 'image/jpeg', 'svg' => 'image/svg+xml', 'ico' => 'image/x-icon', 'txt' => 'text/plain',
                  'map' => 'application/json', 'woff2' => 'font/woff2', 'html' => 'text/html; charset=utf-8'];
        header('Content-Type: ' . ($types[pathinfo($file, PATHINFO_EXTENSION)] ?? 'application/octet-stream'));
        readfile($file);
        return true;
    }
    header('Content-Type: text/html; charset=utf-8');
    header('Cache-Control: no-cache'); // same as public/.htaccess
    readfile($root . '/build/index.html');
    return true;
}

http_response_code(404);
header('Content-Type: text/plain');
echo "This port only serves the API. Open the app at http://localhost:3000\n";
return true;
