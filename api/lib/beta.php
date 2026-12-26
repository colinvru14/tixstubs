<?php
/**
 * Features only some people have for now. The config lists who, for each: usernames with commas between them, or * for
 * everyone; nobody if it's left out. For example, beta_setlistfm_import=someone,someone_else
 */
const BETAS = ['setlistfm_import'];

function has_beta(string $feature, string $username): bool
{
    $who = array_map(fn ($name) => mb_strtolower(trim($name)), explode(',', config('crowdnote', "beta_$feature", '')));
    return in_array('*', $who, true) || ($username !== '' && in_array(mb_strtolower($username), $who, true));
}

/** The names of the ones this person has. */
function betas(string $username): array
{
    return array_values(array_filter(BETAS, fn ($feature) => has_beta($feature, $username)));
}
