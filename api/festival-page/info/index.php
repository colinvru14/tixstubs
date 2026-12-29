<?php
/**
 * GET ?id=<page id> → {weather, tickets}: see festival_weather() and festival_tickets(). Either can be null.
 * Apart from the page itself, as the first look asks other sites and takes a few seconds.
 */
require __DIR__ . '/../../lib/bootstrap.php';
require __DIR__ . '/../../lib/festival-pages.php';

method('GET');
$page = festival_page_or_404(require_user());
session_write_close(); // so your other requests don't wait for this one
respond(festival_info($page));
