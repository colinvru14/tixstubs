<?php
/** Validation shared by the concert and festival endpoints. */

/** Checks a concert from a request body; returns [values, errors]. */
function concert_input(array $in): array
{
    $v = [
        'artist' => $in['artist'] ?? '',
        'shared_with' => $in['shared_with'] ?? '',
        'date' => $in['date'] ?? '',
        'location' => $in['location'] ?? '',
        'cover_img' => $in['cover_img'] ?? '',
    ];
    $errors = [];
    if ($v['artist'] === '' || mb_strlen($v['artist']) > 200) {
        $errors[] = 'Artist is required (up to 200 characters).';
    }
    if (mb_strlen($v['shared_with']) > 500) {
        $errors[] = 'Shared bill must be at most 500 characters.';
    }
    if (!valid_date($v['date'])) {
        $errors[] = 'Date must be a valid date.';
    }
    if (mb_strlen($v['location']) > 200) {
        $errors[] = 'Location must be at most 200 characters.';
    }
    if (strlen($v['cover_img']) > 2000 || !valid_url_or_empty($v['cover_img'])) {
        $errors[] = 'Cover image must be an http(s) link.';
    }
    return [$v, $errors];
}

/** Checks a festival from a request body; returns [values, errors]. */
function festival_input(array $in): array
{
    $v = [
        'festival' => $in['festival'] ?? '',
        'start_date' => $in['start_date'] ?? '',
        'end_date' => $in['end_date'] ?? '',
        'location' => $in['location'] ?? '',
        'cover_img' => $in['cover_img'] ?? '',
    ];
    $errors = [];
    if ($v['festival'] === '' || mb_strlen($v['festival']) > 200) {
        $errors[] = 'Festival name is required (up to 200 characters).';
    }
    if (!valid_date($v['start_date']) || !valid_date($v['end_date'])) {
        $errors[] = 'Start and end dates must be valid dates.';
    } elseif ($v['end_date'] < $v['start_date']) {
        $errors[] = 'End date must be on or after the start date.';
    }
    if (mb_strlen($v['location']) > 200) {
        $errors[] = 'Location must be at most 200 characters.';
    }
    if (strlen($v['cover_img']) > 2000 || !valid_url_or_empty($v['cover_img'])) {
        $errors[] = 'Cover image must be an http(s) link.';
    }
    return [$v, $errors];
}
