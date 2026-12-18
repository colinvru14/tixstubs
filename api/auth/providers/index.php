<?php
/** GET → {google: bool, apple: bool}: which sign-in buttons to show (the ones set up on this server). */
require __DIR__ . '/../../lib/bootstrap.php';
require __DIR__ . '/../../lib/oauth.php';

method('GET');
respond(['google' => oauth_ready('google'), 'apple' => oauth_ready('apple')]);
