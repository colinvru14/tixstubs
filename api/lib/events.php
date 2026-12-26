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

/** The columns a concert is sent to the app with. festival_id, festival (its name) and stage: seen at one of your festivals. */
const CONCERT_COLUMNS = 'id, artist, shared_with, date, location, cover_img, rating, rating_note, favourite_song, visibility, stub_id,
    festival_id, stage, (SELECT f.festival FROM festivals f WHERE f.id = concerts.festival_id) AS festival';

/**
 * Who may see a concert: 'public' (everyone sees it once it's rated; friends see it on your profile), 'friends' or
 * 'private' (only you). Returns $default if there's none, or answers 422.
 */
function visibility_input(mixed $value, string $default = 'public'): string
{
    if ($value === null) {
        return $default;
    }
    if (!in_array($value, ['public', 'friends', 'private'], true)) {
        respond(['status' => 0, 'message' => 'Pick who can see it: everyone, friends or only you.'], 422);
    }
    return $value;
}

/** A concert row as the app wants it: the rating as a number (MySQL hands decimals over as text). */
function concert_out(array $row): array
{
    $row['rating'] = $row['rating'] === null ? null : (float) $row['rating'];
    $row['stub_id'] = $row['stub_id'] === null ? null : (int) $row['stub_id'];
    $row['festival_id'] = $row['festival_id'] === null ? null : (int) $row['festival_id'];
    return $row;
}

/**
 * Checks a rating from a request body; returns [rating, note, errors]. The rating is 0 to 5 in
 * half stars, or null to clear it.
 */
function rating_input(array $in): array
{
    $errors = [];
    $rating = $in['rating'] ?? null;
    if ($rating !== null) {
        if ((!is_int($rating) && !is_float($rating)) || $rating < 0 || $rating > 5 || fmod($rating * 2, 1) != 0) {
            $errors[] = 'Rating must be 0 to 5 in half stars.';
        } else {
            $rating = round($rating * 2) / 2;
        }
    }
    $note = $in['note'] ?? '';
    if (!is_string($note) || mb_strlen($note) > 1000) {
        $errors[] = 'Your note can be at most 1000 characters.';
        $note = '';
    }
    $note = trim($note);
    if ($rating === null && $note !== '') {
        $errors[] = 'Pick a rating to go with your note.';
    }
    return [$rating, $note, $errors];
}

/** Checks a favourite song that goes with a rating; returns [song, errors]. */
function song_input(mixed $song, ?float $rating): array
{
    if (!is_string($song) || mb_strlen(trim($song)) > 200) {
        return ['', ['The song can be at most 200 characters.']];
    }
    $song = trim($song);
    return $rating === null && $song !== '' ? ['', ['Pick a rating to go with your favourite song.']] : [$song, []];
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
