<?php
/** Signing the short-lived tokens (JWT, ES256) that Apple asks for, with a .p8 key from developer.apple.com. */

function base64url(string $bytes): string
{
    return rtrim(strtr(base64_encode($bytes), '+/', '-_'), '=');
}

/** A signed token with these claims, or null if the key can't be read. */
function apple_jwt(string $keyFile, string $keyId, array $claims): ?string
{
    $key = openssl_pkey_get_private((string) @file_get_contents($keyFile));
    if ($key === false) {
        error_log("[crowdnote api] the key file for $keyId is missing or not a private key");
        return null;
    }
    $signed = base64url(json_encode(['alg' => 'ES256', 'kid' => $keyId])) . '.' . base64url(json_encode($claims));
    return openssl_sign($signed, $der, $key, OPENSSL_ALGO_SHA256) ? "$signed." . base64url(der_to_jose($der)) : null;
}

/** OpenSSL signs ECDSA as DER (SEQUENCE of two INTEGERs); a JWT wants the two 32-byte numbers joined. */
function der_to_jose(string $der): string
{
    $pos = 2 + (ord($der[1]) & 0x80 ? ord($der[1]) & 0x7f : 0); // past SEQUENCE and its length
    $out = '';
    for ($i = 0; $i < 2; $i++) {
        $len = ord($der[$pos + 1]);
        $int = ltrim(substr($der, $pos + 2, $len), "\0");
        $out .= str_pad($int, 32, "\0", STR_PAD_LEFT);
        $pos += 2 + $len;
    }
    return $out;
}
