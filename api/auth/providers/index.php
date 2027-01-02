<?php
/**
 * GET → {google: bool, apple: bool, android: true}: which sign-in buttons to show (the ones set up on this server).
 * "android" tells the Android app that auth/start/ knows it: older versions of the website only had Google for it.
 */
require __DIR__ . '/../../lib/bootstrap.php';
require __DIR__ . '/../../lib/oauth.php';

method('GET');
respond(['google' => oauth_ready('google'), 'apple' => oauth_ready('apple'), 'android' => true]);
