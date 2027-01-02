#!/bin/bash
# End-to-end checks for the CrowdNote API against the local dev database: `npm run test:api`.
# Starts its own PHP server on port 8788 (so it works whether or not `npm run dev` is running).
# Its two test accounts (tester12345, other12345) and everything they made are deleted when it finishes.
source "$(dirname "$0")/lib.sh"
ensure_config
ensure_mysql
ensure_db >/dev/null
REAL_CONFIG="$CROWDNOTE_CONFIG"
D=$(mktemp -d); pass=0; fail=0
# The checks expect no Spotify, Google or Apple app on the main test server (they get mock ones further
# down), so leave out any real ones set up for trying the app.
FFMPEG=$(awk -F= '$1 == "ffmpeg_path" { print $2 }' "$CROWDNOTE_CONFIG"); FFPROBE=$(awk -F= '$1 == "ffprobe_path" { print $2 }' "$CROWDNOTE_CONFIG")
(umask 077; grep -vE '^(spotify|google|apple|apns|fcm|setlistfm|beta)_|^(mail_dir|push_dir|mail_from|site_url|upload_dir|ffmpeg_path|ffprobe_path)=' "$CROWDNOTE_CONFIG" > "$D/test.cnf"; printf "upload_dir=%s/uploads\nmail_dir=%s/mail\npush_dir=%s/push\nnotify_auto=0\nnotify_users=tester\n" "$D" "$D" "$D" >> "$D/test.cnf")
export CROWDNOTE_CONFIG="$D/test.cnf"
TEST_PORT=8788
start_api "$TEST_PORT"
B="http://127.0.0.1:$TEST_PORT/api"
J='Content-Type: application/json'
req() { # jar method path [body] → prints "BODY CODE"
  local jar=$1 m=$2 p=$3 body=${4:-}
  if [ -n "$body" ]; then curl -s -b "$D/$jar" -c "$D/$jar" -X "$m" -H "$J" -d "$body" -w ' %{http_code}' "$B/$p"
  else curl -s -b "$D/$jar" -c "$D/$jar" -X "$m" -w ' %{http_code}' "$B/$p"; fi
}
check() { # name expected-substring actual
  if [[ "$3" == *"$2"* ]]; then pass=$((pass+1)); echo "ok   $1"; else fail=$((fail+1)); echo "FAIL $1 -> $3"; fi
}
t() { local n=$1 e=$2; shift 2; local r; r=$(req "$@"); check "$n" "$e" "$r"; }
U=tester$RANDOM; V=other$RANDOM; W=tester$RANDOM$RANDOM
# also clears accounts left by earlier runs that were stopped part way
delete_test_accounts() {
  local test_users="SELECT id FROM users WHERE username REGEXP '^(tester|other)[0-9]+\$'"
  mysql_cli "$DB_NAME" -e "
    DELETE FROM password_resets WHERE user_id IN ($test_users) OR user_id NOT IN (SELECT id FROM users);
    DELETE FROM likes WHERE user_id IN ($test_users);
    DELETE FROM push_devices WHERE user_id IN ($test_users);
    DELETE FROM push_settings WHERE user_id IN ($test_users);
    DELETE FROM email_settings WHERE user_id IN ($test_users);
    DELETE FROM notify_state WHERE user_id IN ($test_users);
    DELETE FROM web_push WHERE user_id IN ($test_users);
    DELETE FROM user_alerts WHERE user_id IN ($test_users);
    DELETE FROM known_shows WHERE user_id IN ($test_users);
    DELETE FROM friend_alerts WHERE user_id IN ($test_users) OR friend_id IN ($test_users);
    DELETE FROM stub_comments WHERE user_id IN ($test_users);
    DELETE FROM stub_media WHERE user_id IN ($test_users);
    DELETE FROM rating_comments WHERE user_id IN ($test_users) OR concert_id IN (SELECT id FROM concerts WHERE user_id IN ($test_users));
    DELETE FROM stub_invites WHERE from_user IN ($test_users) OR to_user IN ($test_users);
    DELETE FROM email_optouts WHERE email_hash IN (SELECT email_hash FROM email_invites WHERE from_user IN ($test_users));
    DELETE FROM email_invites WHERE from_user IN ($test_users) OR to_user IN ($test_users);
    DELETE FROM friendships WHERE from_user IN ($test_users) OR to_user IN ($test_users);
    DELETE FROM festival_posts WHERE user_id IN ($test_users);
    DELETE FROM show_prices WHERE user_id IN ($test_users);
    DELETE FROM show_watches WHERE user_id IN ($test_users);
    DELETE FROM concerts WHERE user_id IN ($test_users);
    DELETE FROM festivals WHERE user_id IN ($test_users);
    DELETE FROM spotify_artists WHERE user_id IN ($test_users);
    DELETE FROM user_identities WHERE user_id IN ($test_users);
    DELETE FROM spotify_links WHERE user_id IN ($test_users);
    DELETE FROM user_areas WHERE user_id IN ($test_users);
    DELETE FROM discover_cache WHERE user_id IN ($test_users);
    DELETE FROM band_setlists WHERE artist_key LIKE 'zzband%';
    DELETE FROM users WHERE id IN (SELECT id FROM ($test_users) AS t);
    DELETE r FROM festival_posts r LEFT JOIN festival_posts t ON t.id = r.parent_id WHERE r.parent_id IS NOT NULL AND t.id IS NULL;
    DELETE p FROM festival_pages p LEFT JOIN festivals f ON f.page_id = p.id LEFT JOIN concerts c ON c.page_id = p.id LEFT JOIN festival_posts fp ON fp.page_id = p.id LEFT JOIN show_prices sp ON sp.page_id = p.id
      WHERE f.id IS NULL AND c.id IS NULL AND fp.id IS NULL AND sp.id IS NULL AND (p.facts IS NULL OR p.name_key LIKE 'zzband%');
    DELETE s FROM stubs s LEFT JOIN concerts c ON c.stub_id = s.id LEFT JOIN festivals f ON f.stub_id = s.id WHERE c.id IS NULL AND f.id IS NULL;
    DELETE m FROM stub_comments m LEFT JOIN stubs s ON s.id = m.stub_id WHERE s.id IS NULL;
    DELETE m FROM stub_media m LEFT JOIN stubs s ON s.id = m.stub_id WHERE s.id IS NULL;
    DELETE i FROM stub_invites i LEFT JOIN stubs s ON s.id = i.stub_id WHERE s.id IS NULL;
    DELETE r FROM rating_comments r LEFT JOIN concerts c ON c.id = r.concert_id WHERE c.id IS NULL;"
}
delete_test_accounts
t "me logged out = 401"        ' 401' a GET me/
t "signup validation"           'Password must be at least 8' a POST signup/ "{\"username\":\"$U\",\"password\":\"short\",\"fname\":\"Te\",\"lname\":\"St\",\"email\":\"t@example.com\"}"
t "signup ok"                   '"status":1' a POST signup/ "{\"username\":\"$U\",\"password\":\"p@ss word!\",\"fname\":\"Anne-Marie\",\"lname\":\"O'Neil\",\"email\":\"t@example.com\"}"
t "signup duplicate username"   'That username is taken' z POST signup/ "{\"username\":\"$U\",\"password\":\"another-pass\",\"fname\":\"X\",\"lname\":\"Y\",\"email\":\"x@example.com\"}"
check "me after signup"             "\"username\":\"$U\"" "$(req a GET me/)"
check "form post rejected (CSRF)"   ' 415' "$(curl -s -b $D/a -X POST -d 'artist=x&date=2024-01-01' -w ' %{http_code}' $B/concerts/)"
t "concert invalid date"        ' 422' a POST concerts/ '{"artist":"Muse","date":"2024-02-30"}'
t "concert js: url rejected"    'Cover image must be' a POST concerts/ '{"artist":"Muse","date":"2024-02-03","cover_img":"javascript:alert(1)"}'
R=$(req a POST concerts/ '{"artist":"Muse 🎸","date":"2024-02-03","location":"Rogers Centre, Toronto","cover_img":"https://example.com/a.jpg"}')
check "concert create"              ' 201' "$R"; CID=$(echo "$R" | sed -E 's/.*"id":([0-9]+).*/\1/')
t "concert list (emoji kept)"   'Muse \ud83c\udfb8' a GET concerts/
t "concert get"                 '"location":"Rogers Centre, Toronto"' a GET "concert/?id=$CID"
t "concert update"              'Concert updated' a POST "concert/?id=$CID" '{"artist":"Muse","date":"2024-02-04","location":"Toronto","cover_img":""}'
t "concert updated value"       '"date":"2024-02-04"' a GET "concert/?id=$CID"
t "shared bill save"            'Concert updated' a POST "concert/?id=$CID" '{"artist":"Muse","shared_with":"Royal Blood & Nova Twins","date":"2024-02-04","location":"Toronto"}'
t "shared bill shown"           '"artist":"Muse","shared_with":"Royal Blood & Nova Twins"' a GET "concert/?id=$CID"
t "update without it"           'Concert updated' a POST "concert/?id=$CID" '{"artist":"Muse","date":"2024-02-04","location":"Toronto"}'
t "shared bill kept"            '"shared_with":"Royal Blood & Nova Twins"' a GET "concert/?id=$CID"
t "shared bill in list"         '"shared_with":"Royal Blood & Nova Twins"' a GET concerts/
t "unrated by default"          '"rating":null,"rating_note":""' a GET "concert/?id=$CID"
t "rating save"                 '"rating":4.5' a POST "rating/?id=$CID" '{"rating":4.5,"note":"  Knights of Cydonia closer!  "}'
t "rating shown"                '"rating":4.5,"rating_note":"Knights of Cydonia closer!"' a GET "concert/?id=$CID"
t "rating in list"              '"rating":4.5' a GET concerts/
t "zero stars allowed"          '"rating":0' a POST "rating/?id=$CID" '{"rating":0,"note":""}'
t "rating not half step"        'half stars' a POST "rating/?id=$CID" '{"rating":3.7}'
t "rating too high"             'half stars' a POST "rating/?id=$CID" '{"rating":5.5}'
t "rating as text rejected"     'half stars' a POST "rating/?id=$CID" '{"rating":"4"}'
t "note needs a rating"         'Pick a rating' a POST "rating/?id=$CID" '{"rating":null,"note":"hi"}'
t "note too long"               'at most 1000' a POST "rating/?id=$CID" "{\"rating\":3,\"note\":\"$(printf 'a%.0s' {1..1001})\"}"
t "rating 5"                    '"rating":5' a POST "rating/?id=$CID" '{"rating":5,"note":"Best show"}'
t "edit keeps rating"           'Concert updated' a POST "concert/?id=$CID" '{"artist":"Muse","shared_with":"Royal Blood & Nova Twins","date":"2024-02-04","location":"Toronto"}'
t "rating survives edit"        '"rating":5,"rating_note":"Best show"' a GET "concert/?id=$CID"
t "rating GET not allowed"      ' 405' a GET "rating/?id=$CID"
R=$(req a POST concerts/ '{"artist":"Rated On Add","date":"2023-05-01","rating":3.5,"rating_note":"Good opener"}')
check "create with rating"          ' 201' "$R"; RID=$(echo "$R" | sed -E 's/.*"id":([0-9]+).*/\1/')
t "rating saved on create"      '"rating":3.5,"rating_note":"Good opener"' a GET "concert/?id=$RID"
t "create bad rating"           'half stars' a POST concerts/ '{"artist":"X","date":"2023-05-01","rating":7}'
t "create note without rating"  'Pick a rating' a POST concerts/ '{"artist":"X","date":"2023-05-01","rating_note":"hm"}'
t "create zero stars"           ' 201' a POST concerts/ '{"artist":"Zero Stars","date":"2023-05-01","rating":0}'
t "create unrated"              ' 201' a POST concerts/ '{"artist":"No Rating","date":"2023-05-01"}'
t "delete rated one"            'Concert deleted' a DELETE "concert/?id=$RID"
t "shared bill too long"        'at most 500' a POST concerts/ "{\"artist\":\"X\",\"date\":\"2024-01-01\",\"shared_with\":\"$(printf 'a%.0s' {1..501})\"}"
t "festival create"             ' 201' a POST festivals/ '{"festival":"Osheaga","start_date":"2024-08-02","end_date":"2024-08-04","location":"Montreal"}'
t "festival bad range"          'End date must be' a POST festivals/ '{"festival":"X","start_date":"2024-08-05","end_date":"2024-08-04"}'
FID=$(req a GET festivals/ | sed -E 's/.*"id":([0-9]+).*/\1/')
t "festival get"                '"festival":"Osheaga"' a GET "festival/?id=$FID"
t "festival update"             'Festival updated' a POST "festival/?id=$FID" '{"festival":"Osheaga 2024","start_date":"2024-08-02","end_date":"2024-08-05","location":"Parc Jean-Drapeau, Montreal","cover_img":""}'
t "festival updated"            '"festival":"Osheaga 2024","start_date":"2024-08-02","end_date":"2024-08-05","location":"Parc Jean-Drapeau, Montreal"' a GET "festival/?id=$FID"
t "festival update bad range"   'End date must be' a POST "festival/?id=$FID" '{"festival":"X","start_date":"2024-08-05","end_date":"2024-08-04"}'
t "festival update bad photo"   'http(s) link' a POST "festival/?id=$FID" '{"festival":"X","start_date":"2024-08-05","end_date":"2024-08-05","cover_img":"javascript:alert(1)"}'
# second user must not see or touch the first user's data
t "user 2 signup"               '"status":1' b POST signup/ "{\"username\":\"$V\",\"password\":\"password-two\",\"fname\":\"Bob\",\"lname\":\"B\",\"email\":\"b@example.com\"}"
t "user 2 list empty"           '[] 200' b GET concerts/
t "user 2 can't read"           ' 404' b GET "concert/?id=$CID"
t "user 2 can't update"         ' 404' b POST "concert/?id=$CID" '{"artist":"Hacked","date":"2024-01-01"}'
t "user 2 can't rate"           ' 404' b POST "rating/?id=$CID" '{"rating":0.5}'
t "user 2 can't delete"         ' 404' b DELETE "concert/?id=$CID"
t "user 2 can't read festival"  ' 404' b GET "festival/?id=$FID"
t "user 2 can't edit festival"  ' 404' b POST "festival/?id=$FID" '{"festival":"Hacked","start_date":"2024-01-01","end_date":"2024-01-01"}'
t "user 2 can't delete festival" ' 404' b DELETE "festival/?id=$FID"
t "festival delete"             'Festival deleted' a DELETE "festival/?id=$FID"
t "festival gone"               ' 404' a GET "festival/?id=$FID"
# shared stubs: user 1 adds user 2 to a concert
R=$(req a POST concerts/ '{"artist":"Arkells","date":"2024-06-15","location":"Budweiser Stage, Toronto","rating":4}'); SID=$(echo "$R" | sed -E 's/.*"id":([0-9]+).*/\1/')
t "stub: alone at first"        '"stub_id":null,"members":[{"me":true' a GET "stub/?id=$SID"
# friends: search and invites only work between friends
t "friends: none yet"           '{"friends":[],"incoming":[],"outgoing":[],"emailed":[]} 200' a GET friends/
t "friends: can't invite"       'only add friends' a POST "stub-invite/?id=$SID" "{\"username\":\"$V\"}"
t "friends: unknown username"   "no one with that username" a POST friends/ '{"username":"nobody-here-xyz"}'
t "friends: partial username"   "no one with that username" a POST friends/ "{\"username\":\"${V:0:5}\"}"
t "friends: yourself"           "That's you" a POST friends/ "{\"username\":\"$U\"}"
t "friends: request"            ' 201' a POST friends/ "{\"username\":\"@$V\"}"
t "friends: request twice"      'already asked' a POST friends/ "{\"username\":\"$V\"}"
t "friends: sent shows"         "\"outgoing\":[{\"id\"" a GET friends/
t "friends: still can't invite" 'only add friends' a POST "stub-invite/?id=$SID" "{\"username\":\"$V\"}"
t "friends: they see it"        "\"incoming\":[{\"id\"" b GET friends/
FRQ=$(req b GET friends/ | grep -o '"incoming":\[{"id":[0-9]*' | grep -o '[0-9]*$')
t "friends: sender can't accept" ' 404' a POST "friend-request/?id=$FRQ" '{"action":"accept"}'
t "friends: decline"            'Request declined' b POST "friend-request/?id=$FRQ" '{"action":"decline"}'
t "friends: declined gone"      '{"friends":[],"incoming":[],"outgoing":[],"emailed":[]} 200' a GET friends/
t "friends: ask again"          ' 201' a POST friends/ "{\"username\":\"$V\"}"
FRQ=$(req a GET friends/ | grep -o '"outgoing":\[{"id":[0-9]*' | grep -o '[0-9]*$')
t "friends: they can't cancel"  ' 404' b DELETE "friend-request/?id=$FRQ"
t "friends: cancel"             'Request cancelled' a DELETE "friend-request/?id=$FRQ"
t "friends: they ask"           ' 201' b POST friends/ "{\"username\":\"$U\"}"
t "friends: asking back accepts" 'are now friends' a POST friends/ "{\"username\":\"$V\"}"
t "friends: listed"             "\"friends\":[{\"username\":\"$V\"" a GET friends/
t "friends: listed for them"    "\"friends\":[{\"username\":\"$U\"" b GET friends/
t "friends: already friends"    'already friends' a POST friends/ "{\"username\":\"$V\"}"
t "stub: invite nobody"         "no one with that username" a POST "stub-invite/?id=$SID" '{"username":"nobody-here-xyz"}'
t "stub: invite yourself"       "already on this stub" a POST "stub-invite/?id=$SID" "{\"username\":\"$U\"}"
t "stub: invite friend"         ' 201' a POST "stub-invite/?id=$SID" "{\"username\":\"@$V\"}"
t "stub: invite twice"          'already been invited' a POST "stub-invite/?id=$SID" "{\"username\":\"$V\"}"
t "stub: shows invited"         "\"invited\":[{\"id\"" a GET "stub/?id=$SID"
t "stub: no comments alone"     '"comments":[]' a GET "stub/?id=$SID"
t "stub: friend can't read it"  ' 404' b GET "stub/?id=$SID"
t "stub: friend can't comment"  ' 404' b POST "comments/?id=$SID" '{"body":"hi"}'
t "invites: friend sees it"     '"concert":{"artist":"Arkells"' b GET invites/
t "invites: has it? no"         '"have_it":false' b GET invites/
t "invites: not for user 1"     '[] 200' a GET invites/
IID=$(req b GET invites/ | sed -E 's/^\[\{"id":([0-9]+).*/\1/')
t "invites: user 1 can't answer" ' 404' a POST "invites/?id=$IID" '{"action":"accept"}'
t "invites: bad action"         'accept or decline' b POST "invites/?id=$IID" '{"action":"maybe"}'
t "invites: accept"             '"linked":false' b POST "invites/?id=$IID" '{"action":"accept"}'
t "invites: gone after"         '[] 200' b GET invites/
t "invites: answer twice"       ' 404' b POST "invites/?id=$IID" '{"action":"decline"}'
FCID=$(req b GET concerts/ | grep -o '"id":[0-9]*,"artist":"Arkells"' | sed -E 's/"id":([0-9]+).*/\1/')
t "stub: friend got a copy"     '"artist":"Arkells","shared_with":"","date":"2024-06-15"' b GET "concert/?id=$FCID"
t "stub: friend unrated"        '"rating":null' b GET "concert/?id=$FCID"
t "stub: friends on the tile"   "\"friends\":[{\"username\":\"$V\"" a GET "concert/?id=$SID"
t "stub: and in the list"       "\"friends\":[{\"username\":\"$U\"" b GET concerts/
t "stub: friend rates it"       '"rating":2.5' b POST "rating/?id=$FCID" '{"rating":2.5,"note":"too loud"}'
t "stub: see friend's rating"   '"rating":2.5,"rating_note":"too loud"' a GET "stub/?id=$SID"
req b POST "rating/?id=$FCID" '{"rating":2.5,"note":"too loud","favourite_song":"Leather Jacket"}' >/dev/null
t "stub: and their favourite song" '"rating_hidden":false,"favourite_song":"Leather Jacket"' a GET "stub/?id=$SID"
t "comments: post"              ' 201' a POST "comments/?id=$SID" '{"body":"  What a night  "}'
t "comments: empty"             'needs some text' b POST "comments/?id=$FCID" '{"body":"   "}'
t "comments: too long"          'needs some text' b POST "comments/?id=$FCID" "{\"body\":\"$(printf 'a%.0s' {1..2001})\"}"
t "comments: friend replies"    ' 201' b POST "comments/?id=$FCID" '{"body":"Agreed!"}'
t "comments: both see them"     '"body":"What a night"' b GET "stub/?id=$FCID"
t "comments: in order, mine"    '"body":"Agreed!","created_at":' a GET "stub/?id=$SID"
CMID=$(req a GET "stub/?id=$SID" | grep -o '"comments":\[{"id":[0-9]*' | grep -o '[0-9]*$')
t "comments: can't delete others" ' 404' b DELETE "comments/?id=$CMID"
t "comments: delete mine"       'Comment deleted' a DELETE "comments/?id=$CMID"
RID2=$(req a POST concerts/ '{"artist":"Solo Show","date":"2024-01-05"}' | sed -E 's/.*"id":([0-9]+).*/\1/')
t "comments: unshared concert"  'Add the friends you went with first' a POST "comments/?id=$RID2" '{"body":"x"}'
# inviting someone who already has the show links their copy
LC=$(req b POST concerts/ '{"artist":"metric","date":"2024-07-01","location":"Massey Hall"}' | sed -E 's/.*"id":([0-9]+).*/\1/')
MC=$(req a POST concerts/ '{"artist":"Metric","date":"2024-07-01","location":"Massey Hall, Toronto"}' | sed -E 's/.*"id":([0-9]+).*/\1/')
t "invite: friend has it"       ' 201' a POST "stub-invite/?id=$MC" "{\"username\":\"$V\"}"
t "invites: has it? yes"        '"have_it":true' b GET invites/
IID2=$(req b GET invites/ | sed -E 's/^\[\{"id":([0-9]+).*/\1/')
t "invites: accept links"       '"linked":true' b POST "invites/?id=$IID2" '{"action":"accept"}'
check "invites: no duplicate"   '1' "$(req b GET concerts/ | grep -oi '"artist":"metric"' | wc -l | tr -d ' ')"
t "invite: linked copy kept"    '"artist":"metric"' b GET "concert/?id=$LC"
t "invite: linked on stub"      "\"friends\":[{\"username\":\"$U\"" b GET "concert/?id=$LC"
# decline, cancel
t "invite again after accept"   "already on this stub" a POST "stub-invite/?id=$MC" "{\"username\":\"$V\"}"
NC=$(req a POST concerts/ '{"artist":"Muse","date":"2025-02-02"}' | sed -E 's/.*"id":([0-9]+).*/\1/')
R=$(req a POST "stub-invite/?id=$NC" "{\"username\":\"$V\"}"); NIID=$(echo "$R" | sed -E 's/.*"id":([0-9]+).*/\1/')
t "invite: friend can't cancel" ' 404' b DELETE "stub-invite/?id=$NIID"
t "invite: cancel"              'Invite cancelled' a DELETE "stub-invite/?id=$NIID"
t "invites: cancelled gone"     '[] 200' b GET invites/
t "invite: re-invite"           ' 201' a POST "stub-invite/?id=$NC" "{\"username\":\"$V\"}"
NIID=$(req b GET invites/ | sed -E 's/^\[\{"id":([0-9]+).*/\1/')
t "invites: decline"            'Invite declined' b POST "invites/?id=$NIID" '{"action":"decline"}'
t "invites: declined gone"      '[] 200' b GET invites/
# unfriending takes back unanswered invites to shows, and search stops finding them
UC=$(req a POST concerts/ '{"artist":"Unfriend Test","date":"2024-03-03"}' | sed -E 's/.*"id":([0-9]+).*/\1/')
t "unfriend: invite first"      ' 201' a POST "stub-invite/?id=$UC" "{\"username\":\"$V\"}"
t "unfriend: not a friend"      ' 404' a DELETE "friends/?username=nobody-here-xyz"
t "unfriend"                    'Friend removed' b DELETE "friends/?username=$U"
t "unfriend: invite gone"       '[] 200' b GET invites/
t "unfriend: can't invite"      'only add friends' a POST "stub-invite/?id=$UC" "{\"username\":\"$V\"}"
t "unfriend: shared show stays" "\"friends\":[{\"username\":\"$U\"" b GET "concert/?id=$FCID"
t "befriend again"              ' 201' a POST friends/ "{\"username\":\"$V\"}"
t "befriend again: accept"      'now friends' b POST friends/ "{\"username\":\"$U\"}"
# feed: friends' rated shows, newest rating first, and comments on a rating
newid() { sed -E 's/.*"id":([0-9]+).*/\1/'; }
FEA=$(req b POST concerts/ '{"artist":"Feed Band","date":"2022-01-01","rating":3.5,"rating_note":"So loud"}' | newid)
FUN=$(req b POST concerts/ '{"artist":"Feed Unrated","date":"2022-01-02"}' | newid)
t "feed: newest rating first"   "{\"posts\":[{\"id\":$FEA,\"artist\":\"Feed Band\"" a GET feed/
t "feed: rating and note"       '"rating":3.5,"rating_note":"So loud","favourite_song":"","rated_at":"20' a GET feed/
t "feed: who rated it"          "\"by\":{\"username\":\"$V\",\"fname\":\"Bob\",\"lname\":\"B\",\"photo\":\"\",\"me\":false}" a GET feed/
check "feed: unrated left out"  '0' "$(req a GET feed/ | grep -c 'Feed Unrated')"
check "feed: not your own"      '0' "$(req a GET feed/ | grep -c '"me":true')"
t "feed: yours"                 "\"by\":{\"username\":\"$U\"" a GET "feed/?who=me"
check "feed: yours only"        '0' "$(req a GET 'feed/?who=me' | grep -c "\"username\":\"$V\",\"fname\":\"Bob\",\"lname\":\"B\",\"me\"")"
t "feed: shared show rated"     'Rating saved' b POST "rating/?id=$FCID" '{"rating":4.5,"note":"Encore!"}'
t "feed: you were there"        "\"id\":$FCID,\"artist\":\"Arkells\"" a GET feed/
check "feed: flagged"           '"you_were_there":true' "$(req a GET feed/ | grep -o "\"id\":$FCID,.*" | head -c 600)"
t "feed: comment"               ' 201' a POST "rating-comments/?id=$FEA" '{"body":"Wish I was there"}'
t "feed: count in feed"         '"comment_count":1' a GET feed/
check "feed: no comments in feed" '0' "$(req a GET feed/ | grep -c 'Wish I was there')"
t "post: with its comments"     "{\"post\":{\"id\":$FEA,\"artist\":\"Feed Band\"" a GET "feed/?id=$FEA"
t "post: the conversation"      '"comments":[{"id":' a GET "feed/?id=$FEA"
t "post: owner sees it"         '"body":"Wish I was there","created_at"' b GET "feed/?id=$FEA"
t "post: yours flagged"         '"me":true' b GET "feed/?id=$FEA"
t "post: unrated"               ' 404' a GET "feed/?id=$FUN"
t "post: bad id"                ' 400' a GET "feed/?id=abc"
t "feed: owner sees it"         '"mine":false,"can_delete":true' b GET "rating-comments/?id=$FEA"
t "feed: commenter can delete"  '"mine":true,"can_delete":true' a GET "rating-comments/?id=$FEA"
t "feed: empty comment"         ' 422' a POST "rating-comments/?id=$FEA" '{"body":"   "}'
t "feed: unrated can't"         ' 404' a POST "rating-comments/?id=$FUN" '{"body":"hi"}'
t "feed: stranger signup"       '"status":1' c POST signup/ "{\"username\":\"$W\",\"password\":\"password-three\",\"fname\":\"Cy\",\"lname\":\"C\",\"email\":\"c@example.com\"}"
t "feed: stranger sees nothing" '{"posts":[],"next":null} 200' c GET feed/
t "feed: stranger can't read"   ' 404' c GET "rating-comments/?id=$FEA"
t "post: stranger can open"     '"can_comment":false,"comment_count":0},"comments":[]}' c GET "feed/?id=$FEA"
t "post: no username for them"  '"by":{"username":"","fname":"Bob"' c GET "feed/?id=$FEA"
t "feed: stranger can't post"   ' 404' c POST "rating-comments/?id=$FEA" '{"body":"hi"}'
RC=$(req a GET "rating-comments/?id=$FEA" | grep -o '"comments":\[{"id":[0-9]*' | grep -o '[0-9]*$')
t "feed: stranger can't delete" ' 404' c DELETE "rating-comments/?id=$RC"
t "feed: owner deletes"         '"comments":[]' b DELETE "rating-comments/?id=$RC"
t "feed: own comment again"     ' 201' a POST "rating-comments/?id=$FEA" '{"body":"Second try"}'
RC=$(req a GET "rating-comments/?id=$FEA" | grep -o '"comments":\[{"id":[0-9]*' | grep -o '[0-9]*$')
t "feed: commenter deletes"     '"comments":[]' a DELETE "rating-comments/?id=$RC"
ratedat() { mysql_cli "$DB_NAME" -N -e "SELECT rated_at FROM concerts WHERE id = $1"; }
mysql_cli "$DB_NAME" -e "UPDATE concerts SET rated_at = rated_at - INTERVAL 1 DAY WHERE id = $FEA"
BEFORE=$(ratedat "$FEA")
req b POST "rating/?id=$FEA" '{"rating":3.5,"note":"So loud"}' >/dev/null
check "feed: same rating keeps place" "$BEFORE" "$(ratedat "$FEA")"
req b POST "rating/?id=$FEA" '{"rating":4,"note":"So loud"}' >/dev/null
check "feed: new rating moves up"     '1' "$(mysql_cli "$DB_NAME" -N -e "SELECT rated_at > '$BEFORE' FROM concerts WHERE id = $FEA")"
for i in $(seq 1 21); do req b POST concerts/ "{\"artist\":\"Page $i\",\"date\":\"2021-01-01\",\"rating\":3}" >/dev/null; done
NEXT=$(req a GET feed/ | grep -o '"next":"[^"]*"' | cut -d'"' -f4)
check "feed: pages of 20"       '20' "$(req a GET feed/ | grep -o '"by":' | wc -l | tr -d ' ')"
check "feed: next page cursor"  '|' "$NEXT"
# profiles: a friend's rated shows and the numbers from them; unrated shows and strangers' profiles stay closed
t "profile: who"                "{\"person\":{\"username\":\"$V\",\"fname\":\"Bob\",\"lname\":\"B\",\"photo\":\"\",\"me\":false,\"since\":\"20" a GET "profile/?username=$V"
check "profile: stats add up"   "$(mysql_cli "$DB_NAME" -N -e "SELECT CONCAT('\"shows\":', COUNT(*), ',\"rated\":', COUNT(rating), ',\"artists\":', COUNT(DISTINCT artist)) FROM concerts WHERE (rating IS NOT NULL OR date < CURDATE()) AND user_id = (SELECT id FROM users WHERE username = '$V')")" "$(req a GET "profile/?username=$V")"
t "profile: unrated too"        "\"id\":$FUN,\"artist\":\"Feed Unrated\",\"shared_with\":\"\",\"date\":\"2022-01-02\",\"location\":\"\",\"cover_img\":\"\",\"rating\":null" a GET "profile/?username=$V"
UPC=$(req b POST concerts/ '{"artist":"Feed Upcoming","date":"2099-01-02"}' | newid)
check "profile: upcoming never"  '0' "$(req a GET "profile/?username=$V" | grep -c 'Feed Upcoming')"
t "profile: search, upcoming neither" '{"found":{"count":0' a GET "profile/?username=$V&q=feed%20upcoming"
check "profile: unrated still not in the feed" '0' "$({ req a GET feed/; req a GET 'feed/?who=everyone'; req a GET 'band/?name=Feed+Unrated'; } | grep -c "\"id\":$FUN,")"
t "profile: latest show first"  "\"posts\":[{\"id\":$(mysql_cli "$DB_NAME" -N -e "SELECT id FROM concerts WHERE (rating IS NOT NULL OR date < CURDATE()) AND user_id = (SELECT id FROM users WHERE username = '$V') ORDER BY date DESC, id DESC LIMIT 1")," a GET "profile/?username=$V"
check "profile: together, your id" "\"together\":[{\"id\":" "$(req a GET "profile/?username=$V")"
check "profile: together is yours" '1' "$(mysql_cli "$DB_NAME" -N -e "SELECT COUNT(*) FROM concerts WHERE id = $(req a GET "profile/?username=$V" | grep -o '"together":\[{"id":[0-9]*' | grep -o '[0-9]*$') AND user_id = (SELECT id FROM users WHERE username = '$U')")"
PNEXT=$(req a GET "profile/?username=$V" | grep -o '"next":"[^"]*"' | cut -d'"' -f4 | sed 's/ /%20/g; s/|/%7C/g')
check "profile: next page"      '{"posts":[{"id":' "$(req a GET "profile/?username=$V&before=$PNEXT")"
check "profile: every show once" "$(mysql_cli "$DB_NAME" -N -e "SELECT COUNT(*) FROM concerts WHERE (rating IS NOT NULL OR date < CURDATE()) AND user_id = (SELECT id FROM users WHERE username = '$V')")" "$({ req a GET "profile/?username=$V"; req a GET "profile/?username=$V&before=$PNEXT"; } | grep -o '"id":[0-9]*,"artist":"[^"]*","shared_with"' | sort -u | wc -l | tr -d ' ')"
t "profile: bad cursor"         ' 422' a GET "profile/?username=$V&before=x"
t "profile: your own"           '"me":true,"since":null' a GET "profile/?username=$U"
t "profile: stranger"           ' 404' c GET "profile/?username=$V"
t "profile: nobody looks the same" 'You can only see the profiles of your friends.' c GET "profile/?username=nobody000"
t "profile: search"             '{"found":{"count":1,"rated":1,"average":4},"posts":[{"id":'"$FEA" a GET "profile/?username=$V&q=feed%20b"
t "profile: search, unrated"     '{"found":{"count":1,"rated":0,"average":null},"posts":[{"id":'"$FUN" a GET "profile/?username=$V&q=feed%20unrated"
# who can see a stub: everyone (as it starts), friends, or only you
VBAND="Vis Band"; VA=$(req b POST concerts/ "{\"artist\":\"$VBAND\",\"date\":\"2023-03-03\",\"rating\":2,\"rating_note\":\"Vis note\"}" | newid)
VC=$(req c POST concerts/ "{\"artist\":\"$VBAND\",\"date\":\"2023-03-03\"}" | newid); req a POST concerts/ "{\"artist\":\"$VBAND\",\"date\":\"2023-03-04\"}" >/dev/null
sees() { # jar → where they see it: feed, everyone, post, band reviews, band friends, profile, search average, comments
  local o=""; local n="\"id\":$VA,"
  [[ "$(req $1 GET feed/)" == *"$n"* ]] && o+="F"; [[ "$(req $1 GET 'feed/?who=everyone')" == *"$n"* ]] && o+="E"
  [[ "$(req $1 GET "feed/?id=$VA")" == *"Vis note"* ]] && o+="P"
  local band; band=$(req $1 GET "band/?name=Vis+Band"); [[ "${band##*\"next\":}" != "$band" && "${band#*\"friends\":}" == *"},\"posts\":[{$n"* ]] && o+="R"
  [[ "${band#*\"friends\":}" == *"\"count\":1,\"posts\":[{$n"* ]] && o+="B"; [[ "$band" == *'"average":2,"count":1,"people"'* ]] && o+="A"
  [[ "$(req $1 GET "profile/?username=$V&q=vis")" == *"$n"* ]] && o+="S"; [[ "$(req $1 GET 'bands/?q=vis%20band')" == *'"average":2'* ]] && o+="Q"
  [[ "$(req $1 GET "rating-comments/?id=$VA")" == *'"comments"'* ]] && o+="C"; echo "[$o]"
}
t "visibility: starts public"    '"visibility":"public"' b GET "concert/?id=$VA"
check "visibility: public, friend" '[FEPRBASQC]' "$(sees a)"
check "visibility: public, stranger" '[EPRAQ]' "$(sees c)"
t "visibility: friends only"     '"visibility":"friends"' b POST "concert/visibility/?id=$VA" '{"visibility":"friends"}'
check "visibility: friends, friend" '[FPBSC]' "$(sees a)"
check "visibility: friends, stranger" '[]' "$(sees c)"
t "visibility: only me"          '"visibility":"private"' b POST "concert/visibility/?id=$VA" '{"visibility":"private"}'
check "visibility: private, friend" '[]' "$(sees a)"
check "visibility: private, stranger" '[]' "$(sees c)"
t "visibility: still yours"      "\"id\":$VA," b GET concerts/
t "visibility: marked in your feed" '"visibility":"private"' b GET "feed/?who=me"
check "visibility: not on your profile" '0' "$(req b GET "profile/?username=$V" | grep -c "$VBAND")"
t "visibility: nonsense"         ' 422' b POST "concert/visibility/?id=$VA" '{"visibility":"some"}'
t "visibility: not yours"        ' 404' a POST "concert/visibility/?id=$VA" '{"visibility":"public"}'
VP=$(req b POST concerts/ "{\"artist\":\"Vis New\",\"date\":\"2023-03-05\",\"rating\":5,\"visibility\":\"private\"}" | newid)
t "visibility: set when adding"  '"visibility":"private"' b GET "concert/?id=$VP"
t "visibility: post stays shut"  ' 404' a GET "feed/?id=$VP"
t "visibility: not only me with friends on it" ' 409' b POST "concert/visibility/?id=$FCID" '{"visibility":"private"}'
t "visibility: nothing changed"  '"visibility":"public"' b GET "concert/?id=$FCID"
t "visibility: friends only is fine" '"visibility":"friends"' b POST "concert/visibility/?id=$FCID" '{"visibility":"friends"}'
# someone on the stub who isn't your friend sees you there, but not a friends-only rating
mysql_cli "$DB_NAME" -e "UPDATE concerts SET stub_id = (SELECT stub_id FROM (SELECT stub_id FROM concerts WHERE id = $FCID) s) WHERE id = $VC"
t "visibility: non-friend sees you" "\"username\":\"$V\"" c GET "stub/?id=$VC"
check "visibility: but not the rating" '1 0' "$(req c GET "stub/?id=$VC" | grep -c '"rating":null,"rating_note":"","rating_hidden":true') $(req c GET "stub/?id=$VC" | grep -c 'Encore!')"
mysql_cli "$DB_NAME" -e "UPDATE concerts SET stub_id = NULL WHERE id = $VC"
t "visibility: stub says shared" '"shared":true' b GET "stub/?id=$FCID"
t "visibility: stub says not"    '"shared":false' b GET "stub/?id=$VP"
t "visibility: no adding to only me" ' 409' b POST "stub-invite/?id=$VP" "{\"username\":\"$U\"}"
t "visibility: nor by email"     ' 409' b POST email-invite/ "{\"email\":\"vis@example.com\",\"concert_id\":$VP}"
t "visibility: nor by link"      ' 409' b POST invite-link/ "{\"concert_id\":$VP}"
req b POST "concert/visibility/?id=$VP" '{"visibility":"friends"}' >/dev/null
VI=$(req b POST "stub-invite/?id=$VP" "{\"username\":\"$U\"}" | newid)
t "visibility: invite waiting counts" ' 409' b POST "concert/visibility/?id=$VP" '{"visibility":"private"}'
req b DELETE "stub-invite/?id=$VI" >/dev/null
t "visibility: taken back, fine" '"visibility":"private"' b POST "concert/visibility/?id=$VP" '{"visibility":"private"}'
req b POST "concert/visibility/?id=$VP" '{"visibility":"friends"}' >/dev/null
VM=$(req a POST concerts/ '{"artist":"Vis New","date":"2023-03-05","visibility":"private"}' | newid)
VI=$(req b POST "stub-invite/?id=$VP" "{\"username\":\"$U\"}" | newid)
t "visibility: invite warns"     '"opens_yours":true' a GET invites/
t "visibility: accepted"         "\"concert_id\":$VM,\"linked\":true" a POST "invites/?id=$VI" '{"action":"accept"}'
t "visibility: now friends only" '"visibility":"friends"' a GET "concert/?id=$VM"
t "visibility: friends there see the rating" '"rating":5,"rating_note":"","rating_hidden":false' a GET "stub/?id=$VM"
req a DELETE "concert/?id=$VM" >/dev/null
req b POST "concert/visibility/?id=$FCID" '{"visibility":"public"}' >/dev/null; req b DELETE "concert/?id=$VA" >/dev/null; req b DELETE "concert/?id=$VP" >/dev/null
t "privacy: yes or no"           ' 422' b POST account/privacy/ '{"hide_unrated":"maybe"}'
t "privacy: needs login"         ' 401' z POST account/privacy/ '{"hide_unrated":true}'
t "privacy: new accounts aren't asked" '"ask_unrated":false' b GET me/
mysql_cli "$DB_NAME" -e "UPDATE users SET hide_unrated = NULL WHERE username = '$V'"
t "privacy: older ones are"      '"ask_unrated":true' b GET me/
t "privacy: hidden"              '"hide_unrated":true' b POST account/privacy/ '{"hide_unrated":true}'
t "privacy: told"                '"ask_unrated":false' b GET me/
t "privacy: on the account page" '"hide_unrated":true' b GET account/
check "privacy: gone from the profile" '0' "$(req a GET "profile/?username=$V" | grep -c 'Feed Unrated')"
t "privacy: and from search"     '{"found":{"count":0,"rated":0' a GET "profile/?username=$V&q=feed%20unrated"
check "privacy: and the numbers" "\"shows\":$(mysql_cli "$DB_NAME" -N -e "SELECT COUNT(*) FROM concerts WHERE rating IS NOT NULL AND user_id = (SELECT id FROM users WHERE username = '$V')")," "$(req a GET "profile/?username=$V")"
t "privacy: shown again"         '"hide_unrated":false' b POST account/privacy/ '{"hide_unrated":false}'
req b DELETE "concert/?id=$UPC" >/dev/null
# shows from one festival as one, for those who ask
SF=$(req b POST festivals/ '{"festival":"Stack Fest","start_date":"2019-07-01","end_date":"2019-07-03","location":"Zzcity"}' | newid)
req b POST "festival/sets/?id=$SF" '{"add":[{"artist":"Stack One","date":"2019-07-01"},{"artist":"Stack Two","date":"2019-07-02"},{"artist":"Stack Three","date":"2019-07-02"},{"artist":"Stack Secret","date":"2019-07-03"}]}' >/dev/null
sid() { mysql_cli "$DB_NAME" -N -e "SELECT id FROM concerts WHERE festival_id = $SF AND artist = '$1'"; }
req b POST "rating/?id=$(sid 'Stack Two')" '{"rating":5}' >/dev/null; req b POST "concert/visibility/?id=$(sid 'Stack Secret')" '{"visibility":"private"}' >/dev/null
allof() { local n="" p; while p=$(req a GET "profile/?username=$V$1&before=$n"); [ -z "$n" ] && p=$(req a GET "profile/?username=$V$1"); echo "$p"; n=$(grep -o '"next":"[^"]*"' <<< "$p" | cut -d'"' -f4 | sed 's/ /%20/g; s/|/%7C/g'); [ -n "$n" ]; do :; done; }
P=$(allof '&stacks=1')
check "stacks: one for the festival"  '1' "$(grep -o '"artist":"Stack [A-Z]' <<< "$P" | wc -l | tr -d ' ')"
check "stacks: says what's in it"     "\"stack\":{\"festival_id\":$SF,\"name\":\"Stack Fest\",\"count\":3,\"names\":[\"Stack Two\",\"Stack One\"],\"start\":\"2019-07-01\",\"end\":\"2019-07-02\"" "$P"
check "stacks: not the private one"   '0' "$({ echo "$P"; allof "&festival=$SF"; } | grep -c 'Stack Secret' || true)"
check "stacks: all of its shows"      '3' "$(allof "&festival=$SF" | grep -o '"artist":"Stack [A-Z]' | wc -l | tr -d ' ')"
check "stacks: other shows stay"      "$(mysql_cli "$DB_NAME" -N -e "SELECT COUNT(*) - 2 FROM concerts WHERE visibility <> 'private' AND (rating IS NOT NULL OR date < CURDATE()) AND user_id = (SELECT id FROM users WHERE username = '$V')")" "$(grep -o '"id":[0-9]*,"artist":"[^"]*","shared_with"' <<< "$P" | sort -u | wc -l | tr -d ' ')"
check "stacks: only if asked"         '3' "$(allof '' | grep -o '"artist":"Stack [A-Z]' | wc -l | tr -d ' ')"
t "stacks: search finds each"         '{"found":{"count":3,' a GET "profile/?username=$V&q=stack&stacks=1"
t "stacks: not for strangers"         ' 404' c GET "profile/?username=$V&festival=$SF"
t "stacks: only theirs"               '{"posts":[],"next":null}' a GET "profile/?username=$U&festival=$SF"
for n in 'Stack One' 'Stack Two' 'Stack Three' 'Stack Secret'; do req b DELETE "concert/?id=$(sid "$n")" >/dev/null; done; req b DELETE "festival/?id=$SF" >/dev/null
t "profile: search is not a pattern" '{"found":{"count":0' a GET "profile/?username=$V&q=%25"
check "profile: search pages"   '{"count":21,"rated":21,"average":3}' "$(req a GET "profile/?username=$V&q=page")"
t "profile: search, stranger"   ' 404' c GET "profile/?username=$V&q=feed"
t "band: from your friends"     '"friends":{"average":4,"count":1,"posts":[{"id":'"$FEA" a GET "band/?name=Feed+Band"
t "band: not your own"          '"friends":{"average":null,"count":0,"posts":[],"next":null}' b GET "band/?name=Feed+Band"
t "band: no friends"            '"friends":{"average":null,"count":0,"posts":[],"next":null}' c GET "band/?name=Feed+Band"
t "profile: logged out"         ' 401' z GET "profile/?username=$V"
t "feed: next page"             '"artist":"Page 1"' a GET "feed/?before=$(echo "$NEXT" | sed 's/ /%20/; s/|/%7C/')"
check "feed: no repeats"        '0' "$( { req a GET feed/; req a GET "feed/?before=$(echo "$NEXT" | sed 's/ /%20/; s/|/%7C/')"; } | grep -o '"id":[0-9]*,"artist"' | sort | uniq -d | wc -l | tr -d ' ')"
t "feed: bad cursor"            ' 422' a GET "feed/?before=nope"
req a POST "rating-comments/?id=$FEA" '{"body":"Going away"}' >/dev/null
t "feed: cleared rating hidden" 'Rating cleared' b POST "rating/?id=$FEA" '{"rating":null}'
check "feed: gone from feed"    '0' "$(req a GET feed/ | grep -c 'Feed Band')"
t "feed: delete rated show"     'Concert deleted' b DELETE "concert/?id=$FEA"
check "feed: its comments gone" '0' "$(mysql_cli "$DB_NAME" -N -e "SELECT COUNT(*) FROM rating_comments WHERE concert_id = $FEA")"
t "feed: needs login"           ' 401' z GET feed/
# leaving: deleting your copy takes you off; the last one off clears the comments
t "leave: friend deletes"       'Concert deleted' b DELETE "concert/?id=$FCID"
t "leave: friend gone"          '"friends":[]' a GET "concert/?id=$SID"
t "leave: comments stay"        '"body":"Agreed!"' a GET "stub/?id=$SID"
LEFT=$(mysql_cli "$DB_NAME" -N -e "SELECT stub_id FROM concerts WHERE id = $SID")
t "leave: last one"             'Concert deleted' a DELETE "concert/?id=$SID"
check "leave: comments removed"  '0' "$(mysql_cli "$DB_NAME" -N -e "SELECT COUNT(*) FROM stub_comments WHERE stub_id = $LEFT")"
t "user 1 data intact"          '"artist":"Muse"' a GET "concert/?id=$CID"
t "user 1 rating intact"        '"rating":5,' a GET "concert/?id=$CID"
t "rating clear"                'Rating cleared' a POST "rating/?id=$CID" '{"rating":null}'
t "rating cleared"              '"rating":null,"rating_note":""' a GET "concert/?id=$CID"
t "logout"                      'Logged out' a POST logout/
t "me after logout = 401"       ' 401' a GET me/
t "data needs login"            ' 401' a GET concerts/
t "login wrong password"        'Incorrect username or password' a POST login/ "{\"username\":\"$U\",\"password\":\"wrong-pass\"}"
t "login unknown user"          'Incorrect username or password' a POST login/ '{"username":"nobody000","password":"whatever1"}'
t "login ok"                    '"fname":"Anne-Marie"' a POST login/ "{\"username\":\"$U\",\"password\":\"p@ss word!\"}"
t "setlist lookup"              '"songs":' a GET "setlist/?artist=Muse&date=2023-02-25"
t "setlist bad date"            ' 400' a GET "setlist/?artist=Muse&date=25-02-2023"
t "artist image"                '"url":' a GET "artist-image/?artist=Muse"
t "import: not a link"            ' 422' a POST import-link/ '{"text":"Muse at the Rogers Centre"}'
t "import: other site"            'Ticketmaster event link' a POST import-link/ '{"text":"https://www.google.com/event/ABC123"}'
t "import: needs login"           ' 401' z POST import-link/ '{"text":"https://www.ticketmaster.com/muse-new-york-new-york-02-25-2023/event/3B005D6AA1A2B5E7"}'
t "import: US link date (M-D-Y)"  '"date":"2023-02-25"' a POST import-link/ '{"text":"https://www.ticketmaster.com/muse-new-york-new-york-02-25-2023/event/3B005D6AA1A2B5E7"}'
t "import: UK link date (D-M-Y)"  '"date":"2027-06-16"' a POST import-link/ '{"text":"https://www.ticketmaster.co.uk/shania-twain-the-places-ill-go-scarborough-16-06-2027/event/35006536D1E99CB6"}'
t "import: link inside share text" '"match":"link"' a POST import-link/ '{"text":"Check out Taylor Swift on Ticketmaster! https://www.ticketmaster.ca/taylor-swift-the-eras-tour-toronto-ontario-11-14-2024/event/10006063C8A84A1D?irgwc=1."}'
if grep -Eq '^ticketmaster_key=.+' "$CROWDNOTE_CONFIG"; then # these need the Ticketmaster API
  t "artist image: real artist, not a tribute" '"url":"https:\/\/s1.ticketm.net\/dam\/a\/' a GET "artist-image/?artist=Coldplay"
  t "artist image: \"the\" and case ignored"  '"url":"https:' a GET "artist-image/?artist=the%20tragically%20hip"
  t "artist image: none rather than wrong"  '{"url":null}' a GET "artist-image/?artist=Zzqxv%20Nonexistent%20Band"
  t "import: past show artist"    '"artist":"Taylor Swift","date":"2024-11-14","location":"Toronto, Ontario"' a POST import-link/ '{"text":"https://www.ticketmaster.ca/taylor-swift-the-eras-tour-toronto-ontario-11-14-2024/event/10006063C8A84A1D"}'
  req a POST concerts/ '{"artist":"Muse","date":"2023-02-25"}' >/dev/null
  t "import: already added"       '"duplicate":true' a POST import-link/ '{"text":"https://www.ticketmaster.com/muse-new-york-new-york-02-25-2023/event/3B005D6AA1A2B5E7"}'
fi
t "orders: needs login"            ' 401' z POST import-orders/ '{"events":[{"title":"MUSE","date":"2023-03-15","venue":"Centre Bell"}]}'
t "orders: empty list"             ' 422' a POST import-orders/ '{"events":[]}'
t "orders: bad date"               ' 422' a POST import-orders/ '{"events":[{"title":"MUSE","date":"2023-15-03","venue":"Centre Bell"}]}'
t "orders: too many"               'between 1 and 10' a POST import-orders/ "{\"events\":[$(printf '{"title":"X","date":"2023-01-01"},%.0s' {1..10}){\"title\":\"X\",\"date\":\"2023-01-01\"}]}"
t "orders: sport detected"         '"kind":"sport"' a POST import-orders/ '{"events":[{"title":"OTTAWA SENATORS VS. SAN JOSE SHARKS","date":"2022-12-03","venue":"Canadian Tire Centre"}]}'
t "orders: sport, team at team"    '"kind":"sport"' a POST import-orders/ '{"events":[{"title":"Toronto Raptors at Boston Celtics","date":"2022-12-03","venue":""}]}'
R=$(req a POST import-orders/ '{"events":[{"title":"PANIC! AT THE DISCO","date":"2022-09-13","venue":""},{"title":"METRIC AT MASSEY HALL","date":"2022-09-14","venue":""},{"title":"BILLY JOEL AT ROGERS CENTRE","date":"2022-09-15","venue":""}]}')
check "orders: shows with at aren't sport" '0' "$(grep -c '"kind":"sport"' <<<"$R" || true)"
t "orders: festival pass days"     '"end_date":"2026-08-02"' a POST import-orders/ '{"events":[{"title":"OSHEAGA 2026 - 3-JOURS","date":"2026-07-31","venue":"Parc Jean Drapeau"}]}'
if grep -Eq '^ticketmaster_key=.+' "$CROWDNOTE_CONFIG"; then
  t "orders: concert + city"       '"kind":"concert","name":"Muse","date":"2023-03-15","end_date":"2023-03-15","location":"Centre Bell, Montreal"' a POST import-orders/ '{"events":[{"title":"MUSE: WILL OF THE PEOPLE TOUR","date":"2023-03-15","venue":"Centre Bell"}]}'
  MLOG='{"events":[{"title":"MEGADETH AND LAMB OF GOD","date":"2022-05-17","venue":"Place Bell"}]}'
  t "orders: co-headliner 1 of 2"  '"name":"Megadeth","date":"2022-05-17"' a POST import-orders/ "$MLOG"
  t "orders: co-headliner 2 of 2"  '"shared_with":["Megadeth"]' a POST import-orders/ "$MLOG"
  t "orders: X presents Y, 3 acts" '"name":"Bush"' a POST import-orders/ '{"events":[{"title":"KROCK PRESENTS ALICE IN CHAINS X BREAKING BENJAMIN + BUSH","date":"2022-08-13","venue":""}]}'
  t "orders: 3 acts shared_with"   '"shared_with":["Breaking Benjamin","Bush"]' a POST import-orders/ '{"events":[{"title":"KROCK PRESENTS ALICE IN CHAINS X BREAKING BENJAMIN + BUSH","date":"2022-08-13","venue":""}]}'
  t "orders: band with + not split" '"shared_with":[]' a POST import-orders/ '{"events":[{"title":"FLORENCE + THE MACHINE: DANCE FEVER TOUR","date":"2022-09-13","venue":""}]}'
  STUB='{"events":[{"title":"Osheaga Music and Arts Festival with Twenty One Pilots, Tate McRae, Lorde and many more - 3 Day Pass (July 31 - August 2, 2026)","date":"2026-07-31","venue":"Parc Jean-Drapeau","city":"Montreal"}]}'
  t "orders: StubHub festival"     '"kind":"festival","name":"OSHEAGA 2026","date":"2026-07-31","end_date":"2026-08-02","location":"Parc Jean-Drapeau, Montreal"' a POST import-orders/ "$STUB"
  t "orders: StubHub city kept"    '"location":"MTELUS, Montreal"' a POST import-orders/ '{"events":[{"title":"Blue October","date":"2026-11-01","venue":"MTELUS","city":"Montreal"}]}'
  req a POST festivals/ '{"festival":"Osheaga 2026","start_date":"2026-07-31","end_date":"2026-08-02","location":"Montreal"}' >/dev/null
  t "orders: festival dup by name" '"duplicate":true' a POST import-orders/ "$STUB"
  t "orders: already added"        '"duplicate":true' a POST import-orders/ '{"events":[{"title":"MUSE","date":"2023-02-25","venue":""}]}'
fi
# Spotify, Google and Apple, against scripts/mock-providers.php (a second API server whose config points at it)
SPOTIFY_MOCK=8789; SPOTIFY_API=8790; M="http://127.0.0.1:$SPOTIFY_MOCK"
openssl ecparam -name prime256v1 -genkey -noout -out "$D/apple.p8" 2>/dev/null
openssl ec -in "$D/apple.p8" -pubout -out "$D/apple.pub" 2>/dev/null
MOCK_APPLE_PUBLIC_KEY="$D/apple.pub" "$PHP" -S "127.0.0.1:$SPOTIFY_MOCK" "$ROOT/scripts/mock-providers.php" >> "$ROOT/.dev/api.log" 2>&1 & BG_PIDS+=($!)
SPOTIFY_CONFIG="$D/spotify.cnf"
{ cat "$CROWDNOTE_CONFIG"; printf '\n[crowdnote]\nspotify_client_id=test-client\nspotify_client_secret=test-secret\nspotify_accounts_url=%s\nspotify_api_url=%s/v1\n' "$M" "$M"
  printf 'google_client_id=google-test-client\ngoogle_client_secret=google-test-secret\ngoogle_auth_url=%s/google/auth\ngoogle_token_url=%s/google/token\ngoogle_issuer=%s/google\n' "$M" "$M" "$M"
  printf 'apple_client_id=com.example.crowdnote\napple_app_id=com.example.crowdnote.app\napple_team_id=TEAMID1234\napple_key_id=KEY123\napple_private_key_file=%s\napple_auth_url=%s/apple/auth\napple_token_url=%s/apple/token\napple_issuer=%s/apple\n' "$D/apple.p8" "$M" "$M" "$M"; } > "$SPOTIFY_CONFIG"
MAIN_CONFIG="$CROWDNOTE_CONFIG"; export CROWDNOTE_CONFIG="$SPOTIFY_CONFIG"; start_api "$SPOTIFY_API"; export CROWDNOTE_CONFIG="$MAIN_CONFIG"
MAIN_B="$B"; B="http://127.0.0.1:$SPOTIFY_API/api"
spotify_state() { req a POST spotify/connect/ '{}' | sed -E 's/.*state=([0-9a-f]+).*/\1/'; }
t "spotify: not connected"          '"available":true,"connected":false' a GET spotify/
t "spotify: logged out"             ' 401' z POST spotify/connect/ '{}'
check "spotify: connect link"       'response_type=code' "$(req a POST spotify/connect/ '{}')"
check "spotify: asks read-only"     'scope=user-top-read+user-follow-read' "$(req a POST spotify/connect/ '{}')"
check "spotify: back to the app"    'redirect_uri=http%3A%2F%2F127.0.0.1%3A'"$SPOTIFY_API"'%2Fspotify%2Fcallback' "$(req a POST spotify/connect/ '{}')"
spotify_state >/dev/null
t "spotify: wrong state"            '"error":"expired"' a POST spotify/callback/ '{"code":"good","state":"0123abcd"}'
ST=$(spotify_state)
t "spotify: state used once"        '"error":"expired"' a POST spotify/callback/ '{"code":"good","state":"nope"}'
t "spotify: ...really once"         '"error":"expired"' a POST spotify/callback/ "{\"code\":\"good\",\"state\":\"$ST\"}"
ST=$(spotify_state)
t "spotify: account not let in"     '"error":"not_allowed"' a POST spotify/callback/ "{\"code\":\"stranger\",\"state\":\"$ST\"}"
t "spotify: still not connected"    '"connected":false' a GET spotify/
ST=$(spotify_state)
t "spotify: bad code"               '"error":"failed"' a POST spotify/callback/ "{\"code\":\"made-up\",\"state\":\"$ST\"}"
ST=$(spotify_state)
R=$(req a POST spotify/callback/ "{\"code\":\"good\",\"state\":\"$ST\"}")
check "spotify: connected"          '"connected":true,"name":"Mock Listener"' "$R"
check "spotify: most played first"  '"artists":[{"name":"Arkells"' "$R"
check "spotify: follows kept"       '"name":"Mother Mother","image":"https:\/\/i.example.com\/mothermother-160.jpg","url":"https:\/\/open.spotify.com\/artist\/mothermother","top_rank":null,"follows":true' "$R"
check "spotify: other user unaffected" '"connected":false' "$(req b GET spotify/)"
t "spotify: sync again"             '"connected":true' a POST spotify/ '{}'
t "spotify: sync needs JSON"        ' 415' a POST spotify/
mysql_cli "$DB_NAME" -e "UPDATE spotify_links SET expires_at = '2000-01-01', access_token = 'old' WHERE user_id = (SELECT id FROM users WHERE username = '$U')"
t "spotify: token refreshed"        '"connected":true' a POST spotify/ '{}'
check "spotify: new token kept"     'tok-good' "$(mysql_cli "$DB_NAME" -N -e "SELECT access_token FROM spotify_links WHERE user_id = (SELECT id FROM users WHERE username = '$U')")"
mysql_cli "$DB_NAME" -e "UPDATE spotify_links SET expires_at = '2000-01-01', refresh_token = 'ref-revoked' WHERE user_id = (SELECT id FROM users WHERE username = '$U')"
t "spotify: revoked = 502"          ' 502' a POST spotify/ '{}'
t "spotify: says reconnect"         '"broken":true' a GET spotify/
ST=$(spotify_state)
t "spotify: reconnect"              '"broken":false' a POST spotify/callback/ "{\"code\":\"good\",\"state\":\"$ST\"}"
t "spotify: disconnect"             '"connected":false' a DELETE spotify/
check "spotify: artists deleted"    '0' "$(mysql_cli "$DB_NAME" -N -e "SELECT COUNT(*) FROM spotify_artists WHERE user_id = (SELECT id FROM users WHERE username = '$U')")"
check "spotify: tokens deleted"     '0' "$(mysql_cli "$DB_NAME" -N -e "SELECT COUNT(*) FROM spotify_links WHERE user_id = (SELECT id FROM users WHERE username = '$U')")"

# Signing in with Google and Apple
code_for() { printf '{"who":"%s","nonce":"%s"}' "$1" "$2" | base64 | tr '+/' '-_' | tr -d '=\n'; }
start() { # jar provider → sets ST (state) and NC (nonce)
  local r; r=$(req "$1" POST auth/start/ "{\"provider\":\"$2\"}"); LAST_START="$r"
  ST=$(echo "$r" | sed -E 's/.*[?&]state=([0-9a-f]+).*/\1/'); NC=$(echo "$r" | sed -E 's/.*[?&]nonce=([0-9a-f]+).*/\1/'); }
finish() { req "$1" POST auth/finish/ "{\"provider\":\"$2\",\"code\":\"$3\",\"state\":\"$ST\"${4:-}}"; }
t "auth: both offered"              '"google":true,"apple":true' g GET auth/providers/
t "auth: unknown provider"          ' 400' g POST auth/start/ '{"provider":"myspace"}'
start g google
check "auth: google asks"           'scope=openid+email+profile' "$LAST_START"
check "auth: google comes back"     'redirect_uri=http%3A%2F%2F127.0.0.1%3A'"$SPOTIFY_API"'%2Fauth%2Fgoogle' "$LAST_START"
t "auth: wrong state"               '"error":"expired"' g POST auth/finish/ "{\"provider\":\"google\",\"code\":\"$(code_for alex "$NC")\",\"state\":\"beef\"}"
t "auth: right state works"         '"status":"new"' g POST auth/finish/ "{\"provider\":\"google\",\"code\":\"$(code_for alex "$NC")\",\"state\":\"$ST\"}"
t "auth: state used once"           '"error":"expired"' g POST auth/finish/ "{\"provider\":\"google\",\"code\":\"$(code_for alex "$NC")\",\"state\":\"$ST\"}"
start g google; check "auth: bad code"        '"error":"failed"' "$(finish g google "$(code_for bad "$NC")")"
start g google; check "auth: wrong nonce"     '"error":"failed"' "$(finish g google "$(code_for nonce "$NC")")"
start g apple;  check "auth: wrong provider"  '"error":"expired"' "$(finish g google "$(code_for alex "$NC")")"
FAN=fan$RANDOM; GU=tester$RANDOM$RANDOM
start g google; R=$(finish g google "$(code_for "$FAN" "$NC")")
check "auth: new person"            '"status":"new","provider":"google","profile":{"fname":"Fan'"${FAN#fan}"'","lname":"Tester","email":"'"$FAN"'@example.com","username":"' "$R"
t "auth: not signed in yet"         ' 401' g GET me/
t "auth: finish form"               '"email":"'"$FAN"'@example.com"' g GET auth/complete/
t "auth: username checked"          'Username must be 6 to 20' g POST auth/complete/ '{"username":"no","fname":"Fan","lname":"Tester"}'
t "auth: username taken"            'That username is taken' g POST auth/complete/ "{\"username\":\"$U\",\"fname\":\"Fan\",\"lname\":\"Tester\"}"
t "email invite: to a Google address" ' 201' a POST email-invite/ "{\"email\":\"$FAN@example.com\"}"
t "auth: account made"              '"status":1' g POST auth/complete/ "{\"username\":\"$GU\",\"fname\":\"Fan\",\"lname\":\"Tester\"}"
t "auth: signed in"                 "\"username\":\"$GU\"" g GET me/
check "email invite: Google vouches"  "\"incoming\":[{\"id\"" "$(req g GET friends/)"
t "auth: nothing left to finish"    ' 404' g GET auth/complete/
t "auth: no password to guess"      '"status":0' z POST login/ "{\"username\":\"$GU\",\"password\":\"\"}"
req g POST logout/ >/dev/null
start g google; t "auth: back again = signed in" '"status":"in"' g POST auth/finish/ "{\"provider\":\"google\",\"code\":\"$(code_for "$FAN" "$NC")\",\"state\":\"$ST\"}"
t "auth: same account"              "\"username\":\"$GU\"" g GET me/
req g POST logout/ >/dev/null
# Apple posts a form to the API, which passes it on to the app's page
start h apple
check "auth: apple asks"            'response_mode=form_post' "$LAST_START"
check "auth: apple returns to API"  'redirect_uri=http%3A%2F%2F127.0.0.1%3A'"$SPOTIFY_API"'%2Fapi%2Fauth%2Fapple%2Freturn%2F' "$LAST_START"
AC=$(code_for "apple$FAN" "$NC")
check "auth: apple form passed on"  "Location: http://127.0.0.1:$SPOTIFY_API/auth/apple?code=$AC&state=$ST&fname=Sam&lname=Lee" \
  "$(curl -s -D - -o /dev/null --data-urlencode "code=$AC" --data-urlencode "state=$ST" --data-urlencode 'user={"name":{"firstName":"Sam","lastName":"Lee"}}' "$B/auth/apple/return/" | tr -d '\r')"
check "auth: apple key accepted"    '"status":"new","provider":"apple","profile":{"fname":"Sam","lname":"Lee","email":"apple'"$FAN"'@privaterelay.example.com"' "$(finish h apple "$AC" ',"fname":"Sam","lname":"Lee"')"
AU=tester$RANDOM$RANDOM
t "auth: apple account made"        '"status":1' h POST auth/complete/ "{\"username\":\"$AU\",\"fname\":\"Sam\",\"lname\":\"Lee\"}"
req h POST logout/ >/dev/null
# the iPhone app: Apple's own sheet (codes for the bundle id), and Google by way of the /auth/google page
ios() { local r; r=$(req "$1" POST auth/start/ "{\"provider\":\"$2\",\"client\":\"ios\"}"); LAST_START="$r"
  ST=$(echo "$r" | sed -E 's/.*"state":"([^"]+)".*/\1/'); NC=$(echo "$r" | sed -E 's/.*"nonce":"([^"]+)".*/\1/'); }
ios i apple; check "auth: ios state marked"   '"state":"ios-' "$LAST_START"
check "auth: ios apple = same person"  '"status":"in"' "$(finish i apple "$(code_for "apple$FAN" "$NC")")"
t "auth: ios apple same account"       "\"username\":\"$AU\"" i GET me/
req i POST logout/ >/dev/null
ios i apple; check "auth: ios wrong nonce"    '"error":"failed"' "$(finish i apple "$(code_for "apple$FAN" beef)")"
ios i google; check "auth: ios google link"   "state=$ST" "$LAST_START"
check "auth: ios google signs in"      '"status":"in"' "$(finish i google "$(code_for "$FAN" "$NC")")"
req i POST logout/ >/dev/null
# the Android app: both in the browser, with the website's ids
android() { local r; r=$(req "$1" POST auth/start/ "{\"provider\":\"$2\",\"client\":\"android\"}"); LAST_START="$r"
  ST=$(echo "$r" | sed -E 's/.*"state":"([^"]+)".*/\1/'); NC=$(echo "$r" | sed -E 's/.*"nonce":"([^"]+)".*/\1/'); }
t "auth: knows the Android app"        '"android":true' i GET auth/providers/
android i apple; check "auth: android state marked" '"state":"android-' "$LAST_START"; check "auth: android apple comes back to us" 'auth%2Fapple%2Freturn' "$LAST_START"
check "auth: android apple = same person" '"status":"in"' "$(finish i apple "$(code_for "apple$FAN" "$NC")")"
t "auth: android apple same account"   "\"username\":\"$AU\"" i GET me/
req i POST logout/ >/dev/null
android i google; check "auth: android google signs in" '"status":"in"' "$(finish i google "$(code_for "$FAN" "$NC")")"
req i POST logout/ >/dev/null
start i google; check "auth: website gets only the link" '1' "$(echo "$LAST_START" | grep -vc '"nonce":')"
# an email that already has a password account: the password connects it, the email alone doesn't
DU=tester$RANDOM$RANDOM
req y POST signup/ "{\"username\":\"$DU\",\"password\":\"dupe-pass-1\",\"fname\":\"Dee\",\"lname\":\"Upe\",\"email\":\"dupe@example.com\"}" >/dev/null; req y POST logout/ >/dev/null
start k google; check "auth: other account's login" '"status":"link","provider":"google","email":"Dupe@Example.com"' "$(finish k google "$(code_for dupe "$NC")")"
t "auth: not connected to another"  '"connected":null' k POST login/ "{\"username\":\"$U\",\"password\":\"p@ss word!\"}"
req k POST logout/ >/dev/null
start y google; check "auth: email has an account" '"status":"link"' "$(finish y google "$(code_for dupe "$NC")")"
t "auth: not signed in by email"    ' 401' y GET me/
t "auth: password connects it"      '"connected":"google"' y POST login/ "{\"username\":\"$DU\",\"password\":\"dupe-pass-1\"}"
req y POST logout/ >/dev/null
start y google; t "auth: then Google signs in" '"status":"in"' y POST auth/finish/ "{\"provider\":\"google\",\"code\":\"$(code_for dupe "$NC")\",\"state\":\"$ST\"}"
t "auth: into that account"         "\"username\":\"$DU\"" y GET me/
req y POST logout/ >/dev/null
req y POST signup/ "{\"username\":\"tester$RANDOM$RANDOM\",\"password\":\"unver-pass-1\",\"fname\":\"Un\",\"lname\":\"Ver\",\"email\":\"unverified@example.com\"}" >/dev/null; req y POST logout/ >/dev/null
start y google; check "auth: unconfirmed email never links" '"status":"new"' "$(finish y google "$(code_for unverified "$NC")")"
B="$MAIN_B"
t "spotify: off without an app"     '"available":false' a GET spotify/
t "spotify: connect needs an app"   ' 503' a POST spotify/connect/ '{}'
t "auth: none set up here"          '"google":false,"apple":false' g GET auth/providers/
t "auth: start needs setup"         ' 503' g POST auth/start/ '{"provider":"google"}'

# Discover
t "discover: no area yet"           '"area":null' a GET discover/
t "discover: area suggestions"      '"suggestions":["Toronto"]' a GET discover/area/
t "discover: radius must be listed" 'Pick one of 25, 50, 100, 200 km' a POST discover/area/ '{"city":"Toronto","radius_km":30}'
t "discover: area needs something"  ' 422' a POST discover/area/ '{}'
t "discover: bad spot"              "doesn't look right" a POST discover/area/ '{"lat":"north","lng":12}'
t "discover: area is yours"         '"area":null' b GET discover/area/
if grep -Eq '^ticketmaster_key=.+' "$CROWDNOTE_CONFIG"; then
  t "discover: city found"          '"label":"Toronto, ON"' a POST discover/area/ '{"city":"toronto","radius_km":100}'
  t "discover: unknown city"        "couldn't find Qwzxplorvile" a POST discover/area/ '{"city":"Qwzxplorvile"}'
  t "discover: area kept"           '"label":"Toronto, ON"' a GET discover/area/
  t "discover: only the radius"     '"radius_km":200' a POST discover/area/ '{"radius_km":200}'
  check "discover: rounded spot"    '"lat":45.5,"lng":-73.57' "$(req a POST discover/area/ '{"lat":45.50171,"lng":-73.56729,"radius_km":50}')"
  R=$(req a POST discover/area/ '{"city":"Toronto","radius_km":100}')
  R=$(req a GET discover/)
  check "discover: page"            '"ready":true' "$R"
  check "discover: from your shows" '"taste":{"artists":[{"name":"Muse"' "$R"
  check "discover: has suggestions" '"sound":[{"id":"' "$R"
  check "discover: kept for later"  '1' "$(mysql_cli "$DB_NAME" -N -e "SELECT COUNT(*) FROM discover_cache WHERE user_id = (SELECT id FROM users WHERE username = '$U')")"
  t "discover: area forgotten"      '"area":null' a DELETE discover/area/
  check "discover: page dropped"    '0' "$(mysql_cli "$DB_NAME" -N -e "SELECT COUNT(*) FROM discover_cache WHERE user_id = (SELECT id FROM users WHERE username = '$U')")"
fi

t "concert delete"              'Concert deleted' a DELETE "concert/?id=$CID"
t "deleted is gone"             ' 404' a GET "concert/?id=$CID"
t "wrong method = 405"          ' 405' a PUT "concert/?id=$CID"
t "bad id = 400"                ' 400' a GET "concert/?id=abc"
check "api/lib is blocked"         ' 403' "$(curl -s -o /dev/null -w ' %{http_code}' "$B/lib/bootstrap.php")"
check "unknown endpoint = 404"      ' 404' "$(curl -s -o /dev/null -w ' %{http_code}' "$B/nope/")"
t "demo account can log in"         '"fname":"Demo"' c POST login/ '{"username":"demouser","password":"demo-password"}'

# Account page: member since, name, profile photo, password, deleting the account
up() { # jar path file → "BODY CODE" (multipart upload of "photo")
  curl -s -b "$D/$1" -c "$D/$1" -X POST -F "photo=@$3" -w ' %{http_code}' "$B/$2"
}
"$PHP" -r '$i = imagecreatetruecolor(900, 600); imagefill($i, 0, 0, imagecolorallocate($i, 200, 40, 90)); imagepng($i, $argv[1]); imagejpeg($i, $argv[2]);' "$D/pic.png" "$D/pic.jpg"
echo 'not a picture' > "$D/pic.txt"
t "account: logged out"             ' 401' z GET account/
t "account: page"                   "\"member_since\":\"$(mysql_cli "$DB_NAME" -N -e "SELECT DATE(account_made) FROM users WHERE username = '$U'")\"" a GET account/
t "account: has a password"         '"has_password":true,"photos":true,"sign_ins":[]' a GET account/
t "account: name checked"           'Last name is required' a POST account/ '{"fname":"Anne","lname":""}'
t "account: name changed"           '"fname":"Annie","lname":"O'"'"'Neil-Smith"' a POST account/ '{"fname":"Annie","lname":"O'"'"'Neil-Smith"}'
t "account: name in me/"            '"fname":"Annie"' a GET me/
check "photo: not a picture" ' 422' "$(up a account/photo/ "$D/pic.txt")"
R=$(up a account/photo/ "$D/pic.png"); check "photo: upload" ' 200' "$R"
P=$(echo "$R" | sed -E 's/.*"photo":"([0-9a-f]+\.webp)".*/\1/')
check "photo: saved as webp"        '.webp' "$P"
check "photo: in me/"               "\"photo\":\"$P\"" "$(req a GET me/)"
check "photo: served"               '200 image/webp' "$(curl -s -b "$D/a" -o "$D/got.webp" -w '%{http_code} %{content_type}' "$B/avatar/?f=$P")"
check "photo: 400 square"           '400x400' "$("$PHP" -r '$s = getimagesize($argv[1]); echo $s[0], "x", $s[1];' "$D/got.webp")"
check "photo: needs login"          ' 401' "$(curl -s -o /dev/null -w ' %{http_code}' "$B/avatar/?f=$P")"
check "photo: bad name"             ' 404' "$(curl -s -b "$D/a" -o /dev/null -w ' %{http_code}' "$B/avatar/?f=../../x")"
check "photo: friends see it"       "\"username\":\"$U\",\"fname\":\"Annie\",\"lname\":\"O'Neil-Smith\",\"photo\":\"$P\"" "$(req b GET friends/)"
R=$(up a account/photo/ "$D/pic.jpg"); P2=$(echo "$R" | sed -E 's/.*"photo":"([0-9a-f]+\.webp)".*/\1/')
check "photo: replaced"             ' 200' "$R"
check "photo: old one gone"         ' 404' "$(curl -s -b "$D/a" -o /dev/null -w ' %{http_code}' "$B/avatar/?f=$P")"
t "photo: removed"                  '"photo":""' a DELETE account/photo/
check "photo: file deleted"         '0' "$(ls "$D/uploads/avatars" | wc -l | tr -d ' ')"
t "password: wrong current"         ' 403' a POST account/password/ '{"current":"nope-nope","password":"new-pass-123"}'
t "password: too short"             'at least 8' a POST account/password/ '{"current":"p@ss word!","password":"short"}'
t "password: same as before"        'current password' a POST account/password/ '{"current":"p@ss word!","password":"p@ss word!"}'
t "password: changed"               'Password changed' a POST account/password/ '{"current":"p@ss word!","password":"new-pass-123"}'
t "password: still logged in"       "\"username\":\"$U\"" a GET me/
t "password: old one refused"       'Incorrect username or password' z POST login/ "{\"username\":\"$U\",\"password\":\"p@ss word!\"}"
t "password: new one works"         '"status":1' z POST login/ "{\"username\":\"$U\",\"password\":\"new-pass-123\"}"

# Forgotten passwords: the emailed link, what it says to strangers, and what a new password does to other sessions
RMAIL="reset$RANDOM@example.com"; DBQ() { mysql_cli "$DB_NAME" -N -e "$1"; }
OLDMAIL=$(DBQ "SELECT email FROM users WHERE username = '$U'")
DBQ "UPDATE users SET email = '$RMAIL' WHERE username = '$U'"
mails_to() { grep -l "^To: $1" "$D"/mail/*.txt 2>/dev/null | wc -l | tr -d ' '; }
newest_token() { grep -h -o "reset#[0-9a-f]\{64\}" $(grep -l "^To: $1" "$D"/mail/*.txt | xargs ls -t) /dev/null | head -1 | cut -d'#' -f2; }
OKMSG='If that matches an account'
t "reset: nothing typed"            ' 422' z POST password-reset/ '{"who":""}'
t "reset: unknown looks the same"   "$OKMSG" z POST password-reset/ '{"who":"nobody000"}'
check "reset: unknown gets no email" '0' "$(DBQ "SELECT COUNT(*) FROM password_resets")"
t "reset: by username"              "$OKMSG" z POST password-reset/ "{\"who\":\"@$U\"}"
check "reset: emailed"              '1' "$(mails_to "$RMAIL")"
T1=$(newest_token "$RMAIL")
check "reset: only the hash is kept" '0' "$(DBQ "SELECT COUNT(*) FROM password_resets WHERE token_hash = '$T1'")"
t "reset: link says whose"          "\"username\":\"$U\"" z POST password-reset/check/ "{\"token\":\"$T1\"}"
t "reset: made-up link"             ' 410' z POST password-reset/check/ "{\"token\":\"$(printf 'a%.0s' $(seq 64))\"}"
t "reset: not a link"               ' 410' z POST password-reset/finish/ '{"token":"x","password":"long-enough-1"}'
t "reset: too short"                'at least 8' z POST password-reset/finish/ "{\"token\":\"$T1\",\"password\":\"short\"}"
t "reset: old password still works" '"status":1' y POST login/ "{\"username\":\"$U\",\"password\":\"new-pass-123\"}"
t "reset: finished"                 'Password changed' x POST password-reset/finish/ "{\"token\":\"$T1\",\"password\":\"reset-pass-1\"}"
t "reset: logged in by it"          "\"username\":\"$U\"" x GET me/
t "reset: other sessions ended"     ' 401' a GET me/
t "reset: and this one"             ' 401' y GET concerts/
t "reset: only once"                ' 410' z POST password-reset/finish/ "{\"token\":\"$T1\",\"password\":\"again-pass-1\"}"
t "reset: old one refused"          'Incorrect username or password' z POST login/ "{\"username\":\"$U\",\"password\":\"new-pass-123\"}"
check "reset: told by email"        '1' "$(grep -l "password was changed" $(grep -l "^To: $RMAIL" "$D"/mail/*.txt) | wc -l | tr -d ' ')"
t "reset: by email, any case"       "$OKMSG" z POST password-reset/ "{\"who\":\"$(echo "$RMAIL" | tr a-z A-Z)\"}"
DBQ "UPDATE password_resets SET created_at = created_at - INTERVAL 61 MINUTE"
check "reset: too old"              ' 410' "$(req z POST password-reset/check/ "{\"token\":\"$(newest_token "$RMAIL")\"}")"
t "reset: third in an hour"         "$OKMSG" z POST password-reset/ "{\"who\":\"$U\"}"
t "reset: fourth looks the same"    "$OKMSG" z POST password-reset/ "{\"who\":\"$U\"}"
check "reset: but isn't sent"       '3' "$(grep -l "Subject: Reset" $(grep -l "^To: $RMAIL" "$D"/mail/*.txt) | wc -l | tr -d ' ')"
DBQ "DELETE FROM attempts; UPDATE users SET password = '' WHERE username = '$U'"
t "reset: Google/Apple account"     "$OKMSG" z POST password-reset/ "{\"who\":\"$U\"}"
check "reset: is told how to log in" '1' "$(grep -l "Subject: How to log in" $(grep -l "^To: $RMAIL" "$D"/mail/*.txt) | wc -l | tr -d ' ')"
for i in $(seq 9); do req z POST password-reset/ '{"who":"nobody000"}' >/dev/null & done; wait $(jobs -p | tail -9)
t "reset: one place asking a lot"   ' 429' z POST password-reset/ '{"who":"nobody000"}'
DBQ "UPDATE users SET password = '$("$PHP" -r 'echo password_hash("new-pass-123", PASSWORD_DEFAULT);')', email = '$OLDMAIL' WHERE username = '$U'; DELETE FROM attempts"

# Guessing a password: ten wrong ones, then a wait, for that username only
for i in $(seq 10); do req g$i POST login/ "{\"username\":\"$U\",\"password\":\"guess-$i\"}" >/dev/null & done; wait $(jobs -p | tail -10)
t "limit: eleventh refused"         ' 429' z POST login/ "{\"username\":\"$U\",\"password\":\"guess-11\"}"
t "limit: even the right one"       ' 429' z POST login/ "{\"username\":\"$U\",\"password\":\"new-pass-123\"}"
t "limit: other people can log in"  'Incorrect username' z POST login/ '{"username":"nobody000","password":"whatever1"}'
DBQ "UPDATE attempts SET created_at = created_at - INTERVAL 16 MINUTE"
t "limit: over after 15 minutes"    '"status":1' a POST login/ "{\"username\":\"$U\",\"password\":\"new-pass-123\"}"
check "limit: no names or addresses" '0' "$(DBQ "SELECT COUNT(*) FROM attempts WHERE attempt_key NOT REGEXP '^[0-9a-f]{64}\$'")"
DBQ "DELETE FROM attempts"

# Photos and videos on a stub: chunked uploads, who sees what, removing, and cleaning up
fsize() { wc -c < "$1" | tr -d ' '; }
media_start() { # jar concert kind size → "BODY CODE"
  req "$1" POST "stub-media/?id=$2" "{\"kind\":\"$3\",\"size\":$4}"
}
media_put() { # jar media offset file → "BODY CODE"
  curl -s -b "$D/$1" -c "$D/$1" -X PUT -H 'Content-Type: application/octet-stream' --data-binary "@$4" -w ' %{http_code}' "$B/stub-media/chunk/?media=$2&offset=$3"
}
media_up() { # jar concert kind file → the finish response
  local r id at=0 size
  size=$(fsize "$4")
  r=$(media_start "$1" "$2" "$3" "$size"); id=$(echo "$r" | sed -E 's/.*"id":([0-9]+).*/\1/')
  while [ "$at" -lt "$size" ]; do
    dd if="$4" of="$D/piece" bs=4194304 skip=$((at / 4194304)) count=1 2>/dev/null
    media_put "$1" "$id" "$at" "$D/piece" >/dev/null
    at=$((at + 4194304))
  done
  req "$1" POST "stub-media/finish/?media=$id" '{}'
}
fileof() { sed -E 's/.*"file":"([0-9a-f]+\.[a-z0-9]+)".*/\1/'; }
"$PHP" -r '$i = imagecreatetruecolor(1600, 1200); for ($y = 0; $y < 1200; $y++) for ($x = 0; $x < 1600; $x++) imagesetpixel($i, $x, $y, mt_rand(0, 0xFFFFFF)); imagepng($i, $argv[1], 0);' "$D/big.png"
printf '\0\0\0\x18ftypisom\0\0\0\0isomiso2' > "$D/clip.mp4"; head -c 50000 /dev/urandom >> "$D/clip.mp4"
R=$(req a POST concerts/ '{"artist":"Media Band","date":"2024-03-03","location":"The Venue, Toronto"}'); MC=$(echo "$R" | sed -E 's/.*"id":([0-9]+).*/\1/')
t "media: none yet"                 '"items":[]' a GET "stub-media/?id=$MC"
t "media: limits"                   '"video_bytes":524288000,"video_seconds":120' a GET "stub-media/?id=$MC"
t "media: someone else's concert"   ' 404' b GET "stub-media/?id=$MC"
t "media: not a kind"               'Only photos and videos' a POST "stub-media/?id=$MC" '{"kind":"song","size":10}'
t "media: photo too big"            'up to 30 MB' a POST "stub-media/?id=$MC" '{"kind":"photo","size":40000000}'
t "media: video too big"            'up to 500 MB' a POST "stub-media/?id=$MC" '{"kind":"video","size":600000000}'
BIG=$(fsize "$D/big.png")
R=$(media_start a "$MC" photo "$BIG"); check "media: start" ' 201' "$R"; MID=$(echo "$R" | sed -E 's/.*"id":([0-9]+).*/\1/')
check "media: shared the concert"   '1' "$(mysql_cli "$DB_NAME" -N -e "SELECT stub_id IS NOT NULL FROM concerts WHERE id = $MC")"
head -c 4194304 "$D/big.png" > "$D/part1"; tail -c +4194305 "$D/big.png" > "$D/part2"
t "media: finish too soon"          'complete yet' a POST "stub-media/finish/?media=$MID" '{}'
check "media: piece 1"              "\"received\":4194304" "$(media_put a "$MID" 0 "$D/part1")"
check "media: wrong offset"         ' 409' "$(media_put a "$MID" 0 "$D/part2")"
check "media: not your upload"      ' 409' "$(media_put b "$MID" 4194304 "$D/part2")"
check "media: piece 2"              "\"received\":$BIG" "$(media_put a "$MID" 4194304 "$D/part2")"
R=$(req a POST "stub-media/finish/?media=$MID" '{}'); check "media: photo ready" '"kind":"photo","status":"ready"' "$R"
PF=$(echo "$R" | fileof); PT=$(echo "$R" | sed -E 's/.*"thumb":"([0-9a-f]+\.webp)".*/\1/')
check "media: photo scaled"         '"width":1600,"height":1200' "$R"
check "media: served"               '200 image/webp' "$(curl -s -b "$D/a" -o /dev/null -w '%{http_code} %{content_type}' "$B/media/?f=$PF")"
check "media: thumbnail"            '640x480' "$(curl -s -b "$D/a" -o "$D/t.webp" "$B/media/?f=$PT"; "$PHP" -r '$s = getimagesize($argv[1]); echo $s[0], "x", $s[1];' "$D/t.webp")"
check "media: not on the stub"      ' 404' "$(curl -s -b "$D/b" -o /dev/null -w ' %{http_code}' "$B/media/?f=$PF")"
check "media: logged out"           ' 401' "$(curl -s -o /dev/null -w ' %{http_code}' "$B/media/?f=$PF")"
check "media: not a picture"        'a photo we can read' "$(media_up a "$MC" photo "$D/pic.txt")"
t "media: failed one only for you"  '"status":"failed"' a GET "stub-media/?id=$MC"
check "media: not a video"          'a video we can use' "$(media_up a "$MC" video "$D/pic.png")"
req a POST "stub-invite/?id=$MC" "{\"username\":\"$V\"}" >/dev/null
MI=$(req b GET invites/ | sed -E 's/^\[\{"id":([0-9]+).*/\1/') # the newest invite comes first
req b POST "invites/?id=$MI" '{"action":"accept"}' >/dev/null
BC=$(mysql_cli "$DB_NAME" -N -e "SELECT id FROM concerts WHERE user_id = (SELECT id FROM users WHERE username = '$V') AND artist = 'Media Band'")
R=$(req b GET "stub-media/?id=$BC"); check "media: friend sees it" "\"file\":\"$PF\"" "$R"
check "media: friend doesn't see failed" '0' "$(echo "$R" | grep -c '"status":"failed"')"
check "media: friend can open it"   ' 200' "$(curl -s -b "$D/b" -o /dev/null -w ' %{http_code}' "$B/media/?f=$PF")"
t "media: friend can't remove it"   ' 403' b DELETE "stub-media/?media=$MID"
R=$(media_up b "$BC" video "$D/clip.mp4"); check "media: friend adds a video" '"kind":"video","status":"ready"' "$R"
VF=$(echo "$R" | fileof); VID=$(echo "$R" | sed -E 's/.*"item":\{"id":([0-9]+).*/\1/')
t "media: you see theirs"           "\"file\":\"$VF\"" a GET "stub-media/?id=$MC"
check "media: video seeks"          '206 bytes 10-19/' "$(curl -s -b "$D/a" -H 'Range: bytes=10-19' -o /dev/null -D - -w '%{http_code}' "$B/media/?f=$VF" | tr -d '\r' | awk '/^Content-Range/{r=$2" "$3} END{}{l=$0} END{print l, r}')"
t "media: remove your own"          'Removed' a DELETE "stub-media/?media=$MID"
check "media: removed file gone"    ' 404' "$(curl -s -b "$D/a" -o /dev/null -w ' %{http_code}' "$B/media/?f=$PF")"
t "media: leaving keeps theirs"     'Concert deleted' b DELETE "concert/?id=$BC"
t "media: still there for you"      "\"file\":\"$VF\"" a GET "stub-media/?id=$MC"
t "media: last one out"             'Concert deleted' a DELETE "concert/?id=$MC"
check "media: stub's media gone"    '0' "$(mysql_cli "$DB_NAME" -N -e "SELECT COUNT(*) FROM stub_media WHERE id = $VID")"
check "media: files gone"           '0' "$(ls "$D/uploads/media" | grep -c '\.')"

# Bands: everyone's ratings of the ones you've seen, band pages, search, average setlists, favourite songs.
# (s is nobody's friend; a and b are friends. Its own login: c is the demo account by now, whose data isn't ours)
SU=tester$RANDOM$RANDOM
req s POST signup/ "{\"username\":\"$SU\",\"password\":\"password-four\",\"fname\":\"Cy\",\"lname\":\"C\",\"email\":\"s@example.com\"}" >/dev/null
newid2() { sed -E 's/.*"id":([0-9]+).*/\1/'; }
BA=$(req a POST concerts/ '{"artist":"The ZZBand & Co","date":"2024-05-01","location":"Hall, Toronto"}' | newid2)
BC1=$(req s POST concerts/ '{"artist":"zzband and co","date":"2024-05-02","location":"Club, Montreal","rating":4,"rating_note":"From a stranger","favourite_song":"Opener"}' | newid2)
BC2=$(req s POST concerts/ '{"artist":"ZZBand Other","date":"2024-05-03","rating":2}' | newid2)
t "song: saved on create"          '"favourite_song":"Opener"' s GET "concert/?id=$BC1"
t "everyone: a band you've seen"   "\"id\":$BC1,\"artist\":\"zzband and co\"" a GET "feed/?who=everyone"
t "everyone: name, no username"    '"by":{"username":"","fname":"Cy","lname":"C"' a GET "feed/?who=everyone"
check "everyone: not other bands"  '0' "$(req a GET "feed/?who=everyone" | grep -c 'ZZBand Other' || true)"
check "everyone: not your own"     '0' "$(req s GET "feed/?who=everyone" | grep -c '"me":true' || true)"
check "everyone: friends' tab too" '0' "$(req a GET feed/ | grep -c 'From a stranger' || true)"
t "everyone: needs login"          ' 401' nobody GET "feed/?who=everyone"
t "song: with a rating"            '"favourite_song":"Big Single"' a POST "rating/?id=$BA" '{"rating":5,"note":"Wow","favourite_song":"  Big Single "}'
t "song: left alone if not sent"   '"favourite_song":"Big Single"' a POST "rating/?id=$BA" '{"rating":4.5,"note":"Wow"}'
t "song: needs a rating"           'Pick a rating' a POST "rating/?id=$BA" '{"rating":null,"favourite_song":"X"}'
t "song: too long"                 'at most 200' a POST "rating/?id=$BA" "{\"rating\":4,\"favourite_song\":\"$(printf 'a%.0s' {1..201})\"}"
t "song: not text"                 ' 422' a POST "rating/?id=$BA" '{"rating":4,"favourite_song":["x"]}'
R=$(req b GET "band/?name=ZZBAND%20%26%20CO"); check "band: average of everyone" '"average":4.3,"count":2,"people":2,"spread":[0,0,0,1,1]' "$R"
check "band: reviews"              '"rating_note":"From a stranger","favourite_song":"Opener"' "$R"
check "band: favourite songs"      '"favourite_songs":[{"name":"Big Single","count":1},{"name":"Opener","count":1}]' "$R"
check "band: friend has username"  "\"username\":\"$U\"" "$R"
check "band: none of yours"        '"yours":[]' "$R"
t "band: your shows"               "\"yours\":[{\"id\":$BA,\"date\":\"2024-05-01\"" a GET "band/?name=zzband+and+co"
t "band: nobody rated it"          '"average":null,"count":0' a GET "band/?name=ZZBand+Unheard+Of"
t "band: no name"                  ' 422' a GET "band/?name="
t "band: needs login"              ' 401' nobody GET "band/?name=zzband"
t "band: bad cursor"               ' 422' a GET "band/?name=zzband&before=x"
req b POST concerts/ '{"artist":"ZZBand Secret","date":"2024-05-03"}' >/dev/null
t "search: finds it"               '"average":4.3,"count":2}' a GET "bands/?q=zzband+%26"
check "search: unrated are private" '0' "$(req a GET 'bands/?q=zzband' | grep -c 'Secret' || true)"
t "search: but not from you"       'ZZBand Secret' b GET "bands/?q=zzband+sec"
t "search: too short"              '{"bands":[]}' a GET "bands/?q=z"
t "search: wildcards are text"     '{"bands":[]}' a GET "bands/?q=%25%25%25"
t "setlist: no key"                '{"setlist":null}' a GET "band/setlist/?name=ZZBand"
t "setlist: no key, one show"      '{"songs":[],"url":null}' a GET "setlist/?artist=ZZBand&date=2024-05-01"
printf 'setlistfm_key=mock-setlist-key\nsetlistfm_url=http://127.0.0.1:%s/setlistfm\n' "$SPOTIFY_MOCK" >> "$D/test.cnf"
R=$(req a GET "band/setlist/?name=ZZBand"); check "setlist: average, in order" '"songs":[{"name":"Opener","share":1,"encore":false},{"name":"Second Song","share":1,"encore":false},{"name":"Old One","share":0.5,"encore":false},{"name":"Big Single","share":1,"encore":false},{"name":"Closer","share":1,"encore":true}]' "$R"
check "setlist: from 4 full shows" '"shows":4,"from":"2026-06-02","to":"2026-06-10"' "$R"
check "setlist: the real band's page" 'setlists\/real.html' "$R"
check "setlist: kept"              '1' "$(mysql_cli "$DB_NAME" -N -e "SELECT COUNT(*) FROM band_setlists WHERE artist_key = 'zzband'")"
t "setlist: unknown band"          '{"setlist":null}' a GET "band/setlist/?name=ZZBand+Nobody"
t "setlist: one show, no tape"     '{"songs":[{"name":"Opener"' a GET "setlist/?artist=ZZBand&date=2024-05-01"
t "search: from setlist.fm"        '"name":"zzband new"' a GET "bands/?q=zzband+new"

# Who played at a festival, and which of them you saw.
fest() { req a POST festivals/ "{\"festival\":\"ZZ Fest\",\"start_date\":\"2024-08-02\",\"end_date\":\"2024-08-04\",\"location\":\"$1\"}" | sed -E 's/.*"id":([0-9]+).*/\1/'; }
mysql_cli "$DB_NAME" -e "DELETE FROM festival_lineups WHERE payload LIKE '%ZZ %' OR payload = '[]'"
ZF=$(fest "Zz Park, Zzcity")
R=$(req a GET "festival/lineup/?id=$ZF&date=2024-08-02")
check "lineup: second page too"     '"artist":"ZZ Act 18","stage":"Sc\u00e8ne Verte"' "$R"
check "lineup: the stage over the site" '"artist":"ZZ Headliner","stage":"Main Stage"' "$R"
check "lineup: each artist once"    '1' "$(grep -o 'ZZ Headliner' <<< "$R" | wc -l | tr -d ' ')"
check "lineup: a club is elsewhere" '"artist":"ZZ Club Act","stage":"Zz Club","url":"https:\/\/www.setlist.fm\/setlist\/' "$R"
check "lineup: only the club"       '1' "$(grep -o '"here":false' <<< "$R" | wc -l | tr -d ' ')"
check "lineup: no Various Artists"  '0' "$(grep -c 'Various Artists' <<< "$R")"
t "lineup: not one of its days"     ' 422' a GET "festival/lineup/?id=$ZF&date=2024-08-05"
t "lineup: not yours"               ' 404' b GET "festival/lineup/?id=$ZF&date=2024-08-02"
t "lineup: needs login"             ' 401' nobody GET "festival/lineup/?id=$ZF&date=2024-08-02"
t "lineup: town and state"          '"artist":"ZZ Tennessee"' a GET "festival/lineup/?id=$(fest "Zzchester, TN")&date=2024-08-02"
t "lineup: no one listed"           '{"artists":[],"available":true}' a GET "festival/lineup/?id=$(fest "Zznowhere")&date=2024-08-02"
t "lineup: setlist.fm is down"      '{"artists":[],"available":false}' a GET "festival/lineup/?id=$(fest "Zzbroken")&date=2024-08-02"

# shows marked as attended on setlist.fm
t "attended: needs login"          ' 401' z POST import-setlistfm/ '{"username":"zz fan"}'
t "beta: not without it"           ' 403' a POST import-setlistfm/ '{"username":"zz fan"}'
t "beta: me/ says so"              '"beta":[]' a GET me/
printf 'beta_setlistfm_import=someone, %s\n' "$(tr a-z A-Z <<< "$U")" >> "$D/test.cnf"
t "beta: by username"              '"beta":["setlistfm_import"]' a GET me/
t "beta: just them"                '"beta":[]' b GET me/
t "beta: nobody else"              ' 403' b POST import-setlistfm/ '{"username":"zz fan"}'
printf 'beta_setlistfm_import=*\n' >> "$D/test.cnf"
t "beta: everyone"                 '"beta":["setlistfm_import"]' b GET me/
t "attended: no name"              ' 422' a POST import-setlistfm/ '{"username":" "}'
t "attended: a path isn't a name"  ' 422' a POST import-setlistfm/ '{"username":"../artist"}'
t "attended: nobody by that name"  'know anyone called' a POST import-setlistfm/ '{"username":"zzwho"}'
t "attended: nothing marked"       '"total":0,"events":[]' a POST import-setlistfm/ '{"username":"zzempty"}'
t "attended: it's down"            ' 503' a POST import-setlistfm/ '{"username":"zzbroken"}'
R=$(req a POST import-setlistfm/ '{"username":"zz fan"}')
check "attended: pages"            '"page":1,"pages":2,"total":21' "$R"
check "attended: a show"           '"name":"ZS Attended 1","date":"2019-05-01","end_date":"2019-05-01","location":"Zz Hall, Zzville"' "$R"
check "attended: linked"           'setlist\/zs-1.html' "$R"
check "attended: page 2, by link"  '"name":"ZS Attended 21"' "$(req a POST import-setlistfm/ '{"username":"https://www.setlist.fm/user/zz%20fan","page":2}')"
ATT=$(req a POST concerts/ '{"artist":"zs attended 1","date":"2019-05-01"}' | newid)
check "attended: already added"    '1' "$(req a POST import-setlistfm/ '{"username":"zz fan"}' | grep -o '"duplicate":true' | wc -l | tr -d ' ')"
req a DELETE "concert/?id=$ATT" >/dev/null

FS="festival/sets/?id=$ZF"
set_id() { grep -o "\"id\":[0-9]*,\"artist\":\"$1\"" <<< "$2" | grep -o '[0-9]*' | head -1; }
t "festival sets: none yet"         '{"sets":[]}' a GET "$FS"
HAND=$(req a POST concerts/ '{"artist":"The ZZ Act 2","date":"2024-08-03","location":"By hand"}' | sed -E 's/.*"id":([0-9]+).*/\1/')
R=$(req a POST "$FS" '{"add":[{"artist":"ZZ Act 1","date":"2024-08-02","stage":"Main Stage","cover_img":"https://example.com/a.jpg"},{"artist":"zz act 1","date":"2024-08-02"},{"artist":"ZZ Act 2","date":"2024-08-03","stage":"Tent"}]}')
S1=$(set_id "ZZ Act 1" "$R")
check "festival sets: pick"         "\"id\":$S1,\"artist\":\"ZZ Act 1\",\"date\":\"2024-08-02\",\"stage\":\"Main Stage\",\"cover_img\":\"https:\\/\\/example.com\\/a.jpg\"" "$R"
check "festival sets: each once"    '2' "$(grep -o '"artist"' <<< "$R" | wc -l | tr -d ' ')"
check "festival sets: uses your own" "\"id\":$HAND,\"artist\":\"The ZZ Act 2\",\"date\":\"2024-08-03\",\"stage\":\"Tent\"" "$R"
R=$(req a GET "concert/?id=$S1")
check "festival sets: a concert"    '"location":"Zz Park, Zzcity"' "$R"
check "festival sets: says where"   "\"festival_id\":$ZF,\"stage\":\"Main Stage\",\"festival\":\"ZZ Fest\"" "$R"
t "festival sets: in the list"      "\"id\":$S1,\"artist\":\"ZZ Act 1\"" a GET concerts/
t "festival sets: rate it"          '"status":1' a POST "rating/?id=$S1" '{"rating":4.5}'
t "festival sets: rating shown"     '"rating":4.5' a GET "$FS"
t "festival sets: on the band page" '"average":4.5,"count":1' a GET "band/?name=ZZ+Act+1"
t "festival sets: adding again"     '"rating":4.5' a POST "$FS" '{"add":[{"artist":"ZZ Act 1","date":"2024-08-02"}]}'
t "festival sets: bad date"         ' 422' a POST "$FS" '{"add":[{"artist":"X","date":"2024-02-31"}]}'
t "festival sets: another day"      'one of the festival' a POST "$FS" '{"add":[{"artist":"X","date":"2024-08-09"}]}'
t "festival sets: no name"          ' 422' a POST "$FS" '{"add":[{"artist":" ","date":"2024-08-02"}]}'
t "festival sets: bad photo"        'http(s) link' a POST "$FS" '{"add":[{"artist":"X","date":"2024-08-02","cover_img":"javascript:alert(1)"}]}'
t "festival sets: not a list"       ' 422' a POST "$FS" '{"add":"X"}'
t "festival sets: not yours"        ' 404' b POST "$FS" "{\"remove\":[$S1]}"
t "festival sets: only yours seen"  ' 404' b GET "$FS"
R=$(req a POST "$FS" "{\"remove\":[$CID,$S1]}")
check "festival sets: remove one"   "{\"sets\":[{\"rating\":null,\"id\":$HAND," "$R"
t "festival sets: its concert goes" ' 404' a GET "concert/?id=$S1"
req a DELETE "festival/?id=$ZF" >/dev/null
t "festival gone: concerts stay"    '"festival_id":null,"stage":"","festival":null' a GET "concert/?id=$HAND"
# Sharing a festival: friends, comments, photos, and the artists you both saw. (a and b are friends.)
sid() { sed -E 's/.*"id":([0-9]+).*/\1/' <<< "$1"; }
UA=$(req a GET me/ | sed -E 's/.*"username":"([^"]+)".*/\1/'); UB=$(req b GET me/ | sed -E 's/.*"username":"([^"]+)".*/\1/')
mysql_cli "$DB_NAME" -e "DELETE FROM friendships WHERE (from_user = (SELECT id FROM users WHERE username='$UA') AND to_user = (SELECT id FROM users WHERE username='$UB')) OR (from_user = (SELECT id FROM users WHERE username='$UB') AND to_user = (SELECT id FROM users WHERE username='$UA'));
  INSERT INTO friendships (from_user, to_user, status) SELECT a.id, b.id, 'accepted' FROM users a, users b WHERE a.username='$UA' AND b.username='$UB'"
SF=$(fest "Zz Park, Zzshare")
R=$(req a POST "festival/sets/?id=$SF" '{"add":[{"artist":"ZS One","date":"2024-08-02","stage":"Main Stage"},{"artist":"ZS Two","date":"2024-08-03"},{"artist":"ZS Three","date":"2024-08-04"}]}')
A1=$(set_id "ZS One" "$R"); A2=$(set_id "ZS Two" "$R"); A3=$(set_id "ZS Three" "$R")
req a POST "rating/?id=$A1" '{"rating":4}' >/dev/null
t "festival stub: just you"         "\"stub_id\":null,\"members\":[{\"me\":true" a GET "stub/?festival=$SF"
t "festival stub: what you saw"     "\"saw\":[{\"id\":$A1,\"artist\":\"ZS One\"" a GET "stub/?festival=$SF"
t "festival stub: not yours"        ' 404' b GET "stub/?festival=$SF"
t "festival comment: not shared"    ' 422' a POST "comments/?festival=$SF" '{"body":"hi"}'
t "festival invite: not a friend"   ' 403' a POST "stub-invite/?festival=$SF" '{"username":"demouser"}'
t "festival invite: not yours"      ' 404' b POST "stub-invite/?festival=$SF" "{\"username\":\"$UA\"}"
t "festival invite: sent"           ' 201' a POST "stub-invite/?festival=$SF" "{\"username\":\"$UB\"}"
t "festival invite: once"           ' 409' a POST "stub-invite/?festival=$SF" "{\"username\":\"$UB\"}"
R=$(req b GET invites/); FI=$(sed -E 's/^\[\{"id":([0-9]+).*/\1/' <<< "$R")
check "festival invite: what it is" '"concert":{"artist":"ZZ Fest","shared_with":"","date":"2024-08-02"' "$R"
check "festival invite: who they saw" "\"festival\":{\"end_date\":\"2024-08-04\",\"saw\":[{\"id\":$A1," "$R"
check "festival invite: don't have it" '"have_it":false' "$R"
R=$(req b POST "invites/?id=$FI" "{\"action\":\"accept\",\"sets\":[$A1,$A3,$CID]}"); BF=$(sed -E 's/.*"festival_id":([0-9]+).*/\1/' <<< "$R")
check "festival invite: accepted"   '"linked":false' "$R"
R=$(req b GET "festival/sets/?id=$BF"); B1=$(set_id "ZS One" "$R")
check "festival invite: picked two" '2' "$(grep -o '"artist"' <<< "$R" | wc -l | tr -d ' ')"
check "festival invite: not the other" '0' "$(grep -c 'ZS Two' <<< "$R")"
t "festival stub: both on it"       "\"username\":\"$UB\"" a GET "stub/?festival=$SF"
t "festival list: friends"          "\"friends\":[{\"username\":\"$UA\"" b GET festivals/
t "festival: an artist you both saw" '"rating":4,' b GET "stub/?id=$B1"
t "festival: one only they saw"     "\"stub_id\":null" a GET "stub/?id=$A2"
R=$(req b POST "festival/sets/?id=$BF" '{"add":[{"artist":"zs two","date":"2024-08-03"}]}')
t "festival: shared once picked"    "\"username\":\"$UB\"" a GET "stub/?id=$A2"
t "festival comment"                ' 201' b POST "comments/?festival=$BF" '{"body":"What a weekend"}'
t "festival comment: seen"          'What a weekend' a GET "stub/?festival=$SF"
t "festival media: list"            '"items":[]' b GET "stub-media/?festival=$BF"
t "festival media: not yours"       ' 404' b GET "stub-media/?festival=$SF"
/Applications/MAMP/bin/php/php8.2.0/bin/php -r '$i=imagecreatetruecolor(40,30);imagejpeg($i,$argv[1]);' "$D/fest.jpg"; FB=$(stat -f %z "$D/fest.jpg")
R=$(req a POST "stub-media/?festival=$SF" "{\"kind\":\"photo\",\"size\":$FB}"); FM=$(sid "$R"); check "festival media: start" ' 201' "$R"
curl -s -b "$D/a" -X PUT -H 'Content-Type: application/octet-stream' --data-binary "@$D/fest.jpg" "$B/stub-media/chunk/?media=$FM&offset=0" >/dev/null
t "festival media: finish"          '"status":"ready"' a POST "stub-media/finish/?media=$FM" '{}'
R=$(req b GET "stub-media/?festival=$BF"); FF=$(sed -E 's/.*"file":"([^"]+)".*/\1/' <<< "$R")
check "festival media: friend sees" "\"id\":$FM," "$R"
check "festival media: friend opens" '200' "$(curl -s -o /dev/null -w '%{http_code}' -b "$D/b" "$B/media/?f=$FF")"
check "festival media: others can't" '404' "$(curl -s -o /dev/null -w '%{http_code}' -b "$D/s" "$B/media/?f=$FF")"
# someone who has it already, as a day ticket with photos of their own, and a show shared with someone else
SG=$(fest "Zz Park, Zzshare"); R=$(req a POST "festival/sets/?id=$SG" '{"add":[{"artist":"ZS Four","date":"2024-08-02"},{"artist":"ZS Five","date":"2024-08-04"}]}')
A4=$(set_id "ZS Four" "$R"); A5=$(set_id "ZS Five" "$R")
req b DELETE "festival/?id=$BF" >/dev/null
t "festival left: photos stay"      "\"id\":$FM," a GET "stub-media/?festival=$SF"
t "festival left: can't see them"   ' 404' b GET "stub-media/?festival=$BF"
DAY=$(req b POST festivals/ '{"festival":"Zz Fest 2024","start_date":"2024-08-02","end_date":"2024-08-02","location":"Elsewhere"}'); DAY=$(sid "$DAY")
req b POST "stub-media/?festival=$DAY" '{"kind":"photo","size":100}' >/dev/null
R=$(req b POST "festival/sets/?id=$DAY" '{"add":[{"artist":"ZS Four","date":"2024-08-02"}]}'); B4=$(set_id "ZS Four" "$R")
mysql_cli "$DB_NAME" -e "INSERT INTO stubs (created_by) SELECT id FROM users WHERE username='$UB'; SET @s = LAST_INSERT_ID(); UPDATE concerts SET stub_id = @s WHERE id = $B4; INSERT INTO concerts (artist, date, location, cover_img, stub_id, user_id) SELECT 'ZS Four', '2024-08-02', '', '', @s, id FROM users WHERE username = '$V'  LIMIT 1"
mysql_cli "$DB_NAME" -e "UPDATE concerts SET user_id = (SELECT id FROM (SELECT id FROM users WHERE username REGEXP '^(tester|other)[0-9]+\$' AND username NOT IN ('$UA','$UB') LIMIT 1) x) WHERE artist = 'ZS Four' AND location = '' AND id <> $B4"
req a POST "stub-invite/?festival=$SG" "{\"username\":\"$UB\"}" >/dev/null
R=$(req b GET invites/); FI=$(sed -E 's/^\[\{"id":([0-9]+).*/\1/' <<< "$R"); check "festival invite: have it" '"have_it":true' "$R"
t "festival invite: same artists"   "\"festival_id\":$DAY,\"linked\":true" b POST "invites/?id=$FI" '{"action":"accept","sets":"all"}'
t "festival: day ticket stretched"  '"start_date":"2024-08-02","end_date":"2024-08-04"' b GET "festival/?id=$DAY"
check "festival: all their artists" '2' "$(req b GET "festival/sets/?id=$DAY" | grep -o '"artist"' | wc -l | tr -d ' ')"
t "festival: shared with others, left alone" '"stub_id":null' a GET "stub/?id=$A4"
t "festival: the other one shared"  "\"username\":\"$UB\"" a GET "stub/?id=$A5"
R=$(req b POST email-invite/ "{\"email\":\"fest.friend@example.com\",\"festival_id\":$DAY}"); check "festival email invite" ' 201' "$R"
M=$(ls -t "$D"/mail/*.txt | head -1); check "festival email: dates" 'August 2 to August 4, 2024' "$(cat "$M")"
TK=$(grep -o 'invite#[0-9a-f]*' "$M" | head -1 | cut -d'#' -f2)
t "festival email: its page"        '"artist":"Zz Fest 2024","shared_with":"","date":"2024-08-02","end_date":"2024-08-04"' nobody POST email-invite/open/ "{\"token\":\"$TK\"}"
t "festival email: listed"          'fest.friend@example.com' b GET "stub/?festival=$DAY"
t "festival email: accept"          '"show":true' a POST email-invite/accept/ "{\"token\":\"$TK\"}"
t "festival link"                   ' 201' a POST invite-link/ "{\"festival_id\":$SG}"
# an artist only one of them may know about: not in "who saw what", and not made into a shared stub
R=$(req a POST "festival/sets/?id=$SG" '{"add":[{"artist":"ZS Secret","date":"2024-08-03"}]}'); SEC=$(set_id "ZS Secret" "$R")
t "festival artist: seen by friends" 'ZS Secret' b GET "stub/?festival=$DAY"
req a POST "concert/visibility/?id=$SEC" '{"visibility":"private"}' >/dev/null
check "festival artist: private hidden" '0' "$(req b GET "stub/?festival=$DAY" | grep -c 'ZS Secret')"
t "festival artist: you still see it" 'ZS Secret' a GET "stub/?festival=$SG"
R=$(req b POST "festival/sets/?id=$DAY" '{"add":[{"artist":"ZS Secret","date":"2024-08-03"}]}'); BSEC=$(set_id "ZS Secret" "$R")
t "festival artist: private isn't shared" "\"stub_id\":null" b GET "stub/?id=$BSEC"
req a POST "concert/visibility/?id=$SEC" '{"visibility":"friends"}' >/dev/null
t "festival artist: opened up, shared" "\"username\":\"$UB\"" a GET "stub/?id=$SEC"
ST=$(mysql_cli "$DB_NAME" -N -e "SELECT stub_id FROM festivals WHERE id = $SG")
req b DELETE "festival/?id=$DAY" >/dev/null; req a DELETE "festival/?id=$SG" >/dev/null; req a DELETE "festival/?id=$SF" >/dev/null
check "festival gone: stub too"     '0' "$(mysql_cli "$DB_NAME" -N -e "SELECT (SELECT COUNT(*) FROM stubs WHERE id = $ST) + (SELECT COUNT(*) FROM stub_media WHERE stub_id = $ST)")"
mysql_cli "$DB_NAME" -e "DELETE FROM festival_lineups WHERE payload LIKE '%ZZ %' OR payload = '[]'"
t "rename: moves to its new band"  'Concert updated' s POST "concert/?id=$BC1" '{"artist":"ZZBand Renamed","date":"2024-05-02"}'
t "rename: page follows"           '"average":4,"count":1' a GET "band/?name=zzband+renamed"
t "rating cleared: song too"       '"favourite_song":""' a POST "rating/?id=$BA" '{"rating":null}'
t "rating cleared: off the page"   '"count":0' a GET "band/?name=zzband+and+co"

# Invites by email. Emails are written to $D/mail; n, m and q are people who get them.
mail_new() { ls -t "$D/mail"/*.txt | head -1; }
mail_token() { grep -o 'invite#[0-9a-f]*' "$(mail_new)" | head -1 | cut -d'#' -f2; }
EI() { echo "email-invite/${1:-}"; }
mysql_cli "$DB_NAME" -e "DELETE FROM email_invites WHERE from_user = (SELECT id FROM users WHERE username = '$U')"
EC=$(req a POST concerts/ '{"artist":"ZZBand http://evil.example <b>","date":"2024-07-01","location":"Hall, Toronto","rating":4}' | newid2)
t "email invite: needs login"       ' 401' nobody POST "$(EI)" '{"email":"new@example.com"}'
t "email invite: not an address"    ' 422' a POST "$(EI)" '{"email":"nope"}'
t "email invite: two addresses"     ' 422' a POST "$(EI)" '{"email":"a@example.com, b@example.com"}'
t "email invite: extra headers"     ' 422' a POST "$(EI)" '{"email":"a@example.com\r\nBcc: b@example.com"}'
t "email invite: your own"          'your own address' a POST "$(EI)" '{"email":"T@Example.com"}'
t "email invite: not your show"     ' 404' b POST "$(EI)" "{\"email\":\"new@example.com\",\"concert_id\":$EC}"
t "email invite: onto a show"       ' 201' a POST "$(EI)" "{\"email\":\"New@example.com\",\"concert_id\":$EC}"
TK=$(mail_token); TK1=$TK
check "email: to them"              'To: New@example.com' "$(cat "$(mail_new)")"
check "email: whose stub"           'saved your ZZBand' "$(grep Subject "$(mail_new)")"
check "email: typed links taken out" '0' "$(grep -c 'evil\.example\|http://evil' "$(mail_new)" || true)"
H="$(mail_new)"; check "email: markup taken out" '0' "$(grep -c '<b>' "${H%.txt}.html" || true)"
t "email invite: twice"             'already emailed' a POST "$(EI)" "{\"email\":\"new@example.com\",\"concert_id\":$EC}"
t "email invite: friends too"       ' 201' a POST "$(EI)" '{"email":"new@example.com"}'
t "email invite: on the stub"       '"emailed":[{"id":' a GET "stub/?id=$EC"
t "email invite: on Friends"        '"email":"New@example.com"' a GET friends/
t "email open: who and what"        '"from":{"fname":"' nobody POST "$(EI open/)" "{\"token\":\"$TK\"}"
t "email open: the show"            '"date":"2024-07-01"' nobody POST "$(EI open/)" "{\"token\":\"$TK\"}"
t "email open: made up"             ' 410' nobody POST "$(EI open/)" "{\"token\":\"$(printf 'a%.0s' {1..64})\"}"
t "email accept: needs login"       ' 401' nobody POST "$(EI accept/)" "{\"token\":\"$TK\"}"
t "email accept: not your own"      ' 409' a POST "$(EI accept/)" "{\"token\":\"$TK\"}"
NU=tester$RANDOM$RANDOM
req n POST signup/ "{\"username\":\"$NU\",\"password\":\"password-five\",\"fname\":\"Nia\",\"lname\":\"N\",\"email\":\"new@example.com\"}" >/dev/null
t "email: address alone isn't proof" '"incoming":[]' n GET friends/
t "email accept"                    '"show":true' n POST "$(EI accept/)" "{\"token\":\"$TK\"}"
t "email accept: friends now"       "\"friends\":[{\"username\":\"$U\"" n GET friends/
R=$(req n GET invites/); check "email accept: stub waiting" '"date":"2024-07-01"' "$R"
t "email accept: no longer pending" '"emailed":[]' a GET "stub/?id=$EC"
t "email accept: stub accepted"     'Added to your shows' n POST "invites/?id=$(echo "$R" | sed -E 's/^\[\{"id":([0-9]+).*/\1/')" '{"action":"accept"}'
t "email accept: on the stub"       "\"username\":\"$NU\"" a GET "stub/?id=$EC"
t "email accept: again is fine"     '"status":1' n POST "$(EI accept/)" "{\"token\":\"$TK\"}"
req n DELETE "friends/?username=$U" >/dev/null; req n POST "$(EI accept/)" "{\"token\":\"$TK\"}" >/dev/null
t "email accept: can't undo unfriending" '"friends":[]' n GET friends/
t "email accept: someone else"      ' 410' s POST "$(EI accept/)" "{\"token\":\"$TK\"}"
check "email accept: address deleted" '0' "$(mysql_cli "$DB_NAME" -N -e "SELECT COUNT(*) FROM email_invites WHERE status <> 'pending' AND email <> ''")"
R=$(req a POST "$(EI)" '{"email":"cancel@example.com"}'); TK=$(mail_token)
t "email cancel: only yours"        ' 404' b DELETE "email-invite/?id=$(echo "$R" | sed -E 's/.*"id":([0-9]+).*/\1/')"
t "email cancel"                    'Invite cancelled' a DELETE "email-invite/?id=$(echo "$R" | sed -E 's/.*"id":([0-9]+).*/\1/')"
t "email cancel: link is dead"      ' 410' nobody POST "$(EI open/)" "{\"token\":\"$TK\"}"
req a POST "$(EI)" '{"email":"old@example.com"}' >/dev/null; TK=$(mail_token)
mysql_cli "$DB_NAME" -e "UPDATE email_invites SET created_at = '2020-01-01' WHERE email = 'old@example.com'"
t "email: runs out"                 ' 410' nobody POST "$(EI open/)" "{\"token\":\"$TK\"}"
req a POST "$(EI)" '{"email":"stop@example.com"}' >/dev/null; TK=$(mail_token)
check "email: old ones deleted"     '0' "$(mysql_cli "$DB_NAME" -N -e "SELECT COUNT(*) FROM email_invites WHERE email = 'old@example.com'")"
t "email stop"                      '"status":1' nobody POST "$(EI stop/)" "{\"token\":\"$TK\"}"
R=$(req b POST "$(EI)" '{"email":"STOP@example.com"}'); check "email stop: from anyone" ' 409' "$R"
for i in 1 2 3; do mysql_cli "$DB_NAME" -e "INSERT INTO email_invites (token_hash, from_user, email, email_hash, status, created_at) SELECT SHA2(CONCAT(RAND(), $i), 256), id, '', SHA2('busy@example.com', 256), 'cancelled', UTC_TIMESTAMP() FROM users WHERE username = '$V'"; done
t "email limit: 4th to an address"  ' 201' a POST "$(EI)" '{"email":"busy@example.com"}'
t "email limit: 5th isn't sent"     ' 409' b POST "$(EI)" '{"email":"busy@example.com"}'
mysql_cli "$DB_NAME" -e "INSERT INTO email_invites (token_hash, from_user, email, email_hash, status, created_at) SELECT SHA2(CONCAT(RAND(), u.id), 256), (SELECT id FROM users WHERE username = '$U'), '', SHA2(u.COLUMN_NAME, 256), 'cancelled', UTC_TIMESTAMP() FROM (SELECT COLUMN_NAME, ORDINAL_POSITION AS id FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = 'information_schema' LIMIT 20) u"
t "email limit: 20 a day"           ' 429' a POST "$(EI)" '{"email":"more@example.com"}'
# Links to send yourself, from the iPhone app. They share the table, but not the limits or the lists of emailed ones.
link_token() { grep -o 'invite#[0-9a-f]*' <<<"$1" | cut -d'#' -f2; }
link_id() { sed -E 's/.*"id":([0-9]+).*/\1/' <<<"$1"; }
LC=$(req a POST concerts/ '{"artist":"ZZLinks","date":"2024-08-01","location":"Hall, Toronto"}' | newid2)
t "invite link: needs login"        ' 401' nobody POST invite-link/ '{}'
t "invite link: not your show"      ' 404' b POST invite-link/ "{\"concert_id\":$LC}"
R=$(req a POST invite-link/ "{\"concert_id\":$LC}"); check "invite link: past the email limit" ' 201' "$R"; TK=$(link_token "$R")
t "invite link: listed"             "\"links\":[{\"id\":$(link_id "$R"),\"concert_id\":$LC," a GET invite-link/
t "invite link: only yours"         '{"links":[]}' b GET invite-link/
t "invite link: not an emailed one" '"emailed":[]' a GET "stub/?id=$LC"
t "invite link: opens"              '"email":"","show":{"artist":"ZZLinks"' nobody POST "$(EI open/)" "{\"token\":\"$TK\"}"
t "invite link: accept"             '"show":true' s POST "$(EI accept/)" "{\"token\":\"$TK\"}"
t "invite link: friends now"        "\"username\":\"$U\"" s GET friends/
t "invite link: stub waiting"       '"date":"2024-08-01"' s GET invites/
t "invite link: works once"         ' 410' n POST "$(EI accept/)" "{\"token\":\"$TK\"}"
R=$(req b POST invite-link/ '{}'); TK=$(link_token "$R"); check "invite link: just friends" ' 201' "$R"
t "invite link: no address to stop" ' 410' nobody POST "$(EI stop/)" "{\"token\":\"$TK\"}"
t "invite link: others not cancelled" "\"id\":$(link_id "$R")," b GET invite-link/
t "invite link: take back, not theirs" ' 404' a DELETE "email-invite/?id=$(link_id "$R")"
t "invite link: take back"          'Invite cancelled' b DELETE "email-invite/?id=$(link_id "$R")"
t "invite link: dead then"          ' 410' nobody POST "$(EI open/)" "{\"token\":\"$TK\"}"
mysql_cli "$DB_NAME" -e "INSERT INTO email_invites (token_hash, from_user, email, email_hash, status, created_at) SELECT SHA2(CONCAT(RAND(), u.id), 256), (SELECT id FROM users WHERE username = '$V'), '', '', 'cancelled', UTC_TIMESTAMP() FROM (SELECT ORDINAL_POSITION AS id FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = 'information_schema' LIMIT 50) u"
t "invite link: 50 a day"           ' 429' b POST invite-link/ '{}'
t "invite link: emails still go"    ' 201' b POST "$(EI)" '{"email":"after-links@example.com"}'
# the bell: J and K are friends, L is a stranger
for j in j k l; do
  declare "N$j=tester$RANDOM$RANDOM"; n="N$j"
  req $j POST signup/ "{\"username\":\"${!n}\",\"password\":\"bell-pass-123\",\"fname\":\"Bell$j\",\"lname\":\"Er\",\"email\":\"bell-$j@example.com\"}" >/dev/null
done
bell() { req $1 GET notifications/; }
latest() { bell $1 | grep -o '"at":"[^"]*"' | head -1 | cut -d'"' -f4; }
t "bell: needs login"              ' 401' z GET notifications/
t "bell: empty"                    '{"new":0,"items":[]} 200' j GET notifications/
req k POST friends/ "{\"username\":\"$Nj\"}" >/dev/null
R=$(bell j); check "bell: a request" '"kind":"request"' "$R"; check "bell: who from" "\"username\":\"$Nk\"" "$R"; check "bell: opens Friends" '"open":{"friends":true}' "$R"; check "bell: one new" '{"new":1,' "$R"
req j POST friends/ "{\"username\":\"$Nk\"}" >/dev/null
check "bell: answered, so gone"    '{"new":0,"items":[]}' "$(bell j)"
R=$(bell k); check "bell: now friends" '"kind":"friends"' "$R"; check "bell: opens them" "\"open\":{\"person\":\"$Nj\"}" "$R"
JR=$(req j POST concerts/ '{"artist":"Bell Band","date":"2022-04-04","rating":4,"rating_note":"Ding"}' | newid)
req l POST concerts/ '{"artist":"Bell Band","date":"2022-04-04"}' >/dev/null
req l POST "likes/?kind=rating&id=$JR" >/dev/null
R=$(bell j); check "bell: a like"  '"kind":"like_rating"' "$R"; check "bell: a stranger isn't named" '"others":1' "$R"; check "bell: not by username either" '0' "$(echo "$R" | grep -c "$Nl" || true)"
req k POST "likes/?kind=rating&id=$JR" >/dev/null
R=$(bell j); check "bell: likes come as one" '{"new":1,' "$R"; check "bell: a friend is named" '"fname":"Bellk"' "$R"; check "bell: opens the rating" "\"open\":{\"post\":$JR}" "$R"
req j POST "rating-comments/?id=$JR" '{"body":"My own"}' >/dev/null
check "bell: not what you do"      '{"new":1,' "$(bell j)"
req k POST "rating-comments/?id=$JR" '{"body":"Ding dong"}' >/dev/null
R=$(bell j); check "bell: a comment" '"kind":"comment"' "$R"; check "bell: with what it says" 'Ding dong' "$R"
check "bell: not replies before yours" '0' "$(bell k | grep -c '"kind":"reply"' || true)"
req j POST "rating-comments/?id=$JR" '{"body":"Who is it"}' >/dev/null
R=$(bell k); check "bell: a reply" '"kind":"reply"' "$R"; check "bell: on their own rating" '"owner":""' "$R"; check "bell: just the reply" '0' "$(echo "$R" | grep -c 'My own' || true)"
t "bell: seen until when"          ' 422' j POST notifications/ '{"at":"now"}'
AT=$(latest j); t "bell: seen"     '"status":1' j POST notifications/ "{\"at\":\"$AT\"}"
R=$(bell j); check "bell: none new then" '{"new":0,' "$R"; check "bell: still listed" 'Ding dong' "$R"
req j POST notifications/ '{"at":"2001-01-01T00:00:00Z"}' >/dev/null; check "bell: never goes back" '{"new":0,' "$(bell j)"
req j POST notifications/ '{"at":"2099-01-01T00:00:00Z"}' >/dev/null
SI=$(req j POST "stub-invite/?id=$JR" "{\"username\":\"$Nk\"}" | newid)
R=$(bell k); check "bell: an invite" '"kind":"invite"' "$R"; check "bell: to what" '"title":"Bell Band"' "$R"
KC=$(req k POST "invites/?id=$SI" '{"action":"accept"}' | sed 's/.*"concert_id":\([0-9]*\).*/\1/')
check "bell: accepted, so gone"    '0' "$(bell k | grep -c '"kind":"invite"' || true)"
sleep 1; req k POST "comments/?id=$KC" '{"body":"On our stub"}' >/dev/null
media_up k "$KC" photo "$D/pic.png" >/dev/null; media_up k "$KC" photo "$D/pic.png" >/dev/null
R=$(bell j); check "bell: they joined" '"kind":"joined"' "$R"; check "bell: a stub comment" '"kind":"stub_comment"' "$R"; check "bell: opens your own copy" "\"open\":{\"concert\":$JR,\"date\":\"2022-04-04\"}" "$R"
check "bell: photos come as one"   '1' "$(echo "$R" | grep -o '"kind":"media"' | wc -l | tr -d ' ')"; check "bell: how many" '"count":2' "$R"; check "bell: which" '"media":"photo"' "$R"
check "bell: a future time isn't kept" '0' "$(echo "$R" | grep -c '{"new":0,' || true)"
JSC=$(req j POST "comments/?id=$JR" '{"body":"Mine on it"}' | newid); req k POST "likes/?kind=stub_comment&id=$JSC" >/dev/null
check "bell: a liked comment"      '"kind":"like_comment"' "$(bell j)"
req k DELETE "likes/?kind=stub_comment&id=$JSC" >/dev/null
check "bell: unliked, so gone"     '0' "$(bell j | grep -c '"kind":"like_comment"' || true)"
req j POST blocks/ "{\"username\":\"$Nk\"}" >/dev/null
R=$(bell j); check "bell: nothing from someone blocked" '0' "$(echo "$R" | grep -c 'Bellk' || true)"; check "bell: the stranger's like stays" '"others":1' "$R"
check "bell: nor to them"          '{"new":0,"items":[]}' "$(bell k)"
req j POST "rating/?id=$JR" '{"rating":null}' >/dev/null; check "bell: nothing about a cleared rating" '{"new":0,"items":[]}' "$(bell j)"
for j in j k l; do req $j DELETE account/ '{"password":"bell-pass-123"}' >/dev/null; done

# blocking and reporting: P and Q are friends, and so are P and R; W is a stranger
for j in p q r w; do
  declare "N$j=tester$RANDOM$RANDOM"; n="N$j"
  req $j POST signup/ "{\"username\":\"${!n}\",\"password\":\"safe-pass-123\",\"fname\":\"Safe$j\",\"lname\":\"Ty\",\"email\":\"safe-$j@example.com\"}" >/dev/null
done
pals() { req $1 POST friends/ "{\"username\":\"$3\"}" >/dev/null; req $2 POST friends/ "{\"username\":\"$4\"}" >/dev/null; }
pals p q "$Nq" "$Np"; pals p r "$Nr" "$Np"
for j in q r w; do req $j POST concerts/ '{"artist":"Safe Band","date":"2022-02-02"}' >/dev/null; done
PR=$(req p POST concerts/ '{"artist":"Safe Band","date":"2022-02-02","rating":4,"rating_note":"Bad words"}' | newid)
QR=$(req q POST concerts/ '{"artist":"Safe Band","date":"2022-02-03","rating":3,"rating_note":"From Q"}' | newid)
req q POST "rating-comments/?id=$PR" '{"body":"Q says hi"}' >/dev/null; RCS=$(req r POST "rating-comments/?id=$PR" '{"body":"R says hi"}')
QCM=$(mysql_cli "$DB_NAME" -N -e "SELECT id FROM rating_comments WHERE body = 'Q says hi' ORDER BY id DESC LIMIT 1")
SI=$(req p POST "stub-invite/?id=$PR" "{\"username\":\"$Nq\"}" | newid); QS=$(req q POST "invites/?id=$SI" '{"action":"accept"}' | sed 's/.*"concert_id":\([0-9]*\).*/\1/')
req q POST "comments/?id=$QS" '{"body":"Q on the stub"}' >/dev/null
QSC=$(mysql_cli "$DB_NAME" -N -e "SELECT id FROM stub_comments WHERE body = 'Q on the stub' ORDER BY id DESC LIMIT 1")
mails() { { grep -l "Reported: \|Hidden after" "$D"/mail/*.txt 2>/dev/null || true; } | wc -l | tr -d ' '; }
rep() { req $1 POST report/ "{\"kind\":\"$2\",\"id\":$3,\"reason\":\"${4:-hate}\"}"; }

t "report: needs login"            ' 401' z POST report/ "{\"kind\":\"rating\",\"id\":$PR,\"reason\":\"spam\"}"
t "report: needs a reason"         ' 422' w POST report/ "{\"kind\":\"rating\",\"id\":$PR,\"reason\":\"meh\"}"
t "report: needs a kind"           ' 422' w POST report/ "{\"kind\":\"users\",\"id\":$PR,\"reason\":\"spam\"}"
check "report: your own"           ' 422' "$(rep p rating $PR)"
check "report: a comment you can't see" ' 404' "$(rep w comment $QCM)"
check "report: a stub you aren't on" ' 404' "$(rep r stub_comment $QSC)"
B4=$(mails)
t "report: a stranger's rating"    ' 201' w POST report/ "{\"kind\":\"rating\",\"id\":$PR,\"reason\":\"hate\",\"details\":\"See the note\"}"
check "report: emailed once"       "$((B4 + 1))" "$(mails)"
RM=$(ls -t "$D"/mail/*.txt | xargs grep -l "Reported: a rating" | head -1); RT=$(grep -o 'report#[0-9a-f]*' "$RM" | head -1 | cut -d'#' -f2)
check "report: to support"         'To: support@colinmatti.com' "$(cat "$RM")"
check "report: what and why"       'Bad words' "$(cat "$RM")"
check "report: their words"        'See the note' "$(cat "$RM")"
check "report: twice is once"      ' 201' "$(rep w rating $PR)"
check "report: no second email"    "$((B4 + 1))" "$(mails)"
check "report: second person"      ' 201' "$(rep q rating $PR)"
t "report: two aren't enough"      'Bad words' w GET "feed/?id=$PR"
check "report: third person"       ' 201' "$(rep r rating $PR)"
check "report: says it's hidden"   '1' "$(grep -l 'Hidden after 3 reports' "$D"/mail/*.txt | wc -l | tr -d ' ')"
t "report: hidden from strangers"  ' 404' w GET "feed/?id=$PR"
t "report: hidden from friends"    ' 404' r GET "feed/?id=$PR"
check "report: not on the band page" '0' "$(req w GET 'band/?name=Safe+Band' | grep -c 'Bad words')"
check "report: nor its average"    '"average":3,"count":1' "$(req w GET 'band/?name=Safe+Band')"
check "report: nor on the profile" '0' "$(req r GET "profile/?username=$Np" | grep -c 'Bad words')"
check "report: nor on the stub"    '0' "$(req q GET "stub/?id=$QS" | grep -c 'Bad words')"
t "report: comments shut"          ' 404' r GET "rating-comments/?id=$PR"
t "report: the owner sees it"      '"held":true' p GET "feed/?id=$PR"
t "review: a made-up link"         ' 410' z POST report/review/ '{"token":"abc"}'
R=$(req z POST report/review/ "{\"token\":\"$RT\"}")
check "review: shows it"           'Bad words' "$R"; check "review: hidden so far" '"held":true' "$R"
check "review: three reports"      '3' "$(echo "$R" | grep -o '"status":"open"' | wc -l | tr -d ' ')"
check "review: not who reported"   '0' "$(echo "$R" | grep -c "$Nw")"
t "review: nonsense"               ' 422' z POST report/review/ "{\"token\":\"$RT\",\"action\":\"burn\"}"
t "review: leave it up"            '"held":false' z POST report/review/ "{\"token\":\"$RT\",\"action\":\"keep\"}"
t "review: it's back"              'Bad words' w GET "feed/?id=$PR"
t "review: hide it"                '"held":true' z POST report/review/ "{\"token\":\"$RT\",\"action\":\"hide\"}"
t "review: gone again"             ' 404' w GET "feed/?id=$PR"
req z POST report/review/ "{\"token\":\"$RT\",\"action\":\"keep\"}" >/dev/null
check "report: a comment"          ' 201' "$(rep r comment $QCM)"
check "report: a stub comment"     ' 201' "$(rep p stub_comment $QSC)"
mysql_cli "$DB_NAME" -e "UPDATE rating_comments SET held = 1 WHERE id = $QCM; UPDATE stub_comments SET held = 1 WHERE id = $QSC"
check "held comment: not for others" '0' "$(req r GET "rating-comments/?id=$PR" | grep -c 'Q says hi')"
t "held comment: its writer does"  'Q says hi' q GET "rating-comments/?id=$PR"
t "held comment: nor counted"      '"comment_count":1' r GET "feed/?id=$PR"
check "held stub comment: hidden"  '0' "$(req p GET "stub/?id=$PR" | grep -c 'Q on the stub')"
mysql_cli "$DB_NAME" -e "UPDATE rating_comments SET held = 0 WHERE id = $QCM; UPDATE stub_comments SET held = 0 WHERE id = $QSC"
media_up q "$QS" photo "$D/pic.png" >/dev/null
read -r PM PF <<< "$(mysql_cli "$DB_NAME" -N -e "SELECT id, file FROM stub_media WHERE stub_id = (SELECT stub_id FROM concerts WHERE id = $PR)")"
check "report: a photo"            ' 201' "$(rep p media $PM)"
MT=$(grep -h -o 'report#[0-9a-f]*' "$(ls -t "$D"/mail/*.txt | xargs grep -l "a photo or video by" | head -1)" | head -1 | cut -d'#' -f2)
check "photo: not without the link" ' 401' "$(req z GET "media/?f=$PF" | tail -c 5)"
t "review: a photo"                "\"file\":\"$PF\"" z POST report/review/ "{\"token\":\"$MT\"}"
check "photo: with it"             '1' "$(req z GET "media/?f=$PF" | grep -ac 'WEBP')"
t "review: hide the photo"         '"held":true' z POST report/review/ "{\"token\":\"$MT\",\"action\":\"hide\"}"
check "photo: gone for the others" ' 404' "$(req p GET "media/?f=$PF" | tail -c 5)"
check "photo: not listed"          '0' "$(req p GET "stub-media/?id=$PR" | grep -c "$PF")"
req z POST report/review/ "{\"token\":\"$MT\",\"action\":\"keep\"}" >/dev/null
t "report: a person"               ' 201' w POST report/ "{\"kind\":\"person\",\"username\":\"$Np\",\"reason\":\"spam\"}"

# likes: W is a stranger, Q and R are P's friends; Q has commented on P's rating and on the stub they share
like() { req $1 ${4:-POST} "likes/?kind=$2&id=$3"; }
check "like: needs login"          ' 401' "$(like z rating $PR)"
check "like: not a kind"           ' 422' "$(like w media $PM)"
check "like: not your own"         ' 422' "$(like p rating $PR)"
check "like: a stranger's rating"  '"likes":1,"liked":true,"liked_by":[]} 200' "$(like w rating $PR)"
check "like: twice is once"        '"likes":1,"liked":true' "$(like w rating $PR)"
check "like: a friend's"           '"likes":2,"liked":true' "$(like q rating $PR)"
t "like: on the post"              '"likes":2,"liked":true' w GET "feed/?id=$PR"
t "like: in the feed"              '"likes":2,"liked":false' p GET 'feed/?who=me'
t "like: on the band page"         '"likes":2,"liked":true' w GET 'band/?name=Safe+Band'
check "like: not who"              '0' "$(req p GET "feed/?id=$PR" | grep -c 'Safew')"
check "like: strangers only counted" '"liked_by":[]' "$(req w GET "feed/?id=$PR")"
t "like: friends are named"        "\"likes\":2,\"liked\":false,\"liked_by\":[{\"username\":\"$Nq\",\"fname\":\"Safeq\"" p GET "feed/?id=$PR"
check "like: only your friends"    '1' "$(req p GET "feed/?id=$PR" | grep -o '"liked_by":\[[^]]*\]' | grep -o username | wc -l | tr -d ' ')"
check "like: a friend's friend isn't named" '"likes":2,"liked":false,"liked_by":[]' "$(req r GET "feed/?id=$PR")"
check "like: take it back"         '"likes":1,"liked":false,"liked_by":[]} 200' "$(like w rating $PR DELETE)"
check "like: a comment"            '"likes":1,"liked":true' "$(like p comment $QCM)"
check "like: a friend's friend's comment" '"likes":2,"liked":true' "$(like r comment $QCM)"
check "like: a comment you can't see" ' 404' "$(like w comment $QCM)"
t "like: in the thread"            '"can_delete":true,"likes":2,"liked":false' q GET "rating-comments/?id=$PR"
check "like: a stub comment"       '"likes":1,"liked":true' "$(like p stub_comment $QSC)"
check "like: a stub you aren't on" ' 404' "$(like r stub_comment $QSC)"
t "like: on the stub"              '"mine":true,"likes":1,"liked":false' q GET "stub/?id=$QS"
check "like: private is private"   ' 404' "$(req p POST "concert/visibility/?id=$PR" '{"visibility":"friends"}' >/dev/null; like w rating $PR)"
req p POST "concert/visibility/?id=$PR" '{"visibility":"public"}' >/dev/null
RCM=$(mysql_cli "$DB_NAME" -N -e "SELECT id FROM rating_comments WHERE body = 'R says hi' ORDER BY id DESC LIMIT 1"); like p comment $RCM >/dev/null
req r DELETE "rating-comments/?id=$RCM" >/dev/null
check "like: goes with its comment" '0' "$(mysql_cli "$DB_NAME" -N -e "SELECT COUNT(*) FROM likes WHERE kind = 'comment' AND target_id = $RCM")"

t "block: needs login"             ' 401' z POST blocks/ "{\"username\":\"$Np\"}"
t "block: yourself"                ' 422' p POST blocks/ "{\"username\":\"$Np\"}"
t "block: nobody"                  ' 404' p POST blocks/ '{"username":"zz-nobody"}'
t "block: a friend"                ' 201' p POST blocks/ "{\"username\":\"$Nq\"}"
t "block: twice is fine"           ' 201' p POST blocks/ "{\"username\":\"$Nq\"}"
check "block: friends no more"     '0' "$(req q GET friends/ | grep -c "$Np")"
t "block: listed"                  '"fname":"Safeq"' p GET blocks/
check "block: not told"            '{"blocked":[]}' "$(req q GET blocks/)"
t "block: they can't see yours"    ' 404' q GET "feed/?id=$PR"
t "block: nor you theirs"          ' 404' p GET "feed/?id=$QR"
check "block: not in Everyone"     '0' "$(req p GET 'feed/?who=everyone' | grep -c 'From Q')"
check "block: nor on the band page" '0' "$(req q GET 'band/?name=Safe+Band' | grep -c 'Bad words')"
t "block: others still see both"   'From Q' w GET "band/?name=Safe+Band"
t "block: no profile"              ' 404' q GET "profile/?username=$Np"
check "block: their comments gone" '0' "$(req p GET "rating-comments/?id=$PR" | grep -c 'Q says hi')"
t "block: their like isn't counted" '"likes":0,"liked":false' p GET "feed/?id=$PR"
t "block: it is for others"        '"likes":1,"liked":false' r GET "feed/?id=$PR"
t "block: friends still see them"  'Q says hi' r GET "rating-comments/?id=$PR"
R=$(req q GET "stub/?id=$QS")
check "block: still on the stub"   "$Np" "$R"; check "block: without the rating" '0' "$(echo "$R" | grep -c 'Bad words')"
check "block: stub comments gone"  '0' "$(req p GET "stub/?id=$PR" | grep -c 'Q on the stub')"
check "block: photos gone"         '0' "$(req p GET "stub-media/?id=$PR" | grep -c "$PF")"
check "block: the photo itself"    ' 404' "$(req p GET "media/?f=$PF" | tail -c 5)"
t "block: they can't add you"      "no one with that username" q POST friends/ "{\"username\":\"$Np\"}"
t "block: you're reminded"         'Unblock them' p POST friends/ "{\"username\":\"$Nq\"}"
TK=$(req p POST invite-link/ '{}' | grep -o '#[0-9a-f]*' | tr -d '#')
t "block: a link doesn't help"     ' 410' q POST email-invite/accept/ "{\"token\":\"$TK\"}"
t "block: a stranger, by rating"   ' 201' w POST blocks/ "{\"post_id\":$PR}"
t "block: stranger can't see it"   ' 404' w GET "feed/?id=$PR"
t "unblock: not yours"             ' 404' q DELETE "blocks/?id=$(mysql_cli "$DB_NAME" -N -e "SELECT id FROM blocks WHERE user_id = (SELECT id FROM users WHERE username = '$Np')")"
t "unblock"                        'Unblocked' p DELETE "blocks/?id=$(mysql_cli "$DB_NAME" -N -e "SELECT id FROM blocks WHERE user_id = (SELECT id FROM users WHERE username = '$Np')")"
t "unblock: can see it again"      'Bad words' q GET "feed/?id=$PR"
t "unblock: can be friends again"  ' 201' q POST friends/ "{\"username\":\"$Np\"}"
PID=$(mysql_cli "$DB_NAME" -N -e "SELECT id FROM users WHERE username = '$Np'")
req p DELETE account/ '{"password":"safe-pass-123"}' >/dev/null
check "deleted: reports and blocks go too" '0' "$(mysql_cli "$DB_NAME" -N -e "SELECT (SELECT COUNT(*) FROM reports WHERE $PID IN (reporter_id, owner_id)) + (SELECT COUNT(*) FROM blocks WHERE $PID IN (user_id, blocked_id))")"
check "deleted: likes of theirs go too" '0' "$(mysql_cli "$DB_NAME" -N -e "SELECT COUNT(*) FROM likes WHERE user_id = $PID OR (kind = 'rating' AND target_id = $PR) OR (kind = 'comment' AND target_id = $QCM)")"
for j in q r w; do req $j DELETE account/ '{"password":"safe-pass-123"}' >/dev/null; done

# notifications: G owns the shows, H is a friend on one of them, I a stranger (see api/lib/push.php). They're written to $D/push.
for j in g h i; do
  declare "N$j=tester$RANDOM$RANDOM"; n="N$j"
  req $j POST signup/ "{\"username\":\"${!n}\",\"password\":\"push-pass-123\",\"fname\":\"Push$j\",\"lname\":\"Er\",\"email\":\"push-$j@example.com\"}" >/dev/null
done
pals g h "$Nh" "$Ng"
phone() { printf "$1%.0s" $(seq 1 64); } # a made-up token
pushed() { req z GET me/ >/dev/null; cat "$D"/push/*.json 2>/dev/null || true; rm -f "$D"/push/*.json; } # the server does one thing at a time, so after this the last one is written
t "push: needs login"               ' 401' z GET push/
t "push: all on to start with"      '"available":true,"likes":true,"comments":true,"photos":true,"requests":true,"invites":true,"forum":true,"chat":true,"prices":true,"reminders":true,"shows":true,"friends":[]' g GET push/
t "push: me says it's here"         '"push":true' g GET me/
t "push: not a token"               ' 422' g POST push/ '{"token":"hello"}'
for j in g:a h:b i:c; do req ${j%:*} POST push/ "{\"token\":\"$(phone ${j#*:})\"}" >/dev/null; done
GR=$(req g POST concerts/ '{"artist":"Push Band","date":"2022-03-03","rating":4}' | newid)
HR=$(req h POST concerts/ '{"artist":"Push Band","date":"2022-03-03"}' | newid)
check "push: a rating nobody follows" '' "$(pushed)"; check "push: none was written" '0' "$(ls "$D/push" 2>/dev/null | wc -l | tr -d ' ')"
req i POST "likes/?kind=rating&id=$GR" >/dev/null; P=$(pushed)
check "push: a stranger isn't named" '"title": "Someone liked your rating"' "$P"; check "push: to its owner" "$(phone a)" "$P"
check "push: opens the rating"      "\"post\": $GR" "$P"
req h POST "likes/?kind=rating&id=$GR" >/dev/null; check "push: a friend is" 'Pushh Er liked your rating' "$(pushed)"
req h DELETE "likes/?kind=rating&id=$GR" >/dev/null; req h POST "likes/?kind=rating&id=$GR" >/dev/null
check "push: liking again says nothing" '0' "$(pushed | grep -c liked || true)"
req h POST "rating-comments/?id=$GR" '{"body":"What a night 🎸"}' >/dev/null; P=$(pushed)
check "push: a comment on a rating" 'Pushh Er commented on your rating of Push Band' "$P"; check "push: with what it says" 'What a night 🎸' "$P"
req g POST "rating-comments/?id=$GR" '{"body":"Mine"}' >/dev/null; check "push: not your own" '0' "$(pushed | grep -c commented || true)"
SI=$(req g POST "stub-invite/?id=$GR" "{\"username\":\"$Nh\"}" | newid); P=$(pushed)
check "push: added to a show"        'Pushg Er added you to Push Band' "$P"; check "push: opens the invites" '"friends": true' "$P"; check "push: only to them" "$(phone b)" "$P"
req g DELETE "stub-invite/?id=$SI" >/dev/null; SI=$(req g POST "stub-invite/?id=$GR" "{\"username\":\"$Nh\"}" | newid)
check "push: adding again says nothing" '0' "$(pushed | grep -c added || true)"
GF=$(req g POST festivals/ '{"festival":"Push Fest","start_date":"2022-07-01","end_date":"2022-07-02","location":"","cover_img":""}' | newid)
FI=$(req g POST "stub-invite/?festival=$GF" "{\"username\":\"$Nh\"}" | newid); P=$(pushed)
check "push: several invites become one" 'Pushg Er added you to 2 shows' "$P"; check "push: naming the new one, quietly" 'Push Fest and more' "$P"; check "push: that one makes no sound" '"passive"' "$P"
req h POST "invites/?id=$FI" '{"action":"decline"}' >/dev/null
GO=$(req g POST concerts/ '{"artist":"Push Off","date":"2022-03-09"}' | newid); req h POST push/settings/ '{"invites":false}' >/dev/null
OI=$(req g POST "stub-invite/?id=$GO" "{\"username\":\"$Nh\"}" | newid); check "push: invites turned off" '0' "$(pushed | grep -c added || true)"
req h POST "invites/?id=$OI" '{"action":"decline"}' >/dev/null; req h POST push/settings/ '{"invites":true}' >/dev/null
RI=$(req i POST friends/ "{\"username\":\"$Ng\"}" | newid); P=$(pushed)
check "push: a friend request"       'Pushi Er wants to be friends' "$P"; check "push: to who was asked" "$(phone a)" "$P"; check "push: opens the requests" '"friends": true' "$P"
req i DELETE "friend-request/?id=$RI" >/dev/null; RI=$(req i POST friends/ "{\"username\":\"$Ng\"}" | newid)
check "push: asking again says nothing" '0' "$(pushed | grep -c wants || true)"
req g POST "friend-request/?id=$RI" '{"action":"accept"}' >/dev/null; P=$(pushed)
check "push: request accepted"       'Pushg Er accepted your friend request' "$P"; check "push: to who asked" "$(phone c)" "$P"; check "push: opens their profile" "\"person\": \"$Ng\"" "$P"
req g DELETE "friends/?username=$Ni" >/dev/null # strangers again
RI=$(req i POST friends/ "{\"username\":\"$Nh\"}" | newid); pushed >/dev/null
req h POST "friend-request/?id=$RI" '{"action":"decline"}' >/dev/null; check "push: a no isn't told" '0' "$(pushed | grep -c '"to"' || true)"
req h POST push/settings/ '{"requests":false}' >/dev/null; req h POST friends/ "{\"username\":\"$Ni\"}" >/dev/null; pushed >/dev/null
req i POST friends/ "{\"username\":\"$Nh\"}" >/dev/null; check "push: requests turned off" '0' "$(pushed | grep -c accepted || true)"
req h POST push/settings/ '{"requests":true}' >/dev/null; req h DELETE "friends/?username=$Ni" >/dev/null
TK=$(req i POST invite-link/ '{}' | grep -o '#[0-9a-f]*' | tr -d '#'); req h POST email-invite/accept/ "{\"token\":\"$TK\"}" >/dev/null; P=$(pushed)
check "push: an invite link used"    'Pushh Er accepted your invite' "$P"; check "push: to who sent it" "$(phone c)" "$P"
req h DELETE "friends/?username=$Ni" >/dev/null
req h POST "invites/?id=$SI" '{"action":"accept"}' >/dev/null; pushed >/dev/null
req g POST "comments/?id=$GR" '{"body":"On the stub"}' >/dev/null; P=$(pushed)
check "push: a comment on a stub"   'Pushg Er commented on Push Band' "$P"; check "push: to the others on it" "$(phone b)" "$P"
check "push: opens their own show"  "\"concert\": $HR" "$P"; check "push: only the others" '1' "$(echo "$P" | grep -c '"to"')"
GCM=$(mysql_cli "$DB_NAME" -N -e "SELECT id FROM stub_comments WHERE body = 'On the stub' ORDER BY id DESC LIMIT 1")
req h POST "likes/?kind=stub_comment&id=$GCM" >/dev/null; P=$(pushed)
check "push: liking a stub comment" 'Pushh Er liked your comment' "$P"; check "push: opens that show" "\"concert\": $GR" "$P"
media_up h "$HR" photo "$D/pic.png" >/dev/null; P=$(pushed)
check "push: a photo"               'Pushh Er added a photo' "$P"; check "push: with a sound" '"sound"' "$P"
media_up h "$HR" photo "$D/pic.png" >/dev/null; P=$(pushed)
check "push: more photos count up"  'Pushh Er added 2 photos' "$P"; check "push: quietly" '"passive"' "$P"
check "push: in the first one's place" "\"replaces\": \"media-" "$P"
t "push: turn photos off"           '"photos":false' g POST push/settings/ '{"photos":false}'
t "push: settings must be yes or no" ' 422' g POST push/settings/ '{"photos":"no"}'
t "push: the others stay on"        '"likes":true,"comments":true,"photos":false,"requests":true,"invites":true' g GET push/
media_up h "$HR" photo "$D/pic.png" >/dev/null; check "push: off is off" '0' "$(pushed | grep -c added || true)"
t "push: only for friends"          ' 404' i POST push/friend/ "{\"username\":\"$Ng\",\"on\":true}"
t "push: a friend's ratings"        '"on":true' g POST push/friend/ "{\"username\":\"$Nh\",\"on\":true}"
t "push: listed"                    "\"friends\":[\"$Nh\"]" g GET push/
HP=$(req h POST concerts/ '{"artist":"Push Secret","date":"2022-03-05","rating":2,"visibility":"private"}' | newid)
check "push: Only me stays private" '0' "$(pushed | grep -c rated || true)"
req h POST "rating/?id=$HR" '{"rating":5}' >/dev/null; P=$(pushed)
check "push: a friend rated"        'Pushh Er rated Push Band' "$P"; check "push: opens their rating" "\"post\": $HR" "$P"
req h POST "rating/?id=$HR" '{"rating":4}' >/dev/null; check "push: changing it says nothing" '0' "$(pushed | grep -c rated || true)"
req h POST concerts/ '{"artist":"Push Two","date":"2022-03-06","rating":3}' >/dev/null; P=$(pushed)
check "push: several become one"    'Pushh Er rated 2 shows' "$P"; check "push: which opens their profile" "\"person\": \"$Nh\"" "$P"
req h POST push/ "{\"token\":\"$(phone a)\"}" >/dev/null; req h POST "rating-comments/?id=$GR" '{"body":"Moved"}' >/dev/null
check "push: a phone is one person's" '0' "$(pushed | grep -c Moved || true)"
req g POST push/ "{\"token\":\"$(phone a)\"}" >/dev/null
t "push: logging out"               ' 200' g DELETE "push/?token=$(phone a)"
req h POST "rating-comments/?id=$GR" '{"body":"Gone"}' >/dev/null; check "push: not after that" '0' "$(pushed | grep -c Gone || true)"
req g POST push/ "{\"token\":\"$(phone a)\"}" >/dev/null
mysql_cli "$DB_NAME" -e "UPDATE push_devices SET login_version = login_version - 1 WHERE token = '$(phone a)'"
req h POST "rating-comments/?id=$GR" '{"body":"Old login"}' >/dev/null; check "push: not to an ended login" '0' "$(pushed | grep -c 'Old login' || true)"
req g POST push/ "{\"token\":\"$(phone a)\"}" >/dev/null

# the Android app's
droid() { printf "$1:APA91b%.0s" $(seq 1 12); } # a made-up token
t "push: set up for Android"        '"android":true' g GET push/
t "push: an Android phone"          ' 201' g POST push/ "{\"token\":\"$(droid Tok)\",\"platform\":\"android\"}"
t "push: not one it doesn't say"    ' 422' g POST push/ "{\"token\":\"$(droid Tok)\"}"
t "push: nor an iPhone that isn't"  ' 422' g POST push/ "{\"token\":\"$(phone a)\",\"platform\":\"android\"}"
req h POST "rating-comments/?id=$GR" '{"body":"On both"}' >/dev/null; P=$(pushed)
check "push: on both phones"        '2' "$(echo "$P" | grep -c 'On both')"; check "push: Android, and what it opens" "\"android\": \"$(droid Tok)\"" "$P"; check "push: as text" '"open": "{\"post\":'"$GR"'}"' "$P"
t "push: Android logging out"       ' 200' g DELETE "push/?token=$(droid Tok)"
req h POST "rating-comments/?id=$GR" '{"body":"On one"}' >/dev/null; check "push: then only the other" '1' "$(pushed | grep -c 'On one')"

# the same through a stand-in for Apple's servers, which checks our signature. It knows phone a only on its test server; phone d has deleted the app.
APNS=8791; APNS_API=8792; port_free $APNS && port_free $APNS_API || { APNS=8795; APNS_API=8796; } # the iPhone app's tests use the first two
MOCK_APPLE_PUBLIC_KEY="$D/apple.pub" MOCK_APNS_LOG="$D/apns.log" MOCK_FCM_PUBLIC_KEY="$D/fcm.pub" MOCK_FCM_LOG="$D/fcm.log" "$PHP" -S "127.0.0.1:$APNS" "$ROOT/scripts/mock-providers.php" >> "$ROOT/.dev/api.log" 2>&1 & BG_PIDS+=($!)
openssl genrsa -out "$D/fcm.key" 2048 2>/dev/null; openssl rsa -in "$D/fcm.key" -pubout -out "$D/fcm.pub" 2>/dev/null
"$PHP" -r 'echo json_encode(["project_id" => "mock-project", "client_email" => "push@mock.example.com", "private_key" => file_get_contents($argv[1])]);' "$D/fcm.key" > "$D/fcm.json"; touch "$D/fcm.log"
APNS_KEY="KEY$RANDOM$RANDOM" # a new one each run, like the key itself: the pass made with it is kept in session_dir
{ cat "$CROWDNOTE_CONFIG"; printf '\n[crowdnote]\npush_dir=\napple_team_id=TEAMID1234\napple_app_id=com.example.crowdnote.app\napns_key_id=%s\napns_private_key_file=%s\napns_url=http://127.0.0.1:%s/apns/production\napns_sandbox_url=http://127.0.0.1:%s/apns/sandbox\nfcm_service_account_file=%s\nfcm_url=http://127.0.0.1:%s/fcm\nfcm_token_url=http://127.0.0.1:%s/fcm/token\n' "$APNS_KEY" "$D/apple.p8" $APNS $APNS "$D/fcm.json" $APNS $APNS; } > "$D/apns.cnf"
MAIN_CONFIG="$CROWDNOTE_CONFIG"; export CROWDNOTE_CONFIG="$D/apns.cnf"; start_api $APNS_API; export CROWDNOTE_CONFIG="$MAIN_CONFIG"
MAIN_B="$B"; B="http://127.0.0.1:$APNS_API/api"
req g POST push/ "{\"token\":\"$(phone d)\"}" >/dev/null
req h POST "rating-comments/?id=$GR" '{"body":"By Apple"}' >/dev/null; req z GET me/ >/dev/null
check "apple: signed and delivered" "sandbox $(phone a) 200" "$(cat "$D/apns.log")"; check "apple: with what it says" 'By Apple' "$(cat "$D/apns.log")"
check "apple: remembers which server" 'sandbox' "$(mysql_cli "$DB_NAME" -N -e "SELECT environment FROM push_devices WHERE token = '$(phone a)'")"
check "apple: a deleted app is forgotten" '0' "$(mysql_cli "$DB_NAME" -N -e "SELECT COUNT(*) FROM push_devices WHERE token = '$(phone d)'")"
: > "$D/apns.log"; req h POST "rating-comments/?id=$GR" '{"body":"Again"}' >/dev/null; req z GET me/ >/dev/null
check "apple: straight there next time" '1' "$(grep -c . "$D/apns.log")"
for k in Real gone; do req g POST push/ "{\"token\":\"$(droid $k)\",\"platform\":\"android\"}" >/dev/null; done
req h POST "rating-comments/?id=$GR" '{"body":"By Google"}' >/dev/null; req z GET me/ >/dev/null; P=$(cat "$D/fcm.log")
check "google push: signed"         'pass given' "$P"; check "google push: delivered" "200  {\"token\":\"$(droid Real)\"" "$P"; check "google push: with what it says" 'By Google' "$P"; check "google push: straight away" '"priority":"HIGH"' "$P"
check "google push: a deleted app is forgotten" '0' "$(mysql_cli "$DB_NAME" -N -e "SELECT COUNT(*) FROM push_devices WHERE token = '$(droid gone)'")"
req h POST "rating-comments/?id=$GR" '{"body":"By Google again"}' >/dev/null; req z GET me/ >/dev/null
check "google push: one pass does for both" '1' "$(grep -c pass "$D/fcm.log")"
req g DELETE "push/?token=$(droid Real)" >/dev/null; find "$(sed -n 's/^session_dir=//p' "$CROWDNOTE_CONFIG" | tail -1)" -maxdepth 1 -name 'fcm-*.token' -exec grep -lx mock-pass {} + | xargs rm -f
B="$MAIN_B"; rm -f "$(sed -n 's/^session_dir=//p' "$CROWDNOTE_CONFIG" | tail -1)/apns-$APNS_KEY.jwt"

req g DELETE "friends/?username=$Nh" >/dev/null; t "push: unfriending ends it" '"friends":[]' g GET push/
check "push: for good"              '0' "$(mysql_cli "$DB_NAME" -N -e "SELECT COUNT(*) FROM friend_alerts WHERE friend_id = (SELECT id FROM users WHERE username = '$Nh')")"
GID=$(mysql_cli "$DB_NAME" -N -e "SELECT id FROM users WHERE username = '$Ng'")
for j in g h i; do req $j DELETE account/ '{"password":"push-pass-123"}' >/dev/null; done
check "push: phones go with the account" '0' "$(mysql_cli "$DB_NAME" -N -e "SELECT (SELECT COUNT(*) FROM push_devices WHERE user_id = $GID) + (SELECT COUNT(*) FROM push_settings WHERE user_id = $GID)")"

# Notifications by email and in browsers, and what the site tells by itself (api/lib/notify*.php, web-push.php). G, H and I again;
# the background work only looks at test accounts. Emails are gathered for 10 minutes, so the wait is moved back rather than waited for.
printf 'needaticket_url=http://127.0.0.1:%s/needaticket\n' "$APNS" >> "$D/test.cnf"
for j in g h i; do
  declare "N$j=tester$RANDOM$RANDOM"; n="N$j"
  req $j POST signup/ "{\"username\":\"${!n}\",\"password\":\"tell-pass-123\",\"fname\":\"Tell$j\",\"lname\":\"Er\",\"email\":\"tell-$j@example.com\"}" >/dev/null
  declare "I$j=$(mysql_cli "$DB_NAME" -N -e "SELECT id FROM users WHERE username = '${!n}'")"
done
pushed >/dev/null; pals g h "$Nh" "$Ng"
sql() { mysql_cli "$DB_NAME" -N -e "$1"; }
work() { "$PHP" "$ROOT/api/lib/notify-worker.php" "$@"; }
mailed() { req z GET me/ >/dev/null; cat "$D"/mail/*.txt 2>/dev/null || true; rm -f "$D"/mail/*; }
later() { sql "UPDATE notify_state SET email_since = email_since - INTERVAL 11 MINUTE WHERE user_id IN ($Ig, $Ih, $Ii)"; work emails; sleep 1; } # what comes next is in another second
FIRST=$(cat "$D"/mail/*.txt); CONFIRM=$(grep -l "tell-g@" "$D"/mail/*.txt | xargs grep -oh 'confirm-email#[0-9a-f-]*' | cut -d'#' -f2)
check "confirm: asked at signup"      'Confirm your email for CrowdNote' "$FIRST"
t "settings: need login"              ' 401' z GET notifications/settings/
t "settings: to start with"           '"push":{"likes":true,"comments":true,"photos":true,"requests":true,"invites":true,"forum":true,"chat":true,"prices":true,"reminders":true,"shows":true},"email":{"likes":false,"comments":true,"photos":false,"requests":true,"invites":true,"forum":false,"prices":false,"reminders":false,"shows":true},"address":"tell-g@example.com","confirmed":false,"emails":true' g GET notifications/settings/
t "settings: time zone"               '"status":1' g POST notifications/settings/ '{"time_zone":"America/Vancouver"}'
t "settings: it's known"              '"time_zone":"America\/Vancouver"' g GET me/
t "settings: no such time zone"       ' 422' g POST notifications/settings/ '{"time_zone":"Mars/Base"}'
t "settings: no such channel"         ' 422' g POST notifications/settings/ '{"channel":"fax","settings":{"likes":true}}'
t "settings: nothing made up"         ' 422' g POST notifications/settings/ '{"channel":"email","settings":{"chat":true}}'
t "settings: yes or no"               ' 422' g POST notifications/settings/ '{"channel":"email","settings":{"likes":1}}'

# not before the address is confirmed
rm -f "$D"/mail/*; TG=$(req g POST concerts/ '{"artist":"Tell Band","date":"2022-03-03","rating":4}' | newid)
req h POST "rating-comments/?id=$TG" '{"body":"Before confirming"}' >/dev/null; later >/dev/null; check "email: not to an address nobody confirmed" '' "$(mailed)"; check "email: none was sent" '0' "$(ls "$D/mail" | wc -l | tr -d ' ')"
t "confirm: a made-up link"           ' 410' z POST account/email/confirm/ "{\"token\":\"$Ig-9999999999-$(printf 'a%.0s' $(seq 1 40))\"}"
t "confirm: someone else's id"        ' 410' z POST account/email/confirm/ "{\"token\":\"$Ih-${CONFIRM#*-}\"}"
t "confirm: without logging in"       '"email":"tell-g@example.com"' z POST account/email/confirm/ "{\"token\":\"$CONFIRM\"}"
t "confirm: done"                     '"confirmed":true' g GET notifications/settings/
t "confirm: no need to ask again"     '"confirmed":true' g POST account/email/
sql "DELETE FROM attempts" # every account here was made from one place
t "confirm: another link"             '"confirmed":false' h POST account/email/; for j in 2 3; do req h POST account/email/ >/dev/null; done; t "confirm: not over and over" ' 429' h POST account/email/

# another address: only once the link sent to it is opened
sql "DELETE FROM attempts"; mailed >/dev/null; NE=tester$RANDOM$RANDOM; req em POST signup/ "{\"username\":\"$NE\",\"password\":\"mail-pass-123\",\"fname\":\"Em\",\"lname\":\"Ail\",\"email\":\"typo-e@example.com\"}" >/dev/null
link() { grep -oh 'confirm-email#[0-9a-f-]*' <<< "$1" | cut -d'#' -f2; }
OLDC=$(link "$(mailed)")
t "new email: need login"             ' 401' z POST account/email/ '{"email":"right-e@example.com"}'
t "new email: needs the password"     ' 403' em POST account/email/ '{"email":"right-e@example.com"}'
t "new email: the right one"          ' 403' em POST account/email/ '{"email":"right-e@example.com","password":"nope-pass-123"}'
t "new email: a real address"         ' 422' em POST account/email/ '{"email":"right-e","password":"mail-pass-123"}'
t "new email: not the same"           ' 422' em POST account/email/ '{"email":"TYPO-e@example.com","password":"mail-pass-123"}'
check "new email: nothing sent yet"   '' "$(mailed)"; t "new email: nor changed" '"email":"typo-e@example.com","email_confirmed":false,"new_email":""' em GET account/
t "new email: asked"                  '"new_email":"right-e@example.com"' em POST account/email/ '{"email":"right-e@example.com","password":"mail-pass-123"}'; M=$(mailed); L=$(link "$M")
check "new email: link goes to it"    'To: right-e@example.com' "$M"; check "new email: only to it" '1' "$(grep -c '^To:' <<< "$M")"
t "new email: waits for the link"     '"email":"typo-e@example.com","email_confirmed":false,"new_email":"right-e@example.com"' em GET account/
t "new email: sent again"             '"confirmed":false' em POST account/email/; check "new email: to the new one" 'To: right-e@example.com' "$(mailed)"
t "new email: cancelled"              ' 200' em DELETE account/email/; t "new email: then the link is dead" ' 410' z POST account/email/confirm/ "{\"token\":\"$L\"}"
req em POST account/email/ '{"email":"right-e@example.com","password":"mail-pass-123"}' >/dev/null; L=$(link "$(mailed)"); req z POST password-reset/ "{\"who\":\"$NE\"}" >/dev/null; mailed >/dev/null
t "new email: link opened"            '"email":"right-e@example.com","changed":true' z POST account/email/confirm/ "{\"token\":\"$L\"}"; M=$(mailed)
check "new email: the old one is told" 'To: typo-e@example.com' "$M"; check "new email: but not which" '0' "$(grep -c 'right-e' <<< "$M" || true)"
t "new email: it's theirs, confirmed" '"email":"right-e@example.com","email_confirmed":true,"new_email":""' em GET account/
t "new email: opened twice is fine"   '"changed":false' z POST account/email/confirm/ "{\"token\":\"$L\"}"; t "new email: the old one's link is dead" ' 410' z POST account/email/confirm/ "{\"token\":\"$OLDC\"}"
check "new email: resets sent to the old one are dead" '0' "$(sql "SELECT COUNT(*) FROM password_resets r JOIN users u ON u.id = r.user_id WHERE u.username = '$NE'")"
req em POST account/email/ '{"email":"third-e@example.com","password":"mail-pass-123"}' >/dev/null; L=$(link "$(mailed)"); req em POST account/password/ '{"current":"mail-pass-123","password":"mail-pass-456"}' >/dev/null
t "new email: a new password drops it" ' 410' z POST account/email/confirm/ "{\"token\":\"$L\"}"
for j in 1 2 3 4 5 6 7 8 9 10; do req em POST account/email/ '{"email":"guess-e@example.com","password":"wrong-pass"}' >/dev/null; done; t "new email: no guessing passwords" ' 429' em POST account/email/ '{"email":"guess-e@example.com","password":"wrong-pass"}'
sql "UPDATE users SET password = '' WHERE username = '$NE'"; t "new email: no password to ask for" '"new_email":"fourth-e@example.com"' em POST account/email/ '{"email":"fourth-e@example.com"}'
req em DELETE account/ "{\"username\":\"$NE\"}" >/dev/null; sql "DELETE FROM attempts"

# gathered into one, with links that work
mailed >/dev/null; req h POST "rating-comments/?id=$TG" '{"body":"What a night at evil.example"}' >/dev/null; work emails >/dev/null; check "email: waits first" '0' "$(ls "$D/mail" | wc -l | tr -d ' ')"
req h POST "likes/?kind=rating&id=$TG" >/dev/null; req h POST "stub-invite/?id=$(req h POST concerts/ '{"artist":"Tell Two","date":"2022-04-04"}' | newid)" "{\"username\":\"$Ng\"}" >/dev/null
later >/dev/null; M=$(mailed)
check "email: one for all of it"      'Subject: Tellh Er added you to Tell Two and 1 more' "$M"; check "email: to them" 'To: tell-g@example.com' "$M"; check "email: only one" '1' "$(grep -c '^Subject' <<< "$M")"
check "email: the comment"            'Tellh Er commented on your rating of Tell Band' "$M"; check "email: with its link" "/go?post=$TG" "$M"; check "email: what's typed makes no link" '0' "$(grep -c 'evil\.example' <<< "$M" || true)"
check "email: not likes, to start with" '0' "$(grep -c 'liked' <<< "$M" || true)"; check "email: the mail app's own button" 'List-Unsubscribe-Post: List-Unsubscribe=One-Click' "$M"
later >/dev/null; check "email: once" '0' "$(ls "$D/mail" | wc -l | tr -d ' ')"
req h POST "rating-comments/?id=$TG" '{"body":"Seen already"}' >/dev/null; req g GET notifications/ >/dev/null; later >/dev/null; check "email: not if they came to look" '0' "$(ls "$D/mail" | wc -l | tr -d ' ')"
TK=$(grep -o 'emails#[0-9a-f-]*' <<< "$M" | cut -d'#' -f2)
t "emails link: shows them"           "\"username\":\"$Ng\",\"email\":{\"likes\":false" z POST email-settings/ "{\"token\":\"$TK\"}"
t "emails link: someone else's"       ' 410' z POST email-settings/ "{\"token\":\"$Ih-${TK#*-}\"}"
t "emails link: changes one"          '"comments":false,"photos":false,"requests":true' z POST email-settings/ "{\"token\":\"$TK\",\"settings\":{\"comments\":false}}"
req h POST "rating-comments/?id=$TG" '{"body":"Turned off"}' >/dev/null; later >/dev/null; check "email: off is off" '0' "$(ls "$D/mail" | wc -l | tr -d ' ')"
check "emails link: one click stops all" '"requests":false,"invites":false' "$(curl -s -X POST -d 'List-Unsubscribe=One-Click' "$B/email-settings/?t=$TK")"
t "emails link: stopped"              '"prices":false,"reminders":false,"shows":false' g GET notifications/settings/
t "settings: back on"                 '"email":{"likes":false,"comments":true' g POST notifications/settings/ '{"channel":"email","settings":{"comments":true,"prices":true,"shows":true,"reminders":true}}'

# in a browser
WEB='"keys":{"p256dh":"BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4","auth":"BTBZMqHH6r4Tts7J_aSIgg"}'
AT="https://fcm.googleapis.com/fcm/send/tell-$RANDOM$RANDOM"
t "browser: not just any address"     ' 422' g POST push/browser/ "{\"endpoint\":\"https://evil.example/x\",$WEB}"
t "browser: not inside our network"   ' 422' g POST push/browser/ "{\"endpoint\":\"https://127.0.0.1/x\",$WEB}"
t "browser: a key that's no key"      ' 422' g POST push/browser/ "{\"endpoint\":\"$AT\",\"keys\":{\"p256dh\":\"abc\",\"auth\":\"abc\"}}"
t "browser: signed up"                ' 201' g POST push/browser/ "{\"endpoint\":\"$AT\",$WEB}"
pushed >/dev/null; req h POST "rating-comments/?id=$TG" '{"body":"In a browser"}' >/dev/null; P=$(pushed)
check "browser: is told"              "\"browser\": \"$AT\"" "$P"; check "browser: what it opens" "\"url\": \"/go?post=$TG\"" "$P"; check "browser: what it says" 'In a browser' "$P"
req i POST push/browser/ "{\"endpoint\":\"$AT\",$WEB}" >/dev/null; req h POST "rating-comments/?id=$TG" '{"body":"Next person"}' >/dev/null; check "browser: is one person's" '0' "$(pushed | grep -c 'Next person' || true)"
req g POST push/browser/ "{\"endpoint\":\"$AT\",$WEB}" >/dev/null

# more people hear of a comment, and of being joined
pals g i "$Ni" "$Ng"; for j in h:b i:c; do req ${j%:*} POST push/ "{\"token\":\"$(phone ${j#*:})\"}" >/dev/null; done
pushed >/dev/null; req i POST "rating-comments/?id=$TG" '{"body":"Me too"}' >/dev/null; P=$(pushed)
check "push: whoever commented before" 'Telli Er also commented on Tellg Er’s rating of Tell Band' "$P"; check "push: that's H" "$(phone b)" "$P"; check "push: not the one who wrote it" '0' "$(grep -c "$(phone c)" <<< "$P" || true)"
req g POST "rating-comments/?id=$TG" '{"body":"Thanks"}' >/dev/null; check "push: the owner replied" 'Tellg Er replied on their rating of Tell Band' "$(pushed)"
IV=$(req g GET invites/ | grep -o '"id":[0-9]*' | head -1 | cut -d: -f2); req g POST "invites/?id=$IV" '{"action":"accept"}' >/dev/null; P=$(pushed)
check "push: joined"                  'Tellg Er accepted your invite to Tell Two' "$P"; check "push: joined, to who asked" "$(phone b)" "$P"

# a show's page: forum, chat and prices
FY=$(($(date +%Y) + 1)); for j in g h i; do req $j POST concerts/ "{\"artist\":\"Tell Three\",\"date\":\"$FY-05-05\",\"location\":\"Zz Hall, Zzcity\"}" | newid > "$D/tell-$j"; done
TP=$(req g GET "show-pages/?concert=$(cat "$D/tell-g")" | grep -o '"id":[0-9]*' | cut -d: -f2); for j in h i; do req $j GET "festival-page/?id=$TP" >/dev/null; done
TT=$(req g POST "festival-page/posts/?id=$TP" '{"kind":"topic","title":"Where to park?","body":""}' | newid2)
req h POST "festival-page/posts/?id=$TP" "{\"kind\":\"reply\",\"topic\":$TT,\"body\":\"By the river\"}" >/dev/null; P=$(pushed)
check "push: a reply to your topic"   'Tellh Er replied to “Where to park?”' "$P"; check "push: opens the topic" "festival_page=$TP&topic=$TT&show=1" "$P"
req i POST "festival-page/posts/?id=$TP" "{\"kind\":\"reply\",\"topic\":$TT,\"body\":\"Or the mall\"}" >/dev/null; check "push: and to whoever replied" 'Telli Er also replied to “Where to park?”' "$(pushed)"
t "bell: a reply after yours"         '"kind":"forum_also"' h GET notifications/
chat() { req $1 POST "festival-page/posts/?id=$TP" "{\"kind\":\"chat\",\"body\":\"$2\"}" >/dev/null; }
chat g "First one"; check "push: chat, not to people who never opened it" '0' "$(pushed | grep -c 'First one' || true)"
req h GET "festival-page/posts/?id=$TP&kind=chat" >/dev/null; chat g "Second one"; P=$(pushed); check "push: chat"  'Tellg Er in the Tell Three chat' "$P"; check "push: opens the chat" '"chat": true' "$P"
chat g "Third one"; check "push: chat, then quiet until they've read it" '0' "$(pushed | grep -c 'Third one' || true)"

sql "INSERT INTO festival_pages (kind, name_key, year, date, place_key, created_at, facts) VALUES ('show', 'zzband live', $FY, '$FY-09-09', 'zzcity', UTC_TIMESTAMP(), '{\"name\":\"Zzband Live\",\"location\":\"Zz Arena, Zzcity\",\"date\":\"$FY-09-09\",\"cover_img\":\"\"}')"
TW=$(sql "SELECT MAX(id) FROM festival_pages WHERE name_key = 'zzband live' AND date = '$FY-09-09'")
req g POST "festival-page/watch/?id=$TW" >/dev/null; work prices >/dev/null
check "price: counted from the first one seen" '113.38 USD 1' "$(sql "SELECT price, currency, with_fees FROM show_watches WHERE page_id = $TW" | tr '\t' ' ')"
check "price: the first one is no news" '0' "$(pushed | grep -c dropped || true)"
sql "UPDATE show_watches SET price = 120 WHERE page_id = $TW"; work prices >/dev/null; check "price: a little less is no news" '0' "$(pushed | grep -c dropped || true)"
sql "UPDATE show_watches SET price = 151.17 WHERE page_id = $TW"; check "price: one is told" '"prices":1' "$(work prices)"; P=$(pushed)
check "price: what it says"           'Zzband Live tickets dropped to $113.38 USD' "$P"; check "price: from what, and whose it is" 'Down 25% from $151.17 USD on StubHub, for Sep 9 at Zz Arena, Zzcity. Price from NeedATicket.' "$P"; check "price: opens the show's page" "/go?festival_page=$TW&show=1" "$P"
t "bell: a price drop"                '"kind":"price_drop"' g GET notifications/
sql "UPDATE show_watches SET price = 300 WHERE page_id = $TW"; check "price: not twice in a day" '"prices":0' "$(work prices)"
sql "UPDATE show_watches SET told_at = told_at - INTERVAL 1 DAY, price_at = price_at - INTERVAL 31 DAY WHERE page_id = $TW"; check "price: not from one older than 30 days" '"prices":0' "$(work prices)"
check "price: starts again from now"  '113.38' "$(sql "SELECT price FROM show_watches WHERE page_id = $TW")"

# reminders, at noon or so wherever that is now
ZONE=$("$PHP" -r '$h = (int) gmdate("G"); $o = 12 - $h; echo $o === 0 ? "UTC" : "Etc/GMT" . ($o > 0 ? "-$o" : "+" . -$o);')
day() { "$PHP" -r '$d = new DateTime("now", new DateTimeZone($argv[1])); echo $d->modify($argv[2])->format("Y-m-d");' "$ZONE" "$1"; }
sql "UPDATE notify_state SET time_zone = '$ZONE' WHERE user_id = $Ig"
RT=$(req g POST concerts/ "{\"artist\":\"Tell Today\",\"date\":\"$(day today)\",\"location\":\"Zz Club, Zzcity\"}" | newid); RY=$(req g POST concerts/ "{\"artist\":\"Tell Yesterday\",\"date\":\"$(day yesterday)\"}" | newid)
req g POST concerts/ "{\"artist\":\"Tell Tomorrow\",\"date\":\"$(day tomorrow)\"}" >/dev/null; req g POST push/ "{\"token\":\"$(phone a)\"}" >/dev/null; pushed >/dev/null
check "reminders: today and yesterday" '"reminders":2' "$(work reminders)"; P=$(pushed)
check "reminders: today"              'Tell Today tonight' "$P"; check "reminders: where" 'At Zz Club. Have a great show!' "$P"; check "reminders: yesterday" 'How was Tell Yesterday?' "$P"
check "reminders: not to iPhones, which have their own" '0' "$(grep -c "$(phone a)" <<< "$P" || true)"
check "reminders: once"               '"reminders":0' "$(work reminders)"
B2=$(req g GET notifications/); check "bell: a show today" '"kind":"show_day"' "$B2"; check "bell: rate it" '"kind":"rate_show"' "$B2"
req g POST "rating/?id=$RY" '{"rating":4}' >/dev/null; req g DELETE "concert/?id=$RT" >/dev/null; check "bell: gone once rated, or deleted" '0' "$(req g GET notifications/ | grep -c 'rate_show\|show_day' || true)"
sql "UPDATE notify_state SET time_zone = '$("$PHP" -r '$h = (int) gmdate("G"); $o = 3 - $h; if ($o < -12) $o += 24; echo $o === 0 ? "UTC" : "Etc/GMT" . ($o > 0 ? "-$o" : "+" . -$o);')' WHERE user_id = $Ig"
req g POST concerts/ "{\"artist\":\"Tell Night\",\"date\":\"$(day today)\"}" >/dev/null; check "reminders: not at night" '"reminders":0' "$(work reminders)"
sql "UPDATE notify_state SET time_zone = '$ZONE' WHERE user_id = $Ig"

# new shows near them. What Discover found is put in by hand.
found() { "$PHP" -r 'require $argv[1] . "/api/lib/bootstrap.php"; require $argv[1] . "/api/lib/discover.php";
  $shows = array_map(fn ($n) => ["id" => $n, "key" => artist_key($n), "artist" => $n, "date" => $argv[3], "venue" => "Zz Hall", "city" => "Zzcity", "more_dates" => 0], array_slice($argv, 4));
  db()->prepare("REPLACE INTO discover_cache (user_id, built_at, payload) VALUES (?, ?, ?)")->execute([$argv[2], utc_now(), json_encode(["sig" => taste_signature((int) $argv[2]), "taste" => ["artists" => [], "sounds" => []], "sections" => ["favorites" => $shows, "sound" => []]])]);' "$ROOT" "$Ig" "$FY-06-01" "$@"; }
near() { sql "UPDATE notify_state SET shows_checked_at = shows_checked_at - INTERVAL 1 DAY WHERE user_id = $Ig"; work shows; }
sql "INSERT INTO user_areas (user_id, label, lat, lng, radius_km) VALUES ($Ig, 'Zzcity', 45, -73, 50)"
if grep -q '^ticketmaster_key=.' "$D/test.cnf"; then
  found "Zz One"; check "new shows: the first time, nothing" '"shows":0' "$(work shows)"
  found "Zz One" "Zz Two"; check "new shows: one is told" '"shows":1' "$(near)"; P=$(pushed); check "new shows: who" 'Zz Two is coming near you' "$P"; check "new shows: when and where" 'June 1 at Zz Hall, Zzcity.' "$P"; check "new shows: opens Discover" '/go?discover=1' "$P"
  check "new shows: once" '"shows":0' "$(near)"
fi
sql "UPDATE users SET bell_seen_at = NULL WHERE id = $Ig"; req g POST notifications/settings/ '{"channel":"email","settings":{"comments":false}}' >/dev/null; mailed >/dev/null; sql "UPDATE notify_state SET emailed_until = NULL, email_since = UTC_TIMESTAMP() - INTERVAL 20 MINUTE WHERE user_id = $Ig"; work emails >/dev/null; M=$(mailed)
check "email: a price, with whose it is" 'Price from NeedATicket: https://needaticket.net/events/zzband-live-zzcity' "$M"

req g DELETE push/browser/ "{\"endpoint\":\"$AT\"}" >/dev/null; check "browser: signed off" '0' "$(sql "SELECT COUNT(*) FROM web_push WHERE user_id = $Ig")"
req g POST push/browser/ "{\"endpoint\":\"$AT\",$WEB}" >/dev/null
for j in g h i; do req $j DELETE account/ '{"password":"tell-pass-123"}' >/dev/null; done; sql "DELETE FROM festival_pages WHERE id = $TW"
check "notifications: all go with the account" '0' "$(sql "SELECT (SELECT COUNT(*) FROM web_push WHERE user_id = $Ig) + (SELECT COUNT(*) FROM email_settings WHERE user_id = $Ig) + (SELECT COUNT(*) FROM notify_state WHERE user_id = $Ig) + (SELECT COUNT(*) FROM user_alerts WHERE user_id = $Ig) + (SELECT COUNT(*) FROM known_shows WHERE user_id = $Ig)")"
sed -i '' '/^needaticket_url=/d' "$D/test.cnf"

sed -i '' '/^mail_dir=/d' "$D/test.cnf"
t "email: not set up"               ' 503' b POST "$(EI)" '{"email":"more@example.com"}'

# Videos made smaller in the background. Needs an ffmpeg with H.264 (ffmpeg_path and ffprobe_path in the config).
if [ -x "$FFMPEG" ] && [ -x "$FFPROBE" ]; then
  printf 'ffmpeg_path=%s\nffprobe_path=%s\n' "$FFMPEG" "$FFPROBE" >> "$D/test.cnf" # read on every request
  T="$D/uploads/media/tmp"
  clip() { "$FFMPEG" -nostdin -v error -y -f lavfi -i "testsrc2=s=$1:r=$2:d=$3" -f lavfi -i "sine=d=$3" -c:v libx264 -preset ultrafast -c:a aac -metadata location=+45.5-73.6/ "${@:5}" "$4"; }
  item() { req a GET "stub-media/?id=$MC" | grep -oE "\{\"id\":$1,[^}]*" || true; }
  until_ready() { local i; for i in $(seq 1 90); do item "$1" | grep -q '"status":"processing"' || return 0; sleep 0.5; done; }
  probe() { "$FFPROBE" -v error -of default=nw=1:nk=1 "$@" | tr '\n' ' '; }
  clip 1280x720 60 12 "$D/big.mov" -pix_fmt yuv422p   # not a format browsers play, and 60 frames a second
  clip 640x360 30 2 "$D/small.mp4" -pix_fmt yuv420p
  clip 320x180 10 125 "$D/long.mp4" -pix_fmt yuv420p
  MC=$(req a POST concerts/ '{"artist":"Video Band","date":"2024-03-04","location":"The Venue, Toronto"}' | sed -E 's/.*"id":([0-9]+).*/\1/')
  check "video: small one ready at once" '"status":"ready"' "$(media_up a "$MC" video "$D/small.mp4")"
  check "video: over 2 minutes"          'up to 2 minutes' "$(media_up a "$MC" video "$D/long.mp4")"
  R=$(media_up a "$MC" video "$D/big.mov"); VID=$(echo "$R" | sed -E 's/.*"item":\{"id":([0-9]+).*/\1/')
  check "video: queued"                  '"status":"processing","file":""' "$R"
  VT=$(echo "$R" | sed -E 's/.*"thumb":"([0-9a-f]+\.webp)".*/\1/')
  check "video: thumbnail meanwhile"     ' 200' "$(curl -s -b "$D/a" -o /dev/null -w ' %{http_code}' "$B/media/?f=$VT")"
  check "video: thumbnail only for the stub" ' 404' "$(curl -s -b "$D/b" -o /dev/null -w ' %{http_code}' "$B/media/?f=$VT")"
  # stopped after its first piece: the next look at the show carries on from there
  for _ in $(seq 1 600); do [ -f "$T/$VID.pieces/0000.mp4" ] && break; sleep 0.1; done
  WORKER=$(lsof -t "$T/worker.lock" 2>/dev/null | head -1 || true)
  if [ -n "$WORKER" ]; then kill -9 "$WORKER" 2>/dev/null || true; pkill -9 -f "$T/$VID.pieces" || true; fi # the worker, then its ffmpeg
  FIRST=$(stat -f %m%i "$T/$VID.pieces/0000.mp4" 2>/dev/null || echo gone)
  check "video: worker was stopped"      '1' "$([ -n "$WORKER" ] && [ -f "$T/$VID.src" ] && echo 1)"
  check "video: progress"                '"progress":0.5' "$(item "$VID")"
  for _ in $(seq 1 100); do [ -f "$T/$VID.pieces/0001.mp4.part" ] && break; sleep 0.1; done
  check "video: first piece kept"        "$FIRST" "$(stat -f %m%i "$T/$VID.pieces/0000.mp4" 2>/dev/null || echo redone)"
  until_ready "$VID"; R=$(item "$VID"); VF=$(echo "$R" | fileof)
  check "video: ready"                   '"status":"ready"' "$R"
  check "video: H.264, 30 a second, every frame" 'h264 1280 720 yuv420p 30/1 360 ' "$(probe -select_streams v -count_frames -show_entries stream=codec_name,width,height,pix_fmt,avg_frame_rate,nb_read_frames "$D/uploads/media/$VF")"
  check "video: sound kept"              'aac' "$(probe -select_streams a -show_entries stream=codec_name "$D/uploads/media/$VF")"
  check "video: location dropped"        '0' "$("$FFPROBE" -v error -show_format "$D/uploads/media/$VF" | grep -c '45.5' || true)"
  check "video: original deleted"        '0' "$(ls "$T" | grep -c "^$VID\." || true)"
  R=$(media_up a "$MC" video "$D/big.mov"); VID=$(echo "$R" | sed -E 's/.*"item":\{"id":([0-9]+).*/\1/')
  t "video: removed part way"            'Removed' a DELETE "stub-media/?media=$VID"
  for _ in $(seq 1 100); do [ -z "$(lsof -t "$T/worker.lock" 2>/dev/null || true)" ] && break; sleep 0.2; done
  check "video: nothing left behind"     '0' "$(ls "$T" | grep -c "^$VID\." || true)"
  t "video: clean up"                    'Concert deleted' a DELETE "concert/?id=$MC"
  grep -vE '^ff(mpeg|probe)_path=' "$D/test.cnf" > "$D/test2.cnf"; cat "$D/test2.cnf" > "$D/test.cnf"
else
  echo "skip videos made smaller: no ffmpeg_path and ffprobe_path in $CROWDNOTE_CONFIG"
fi

# Festival pages: one for everyone who adds the same festival, with a forum, tips, a chat and what to know before going.
cp "$D/test.cnf" "$D/before-fp.cnf"; grep -v '^ticketmaster_key=' "$D/before-fp.cnf" > "$D/fp.cnf"
printf 'geocoding_url=http://127.0.0.1:%s/geocode\nforecast_url=http://127.0.0.1:%s/forecast\nweather_archive_url=http://127.0.0.1:%s/archive\nticketmaster_url=http://127.0.0.1:%s/ticketmaster\nticketmaster_key=mock-tm-key\n' "$SPOTIFY_MOCK" "$SPOTIFY_MOCK" "$SPOTIFY_MOCK" "$SPOTIFY_MOCK" >> "$D/fp.cnf"; cat "$D/fp.cnf" > "$D/test.cnf"
FPU=(); for j in fa fb fc fd; do
  N=tester$RANDOM$RANDOM; FPU+=("$N")
  req $j POST signup/ "{\"username\":\"$N\",\"password\":\"festival-pass\",\"fname\":\"Fest\",\"lname\":\"$j\",\"email\":\"$j@example.com\"}" >/dev/null
done
FY=$(( $(date -u +%Y) + 1 ))
fpage() { # jar name start end location → the festival's id and its page's
  local id; id=$(req $1 POST festivals/ "{\"festival\":\"$2\",\"start_date\":\"$3\",\"end_date\":\"$4\",\"location\":\"$5\"}" | sed -E 's/.*"id":([0-9]+).*/\1/')
  echo "$id $(req $1 GET "festival/?id=$id" | sed -E 's/.*"page_id":([0-9]+).*/\1/')"
}
read FA PG <<< "$(fpage fa "ZZFEST $FY" $FY-07-30 $FY-08-01 "Zz Park, Zzcity")"
t "festival page: yours opens"         "\"name\":\"ZZFEST $FY\"" fa GET "festival-page/?id=$PG"
t "festival page: private while only yours" ' 404' fb GET "festival-page/?id=$PG"
t "festival page: not found by others" '{"festivals":[]}' fb GET "festival-pages/?q=zzfest"
t "festival page: found by you"        "\"id\":$PG," fa GET "festival-pages/?q=zzfest"
t "festival page: needs login"         ' 401' nobody GET "festival-page/?id=$PG"
read FB PB <<< "$(fpage fb "Zzfest Music & Arts Festival" $FY-08-01 $FY-08-01 "Zzcity")"
check "festival page: same one, named differently" "$PG" "$PB"
read _ PO <<< "$(fpage fd "ZZFEST" $FY-07-30 $FY-08-01 "Zzberlin")"
check "festival page: the same days elsewhere" "$PG" "$PO"
read _ PP <<< "$(fpage fd "ZZFEST" $FY-03-20 $FY-03-21 "Zzsantiago")"
check "festival page: another city's is its own" '1' "$([ "$PP" != "$PG" ] && echo 1)"
read _ PE <<< "$(fpage fa "Zzfest" 2024-08-02 2024-08-04 "Zz Park, Zzcity")"
check "festival page: another year is its own" '1' "$([ "$PE" != "$PG" ] && echo 1)"
t "festival page: other years"         "\"editions\":[{\"id\":$PE,\"name\":\"Zzfest\"" fa GET "festival-page/?id=$PG"
check "festival page: not ones only someone else has" '"editions":[]' "$(req fb GET "festival-page/?id=$PG")"
R=$(req fc GET "festival-page/?id=$PG")
check "festival page: open to all now" '"going":3' "$R"
check "festival page: never who"       '0' "$(grep -cE "${FPU[0]}|${FPU[1]}|Fest" <<< "$R" || true)"
check "festival page: not added yet"   '"mine":null' "$R"
t "festival search: by year"           "\"id\":$PG," fc GET "festival-pages/?q=zzfest+$FY"
t "festival search: only a year"       '{"festivals":[]}' fc GET "festival-pages/?q=$FY"
t "festival search: wildcards are text" '{"festivals":[]}' fc GET "festival-pages/?q=%25%25%25"
mysql_cli "$DB_NAME" -e "UPDATE festivals SET cover_img = 'https://example.com/mine.jpg' WHERE id = $FA"
t "festival page: your own photo"      'mine.jpg' fa GET "festival-page/?id=$PG"
check "festival page: not to strangers" '"cover_img":""' "$(req fc GET "festival-page/?id=$PG")"

# two friends on one stub are one group: still private
read SA PS <<< "$(fpage fa "ZZ Backyard Do" $FY-05-01 $FY-05-01 "Zzcity")"
read SB _ <<< "$(fpage fb "ZZ Backyard Do" $FY-05-01 $FY-05-01 "Zzcity")"
mysql_cli "$DB_NAME" -e "INSERT INTO stubs (created_by, created_at) SELECT user_id, UTC_TIMESTAMP() FROM festivals WHERE id = $SA; UPDATE festivals SET stub_id = (SELECT MAX(id) FROM stubs) WHERE id IN ($SA, $SB)"
t "festival page: friends' own do is private" ' 404' fc GET "festival-page/?id=$PS"
t "festival page: who's with you"      "\"with\":[{\"username\":\"${FPU[1]}\"" fa GET "festival-page/?id=$PS"

# before you go
R=$(req fc GET "festival-page/info/?id=$PG")
check "festival info: usual weather"   '"weather":{"kind":"usual","high":26,"low":14,"wet":10,"years":3}' "$R"
check "festival info: tickets, right town" "\"artists\":[\"ZZ Headliner\",\"ZZ Opener\"]" "$R"
SOON=$(date -u -v+3d +%F 2>/dev/null || date -u -d '+3 days' +%F); SOON2=$(date -u -v+4d +%F 2>/dev/null || date -u -d '+4 days' +%F)
read SF PF <<< "$(fpage fa "Zzsoon" $SOON $SOON2 "Zzcity")"
t "festival info: forecast"            "{\"kind\":\"forecast\",\"days\":[{\"date\":\"$SOON\",\"high\":26,\"low\":14,\"rain\":40,\"code\":61}" fa GET "festival-page/info/?id=$PF"
check "festival info: not on sale"     '"tickets":null' "$(req fa GET "festival-page/info/?id=$PF")"
read _ PU <<< "$(fpage fa "Zznowhere" $SOON $SOON "Zzatlantis")"
t "festival info: unknown place"       '{"weather":null,"tickets":null}' fa GET "festival-page/info/?id=$PU"
t "festival lineup: who played"        '"artist":"ZZ Headliner"' fa GET "festival-page/lineup/?id=$PE&date=2024-08-02"
check "festival lineup: not the clubs" '0' "$(req fa GET "festival-page/lineup/?id=$PE&date=2024-08-02" | grep -c 'Club Act' || true)"
read ZC PC <<< "$(fpage fd "ZZ Clubs" 2024-09-01 2024-09-01 "Zzclubs")"
t "festival lineup: only who played in town" '{"artists":[],"available":true}' fd GET "festival-page/lineup/?id=$PC&date=2024-09-01"
check "lineup: a day without the festival"  '0 2' "$(R=$(req fd GET "festival/lineup/?id=$ZC&date=2024-09-01"); echo "$(grep -o '"here":true' <<< "$R" | wc -l | tr -d ' ') $(grep -o '"here":false' <<< "$R" | wc -l | tr -d ' ')")"
read _ PT <<< "$(fpage fd "ZZ Twice" 2024-09-01 2024-09-01 "Zzclubs")"; fpage fd "ZZ Twice 2024" 2024-09-05 2024-09-06 "Zzclubs" >/dev/null
t "festival page: added twice, the latest dates" '"start_date":"2024-09-05","end_date":"2024-09-06"' fd GET "festival-page/?id=$PT"
t "festival lineup: not yet"           ' 422' fa GET "festival-page/lineup/?id=$PG&date=$FY-07-30"

# packing
t "packing: the usual one"             '{"items":null}' fa GET "festival-page/packing/?id=$PG"
t "packing: saved"                     '"status":1' fa POST "festival-page/packing/?id=$PG" '{"items":[{"text":"Tent 🎪","done":true},{"text":"Boots","done":false}]}'
t "packing: kept"                      '"text":"Boots","done":false' fa GET "festival-page/packing/?id=$PG"
t "packing: yours alone"               '{"items":null}' fb GET "festival-page/packing/?id=$PG"
t "packing: only if you're going"      ' 403' fc GET "festival-page/packing/?id=$PG"
t "packing: a nameless thing"          ' 422' fa POST "festival-page/packing/?id=$PG" '{"items":[{"text":" "}]}'

# the forum
FP="festival-page/posts/?id=$PG"
R=$(req fa POST "$FP" '{"kind":"topic","title":"Shuttle from downtown?","body":"Does it run late?"}'); check "forum: topic" ' 201' "$R"; TO=$(sed -E 's/.*"post":\{"id":([0-9]+).*/\1/' <<< "$R")
t "forum: needs a title"               'Give it a title' fa POST "$FP" '{"kind":"topic","body":"x"}'
t "forum: read by anyone"              '"title":"Shuttle from downtown?"' fc GET "$FP&kind=topic"
check "forum: a stranger's username isn't given" '"username":"","fname":"Fest","lname":"fa"' "$(req fc GET "$FP&kind=topic")"
t "forum: write only if you're going"  ' 403' fc POST "$FP" "{\"kind\":\"reply\",\"topic\":$TO,\"body\":\"hi\"}"
R=$(req fb POST "$FP" "{\"kind\":\"reply\",\"topic\":$TO,\"body\":\"Until 1 am\"}"); check "forum: reply" ' 201' "$R"; RE=$(sed -E 's/.*"post":\{"id":([0-9]+).*/\1/' <<< "$R")
t "forum: the reply"                   '"replies":[{"id":'"$RE" fc GET "$FP&topic=$TO"
t "forum: counted"                     '"replies":1,"mine":true' fa GET "$FP&kind=topic"
t "forum: search, words in any order" "\"id\":$TO,\"kind\":\"topic\"" fc GET "$FP&kind=topic&q=downtown+SHUTTLE"
t "forum: search, in a reply"          "\"id\":$TO,\"kind\":\"topic\"" fc GET "$FP&kind=topic&q=until+shuttle"
t "forum: search, all the words"       '"posts":[]' fc GET "$FP&kind=topic&q=shuttle+zebra"
t "forum: search, wildcards are text"  '"posts":[]' fc GET "$FP&kind=topic&q=%25"
t "forum: a reply isn't a topic"       ' 404' fa POST "$FP" "{\"kind\":\"reply\",\"topic\":$RE,\"body\":\"x\"}"
t "forum: not from another page"       ' 404' fa GET "festival-page/posts/?id=$PE&topic=$TO"
t "bell: a reply to your topic"        "\"kind\":\"festival_reply\"" fa GET notifications/
check "bell: opens it"                 "\"open\":{\"festival_page\":$PG,\"topic\":$TO}" "$(req fa GET notifications/)"
t "forum: like"                        '"likes":1,"liked":true' fc POST "likes/?kind=festival_post&id=$TO"
t "forum: not your own"                ' 422' fa POST "likes/?kind=festival_post&id=$TO"
check "bell: liked, by someone"        '"kind":"like_post"' "$(req fa GET notifications/)"

# tips
req fa POST "$FP" '{"kind":"tip","section":"food","body":"Free water by the main gate"}' >/dev/null
R=$(req fb POST "$FP" '{"kind":"tip","section":"travel","body":"Take the yellow line"}'); TI=$(sed -E 's/.*"post":\{"id":([0-9]+).*/\1/' <<< "$R")
t "tips: about something"              ' 422' fa POST "$FP" '{"kind":"tip","section":"zz","body":"x"}'
req fa POST "likes/?kind=festival_post&id=$TI" >/dev/null; req fa POST "$FP" '{"kind":"tip","section":"bring","body":"Earplugs"}' >/dev/null
t "tips: the most helpful first"       "{\"posts\":[{\"id\":$TI," fc GET "$FP&kind=tip"

# the chat
R=$(req fa POST "$FP" '{"kind":"chat","body":"Anyone driving from Ottawa?"}'); check "chat: said" ' 201' "$R"; C1=$(sed -E 's/.*"post":\{"id":([0-9]+).*/\1/' <<< "$R")
t "chat: new for others"               '"chat_new":1' fb GET "festival-page/?id=$PG"
t "chat: not for you"                  '"chat_new":0' fa GET "festival-page/?id=$PG"
t "chat: only people going"            ' 403' fc GET "$FP&kind=chat"
t "chat: nor said by others"           ' 403' fc POST "$FP" '{"kind":"chat","body":"hi"}'
t "chat: hidden ones can't be liked"   ' 404' fc POST "likes/?kind=festival_post&id=$C1"
t "chat: read"                         '"body":"Anyone driving from Ottawa?"' fb GET "$FP&kind=chat"
t "chat: not new any more"             '"chat_new":0' fb GET "festival-page/?id=$PG"
FAID="(SELECT id FROM users WHERE username = '${FPU[0]}')"
mysql_cli "$DB_NAME" -e "INSERT INTO festival_posts (page_id, user_id, kind, body, created_at) SELECT $PG, $FAID, 'chat', CONCAT('line ', seq), UTC_TIMESTAMP() FROM (SELECT @n := @n + 1 AS seq FROM information_schema.COLLATIONS, (SELECT @n := 0) z LIMIT 60) s"
R=$(req fb GET "$FP&kind=chat"); check "chat: the latest 50" '50 more' "$(grep -o '"kind":"chat"' <<< "$R" | wc -l | tr -d ' ') $(grep -q '"more":true' <<< "$R" && echo more)"
FIRST=$(sed -E 's/^\{"posts":\[\{"id":([0-9]+).*/\1/' <<< "$R"); check "chat: the ones before" '11 false' "$(R=$(req fb GET "$FP&kind=chat&before=$FIRST"); echo "$(grep -o '"kind":"chat"' <<< "$R" | wc -l | tr -d ' ') $(sed -E 's/.*"more":([a-z]+).*/\1/' <<< "$R")")"
for i in $(seq 1 20); do req fb POST "$FP" '{"kind":"chat","body":"again"}' >/dev/null; done
t "chat: not too fast"                 ' 429' fb POST "$FP" '{"kind":"chat","body":"again"}'

# deleting, reporting and blocking
t "festival post: not someone else's"  ' 404' fb DELETE "$FP&post=$TO"
t "festival post: report"              ' 201' fc POST report/ "{\"kind\":\"festival_post\",\"id\":$RE,\"reason\":\"spam\"}"
req fa POST report/ "{\"kind\":\"festival_post\",\"id\":$RE,\"reason\":\"spam\"}" >/dev/null; req fd POST report/ "{\"kind\":\"festival_post\",\"id\":$RE,\"reason\":\"spam\"}" >/dev/null
check "festival post: hidden after three" '"replies":[]' "$(req fa GET "$FP&topic=$TO")"
t "festival post: its writer still sees it" '"body":"Until 1 am"' fb GET "$FP&topic=$TO"
t "festival post: block a stranger"    ' 201' fb POST blocks/ "{\"festival_post\":$TO}"
check "festival post: blocked, gone"   '"posts":[]' "$(req fb GET "$FP&kind=topic")"
t "festival post: nor the thread"      ' 404' fb GET "$FP&topic=$TO"
t "festival post: nor written to"      ' 404' fb POST "$FP" "{\"kind\":\"reply\",\"topic\":$TO,\"body\":\"x\"}"
check "festival post: they don't see you" '0' "$(req fa GET "$FP&kind=tip" | grep -c 'yellow line' || true)"
t "forum: delete yours"                'Deleted' fa DELETE "$FP&post=$TO"
check "forum: replies and likes go too" '0 0' "$(mysql_cli "$DB_NAME" -N -e "SELECT (SELECT COUNT(*) FROM festival_posts WHERE id IN ($TO, $RE)), (SELECT COUNT(*) FROM likes WHERE kind = 'festival_post' AND target_id = $TO)" | tr '\t' ' ')"

# ratings from it, and changing or leaving it
req fa POST "festival/sets/?id=$(mysql_cli "$DB_NAME" -N -e "SELECT id FROM festivals WHERE page_id = $PE")" '{"add":[{"artist":"ZZ Rated Set","date":"2024-08-02"}]}' >/dev/null
SETID=$(mysql_cli "$DB_NAME" -N -e "SELECT id FROM concerts WHERE artist = 'ZZ Rated Set' AND user_id = $FAID")
req fa POST "rating/?id=$SETID" '{"rating":4.5,"rating_note":"Loud"}' >/dev/null
t "festival page: its shows' ratings"  '"average":4.5,"count":1,"posts":[{"id":'"$SETID" fa GET "festival-page/?id=$PE"
mysql_cli "$DB_NAME" -e "UPDATE festivals SET chat_seen_id = 5 WHERE id = $FA"
req fa POST "festival/?id=$FA" "{\"festival\":\"Zzrenamed\",\"start_date\":\"$FY-07-30\",\"end_date\":\"$FY-08-01\",\"location\":\"Zzcity\",\"cover_img\":\"\"}" >/dev/null
check "festival page: renamed, moved"  "1" "$(mysql_cli "$DB_NAME" -N -e "SELECT page_id <> $PG AND chat_seen_id = 0 FROM festivals WHERE id = $FA")"
t "festival page: left the chat"       ' 403' fa GET "$FP&kind=chat"
req fd DELETE "festival/?id=$(mysql_cli "$DB_NAME" -N -e "SELECT id FROM festivals WHERE page_id = $PP")" >/dev/null
check "festival page: gone with the last" '0' "$(mysql_cli "$DB_NAME" -N -e "SELECT COUNT(*) FROM festival_pages WHERE id = $PP")"
req fa DELETE account/ '{"password":"festival-pass"}' >/dev/null
check "festival posts: go with the account" '0' "$(mysql_cli "$DB_NAME" -N -e "SELECT COUNT(*) FROM festival_posts WHERE body LIKE 'line %' OR body = 'Earplugs'")"
# Show pages: the same for one concert, with what tickets cost.
printf 'needaticket_url=http://127.0.0.1:%s/needaticket\n' "$SPOTIFY_MOCK" >> "$D/test.cnf"
SPU=(); for j in sa sb sc sd; do
  N=tester$RANDOM$RANDOM; SPU+=("$N")
  req $j POST signup/ "{\"username\":\"$N\",\"password\":\"show-pass\",\"fname\":\"Show\",\"lname\":\"$j\",\"email\":\"$j@example.com\"}" >/dev/null
done
sadd() { req $1 POST concerts/ "{\"artist\":\"$2\",\"date\":\"$3\",\"location\":\"$4\",\"visibility\":\"${5:-public}\"}" | sed -E 's/.*"id":([0-9]+).*/\1/'; } # jar artist date place → its id
spage() { req $1 GET "show-pages/?concert=$2" | sed -E 's/.*"id":([0-9]+).*/\1/'; } # jar concert → its page's id
SA=$(sadd sa "Zzband Live" $FY-09-09 "Zz Arena, Zzcity"); SP=$(spage sa $SA); PR="festival-page/prices/?id=$SP"
t "show page: yours opens"             '"kind":"show","name":"Zzband Live"' sa GET "festival-page/?id=$SP"
t "show page: private while only yours" ' 404' sb GET "festival-page/?id=$SP"
t "show page: nor its prices"          ' 404' sb GET "$PR"
t "show page: not someone else's concert" ' 404' sb GET "show-pages/?concert=$SA"
t "show page: needs login"             ' 401' nobody GET "show-pages/"
SDP=$(sadd sd "Zzband Live" $FY-09-09 "Zzcity" private); check "show page: same one, only the city" "$SP" "$(spage sd $SDP)"
t "show page: an only-me show doesn't open it" ' 404' sb GET "festival-page/?id=$SP"
check "show page: nor count for others" '"going":1' "$(req sa GET "festival-page/?id=$SP")"
SB=$(sadd sb "ZZBAND LIVE" $FY-09-09 "Zz Arena"); check "show page: same one, only the venue" "$SP" "$(spage sb $SB)"
t "show page: open to everyone now"    '"going":2},"mine":null' sc GET "festival-page/?id=$SP"
SO=$(sadd sb "Zzband Live" $FY-09-09 "Other Hall, Zzelsewhere"); check "show page: another city's is another" 'yes' "$([ "$(spage sb $SO)" != "$SP" ] && echo yes)"
t "show page: not in festival search"  '{"festivals":[]}' sa GET "festival-pages/?q=zzband"

# from Ticketmaster
R=$(req sc GET "show-pages/?artist=Zzband%20Live")
check "coming shows: two of them"      '2 true' "$(grep -o '"event":' <<< "$R" | wc -l | tr -d ' ') $(sed -E 's/.*"available":([a-z]+).*/\1/' <<< "$R")"
check "coming shows: no parking or cancelled ones" '"location":"Zz Dome, Zztown"' "$R"
t "show from Ticketmaster: the same page" "{\"status\":1,\"id\":$SP}" sc POST show-pages/ '{"event":"zzshow1","artist":"Zzband Live"}'
S2=$(req sc POST show-pages/ '{"event":"zzshow2","artist":"Zzband Live"}' | sed -E 's/.*"id":([0-9]+).*/\1/')
t "show from Ticketmaster: opens for anyone" "\"location\":\"Zz Dome, Zztown\",\"start_date\":\"$FY-09-12\"" sb GET "festival-page/?id=$S2"
t "show from Ticketmaster: nobody going" '"going":0' sb GET "festival-page/?id=$S2"
t "show from Ticketmaster: cancelled"  ' 404' sc POST show-pages/ '{"event":"zzoff1","artist":"Zzband Live"}'
t "show from Ticketmaster: unknown"    ' 404' sc POST show-pages/ '{"event":"zznone9"}'
t "show from Ticketmaster: nonsense"   ' 422' sc POST show-pages/ '{"event":"../venues"}'
S2A=$(sadd sa "Zzband Live" $FY-09-12 "Zztown"); spage sa $S2A >/dev/null
check "show page: one person going isn't told" '"going":0' "$(req sb GET "festival-page/?id=$S2")"

# prices
R=$(req sc GET "$PR"); check "prices: with fees, credited" '"name":"StubHub","by":"NeedATicket","price":88,"with_fees":113.38,"currency":"USD"' "$R"
check "prices: a month of days, oldest first" '3 101' "$(grep -o '"day":' <<< "$R" | wc -l | tr -d ' ') $(sed -E 's/.*"history":\[\{"day":"[0-9-]+","price":([0-9.]+).*/\1/' <<< "$R")"
check "prices: kept for an hour"       '1' "$(mysql_cli "$DB_NAME" -N -e "SELECT prices_until BETWEEN UTC_TIMESTAMP() + INTERVAL 50 MINUTE AND UTC_TIMESTAMP() + INTERVAL 61 MINUTE FROM festival_pages WHERE id = $SP")"
t "prices: not listed"                 '"status":"none","sources":[]' sc GET "festival-page/prices/?id=$S2"
SD2=$(sadd sa "Zzdown" $FY-09-09 "Zzcity"); t "prices: couldn't ask"   '"status":"down","sources":[]' sa GET "festival-page/prices/?id=$(spage sa $SD2)"
SPAST=$(sadd sa "Zzband Live" 2024-09-09 "Zzcity"); PP2=$(spage sa $SPAST); t "prices: over" '"status":"over"' sa GET "festival-page/prices/?id=$PP2"
t "prices: not for festivals"          ' 404' fb GET "festival-page/prices/?id=$PB"
TODAY=$(date -u +%Y-%m-%d); paid() { echo "{\"kind\":\"${3:-paid}\",\"amount\":$1,\"currency\":\"${2:-USD}\",\"seller\":\"${4:-tickpick}\",\"day\":\"${5:-$TODAY}\"}"; }
t "add a price"                        '"mine":true' sa POST "$PR" "$(paid 95.5)"
R=$(req sb GET "$PR"); check "added price: for everyone"  '"amount":95.5,"mine":false' "$R"
check "added price: doesn't say who"   '0' "$(grep -cE "user|${SPU[0]}" <<< "$R" || true)"
t "add a price: not without the show"  ' 403' sc POST "$PR" "$(paid 80)"
for c in "$(paid -1)" "$(paid '"9"')" "$(paid 9 XXX)" "$(paid 9 USD stole)" "$(paid 9 USD paid ebay)" "$(paid 9 USD paid venue 2999-01-01)" "$(paid 9 USD paid venue nope)"; do t "add a price: refused $c" ' 422' sa POST "$PR" "$c"; done
PID=$(req sa GET "$PR" | sed -E 's/.*"added":\[\{"id":([0-9]+).*/\1/')
t "added price: not someone else's"    ' 404' sb DELETE "$PR&price=$PID"

# tracking
t "track a show"                       '"watching":true' sc POST "festival-page/watch/?id=$SP"
req sc POST "festival-page/watch/?id=$SP" >/dev/null
t "track: listed, with its price"      "\"price\":{\"amount\":113.38,\"fees\":true,\"currency\":\"USD\",\"seller\":\"StubHub\"" sc GET show-pages/
t "track: only yours"                  '{"shows":[]}' sb GET show-pages/
t "track: can add a price"             ' 201' sc POST "$PR" "$(paid 80 CAD seen)"
t "track: can't read the chat"         ' 403' sc GET "festival-page/posts/?id=$SP&kind=chat"
t "added price: delete yours"          '"added":[{' sa DELETE "$PR&price=$PID"
t "stop tracking"                      '"watching":false' sc DELETE "festival-page/watch/?id=$SP"
t "track: gone from the list"          '{"shows":[]}' sc GET show-pages/

# talking, and ratings
SPP="festival-page/posts/?id=$SP"
t "show tips: its own subjects"        ' 201' sa POST "$SPP" '{"kind":"tip","section":"seats","body":"Section 104 sounds best"}'
t "show tips: not a festival's"        ' 422' sa POST "$SPP" '{"kind":"tip","section":"stay","body":"x"}'
t "show chat: say"                     ' 201' sa POST "$SPP" '{"kind":"chat","body":"Cheap beer by gate 4"}'
t "show chat: new for others"          '"chat_new":1' sb GET "festival-page/?id=$SP"
req sb GET "$SPP&kind=chat" >/dev/null; t "show chat: read" '"chat_new":0' sb GET "festival-page/?id=$SP"
t "show forum: strangers can't write"  'Add this show to join in' sc POST "$SPP" '{"kind":"topic","title":"x"}'
t "show page: no packing list"         ' 403' sa GET "festival-page/packing/?id=$SP"
req sa POST "rating/?id=$SPAST" '{"rating":4,"rating_note":"Loud"}' >/dev/null
t "show page: its ratings"             '"average":4,"count":1' sa GET "festival-page/?id=$PP2"

# leaving
SC=$(sadd sb "Zzgone" $FY-09-20 "Zzcity"); SCP=$(spage sb $SC)
req sb DELETE "concert/?id=$SC" >/dev/null; check "show page: gone with the last" '0' "$(mysql_cli "$DB_NAME" -N -e "SELECT COUNT(*) FROM festival_pages WHERE id = $SCP")"
req sb POST "concert/?id=$SB" "{\"artist\":\"Zzband Live\",\"date\":\"$FY-09-10\",\"location\":\"Zzcity\"}" >/dev/null
check "show page: another day is another page" 'yes 1' "$([ "$(spage sb $SB)" != "$SP" ] && echo yes) $(mysql_cli "$DB_NAME" -N -e "SELECT chat_seen_id = 0 FROM concerts WHERE id = $SB")"
t "show page: left the chat"           ' 403' sb GET "$SPP&kind=chat"
req sa DELETE "concert/?id=$S2A" >/dev/null; t "show page: Ticketmaster's stays" '"kind":"show"' sb GET "festival-page/?id=$S2"
req sc POST "festival-page/watch/?id=$SP" >/dev/null; SCID=$(mysql_cli "$DB_NAME" -N -e "SELECT id FROM users WHERE username = '${SPU[2]}'")
req sc DELETE account/ '{"password":"show-pass"}' >/dev/null
check "show page: prices and tracking go with the account" '0 0' "$(mysql_cli "$DB_NAME" -N -e "SELECT (SELECT COUNT(*) FROM show_prices WHERE user_id = $SCID), (SELECT COUNT(*) FROM show_watches WHERE user_id = $SCID)" | tr '\t' ' ')"
cat "$D/before-fp.cnf" > "$D/test.cnf"

# errors that are told, and the email about them
grep -q '^mail_dir=' "$D/test.cnf" || printf 'mail_dir=%s/mail\n' "$D" >> "$D/test.cnf" # taken out further up
errs() { sql "SELECT CONCAT_WS('|', message, detail, page, times, waiting) FROM error_reports WHERE message LIKE '%Zzerr%' ORDER BY message"; }
sql "DELETE FROM error_reports; DELETE FROM site_state WHERE name IN ('errors_sent_at', 'backup_at', 'backup_told'); DELETE FROM attempts"
t "errors: anyone can tell"         '{"status":1} 200' nobody POST error-report/ '{"message":"TypeError: Zzerr one is undefined","stack":"at draw (https://x.example/static/js/main.1a2b.js?token=zzsecret:2:345)\nat run","page":"/feed/123?go=zzsecret"}'
check "errors: kept, without what's private" 'TypeError: Zzerr one is undefined|at draw (https://x.example/static/js/main.1a2b.js:2:345)' "$(errs)"
check "errors: nor ids"             '|/feed/#|1|1' "$(errs)"
req nobody POST error-report/ '{"message":"TypeError: Zzerr one is undefined","stack":"at draw (https://x.example/static/js/main.1a2b.js?token=other:2:345)\nat run","page":"/u/someone"}' >/dev/null
check "errors: the same one is one" '|/u/…|2|2' "$(errs)"; check "errors: only one row" '1' "$(errs | grep -c Zzerr)"
req nobody POST error-report/ '{"message":"Zzerr two for ann@example.com with 0123456789abcdef0123456789abcdef","stack":"","page":"/reset"}' >/dev/null
check "errors: no emails or codes"  'Zzerr two for (email) with (code)' "$(errs)"
t "errors: not a form"              ' 415' nobody POST error-report/
t "errors: too long"                ' 413' nobody POST error-report/ "{\"message\":\"$(printf 'a%.0s' {1..20001})\"}"
echo '<?php require $argv[1] . "/api/lib/bootstrap.php"; function zzfail($password) { throw new RuntimeException("Zzerr three"); } zzfail("zzpassword");' > "$D/fail.php"
"$PHP" "$D/fail.php" "$ROOT" >/dev/null 2>&1 || true
check "errors: the server's own"    'RuntimeException: Zzerr three|' "$(errs)"; check "errors: without what was passed" '0' "$(sql "SELECT COUNT(*) FROM error_reports WHERE CONCAT(message, detail) LIKE '%zzpassword%'")"
"$PHP" -d memory_limit=8M -r 'require $argv[1] . "/api/lib/bootstrap.php"; $a = []; while (true) { $a[] = str_repeat("Zz", 100000); }' "$ROOT" >/dev/null 2>&1 || true
check "errors: out of memory too"   '1' "$(sql "SELECT COUNT(*) FROM error_reports WHERE message LIKE 'Allowed memory size%'")"
mailed >/dev/null; work errors >/dev/null; R=$(mailed)
check "errors: emailed"             'To: errors@crowdnote.colinmatti.com' "$R"; check "errors: how many" 'Subject: CrowdNote: 4 things broke' "$R"
check "errors: the most frequent first" 'Zzerr one is undefined' "$(grep -m1 -E 'Zzerr|Allowed' <<< "$R")"
req nobody POST error-report/ '{"message":"TypeError: Zzerr one is undefined","stack":"at draw (https://x.example/static/js/main.1a2b.js:2:345)","page":"/"}' >/dev/null
work errors >/dev/null; check "errors: once a day" 'none' "none$(mailed | grep Zzerr || true)"
sql "UPDATE site_state SET value = value - 86400 WHERE name = 'errors_sent_at'"; work errors >/dev/null; R=$(mailed)
check "errors: only what's new"     'Subject: CrowdNote: something broke' "$R"
sql "REPLACE INTO site_state (name, value) VALUES ('backup_at', UNIX_TIMESTAMP() - 2 * 86400)"; work errors >/dev/null
check "backup: two days is fine"    'none' "none$(mailed | grep 'backed up' || true)"
sql "REPLACE INTO site_state (name, value) VALUES ('backup_at', UNIX_TIMESTAMP() - 4 * 86400)"; work errors >/dev/null
check "backup: says when it stopped" 'backed up for 4 days' "$(mailed)"; work errors >/dev/null; check "backup: once a week" 'none' "none$(mailed | grep 'backed up' || true)"
sql "UPDATE error_reports SET last_at = last_at - INTERVAL 31 DAY WHERE message LIKE '%Zzerr one%'"; work errors >/dev/null; check "errors: gone after a month" '0' "$(errs | grep -c 'Zzerr one' || true)"
sql "DELETE FROM error_reports WHERE message LIKE '%Zzerr%' OR message LIKE 'Allowed memory%'; DELETE FROM site_state WHERE name IN ('errors_sent_at', 'backup_at', 'backup_told'); DELETE FROM attempts"
for i in $(seq 1 32); do req nobody POST error-report/ "{\"message\":\"Zzerr flood $(printf "\\$(printf '%03o' $((64 + i)))" | tr -c 'A-Z' x)$(printf 'q%.0s' $(seq 1 $i))\"}" >/dev/null; done
check "errors: not endlessly"       '30' "$(sql "SELECT COUNT(*) FROM error_reports WHERE message LIKE 'Zzerr flood%'")"
sql "DELETE FROM error_reports WHERE message LIKE '%Zzerr%'; DELETE FROM attempts"

# the first steps, and downloading everything
EX=tester$RANDOM$RANDOM; EY=other$RANDOM$RANDOM
req ex POST signup/ "{\"username\":\"$EX\",\"password\":\"export-pass\",\"fname\":\"Ex\",\"lname\":\"Port\",\"email\":\"export@example.com\"}" >/dev/null
req ey POST signup/ "{\"username\":\"$EY\",\"password\":\"export-pass\",\"fname\":\"Pal\",\"lname\":\"Zzpal\",\"email\":\"zzpal@example.com\"}" >/dev/null
t "start: for a new account"        '"start_done":false' ex GET me/
t "new: says so"                    '"is_new":true' ex GET me/
sql "UPDATE users SET account_made = account_made - INTERVAL 25 HOUR WHERE username = '$EY'"; t "new: not after a day" '"is_new":false' ey GET me/
t "start: needs login"              ' 401' nobody POST account/start/
t "start: put away"                 '"status":1' ex POST account/start/
t "start: stays away"               '"start_done":true' ex GET me/; t "start: only theirs" '"start_done":false' ey GET me/
EC=$(req ex POST concerts/ '{"artist":"=HYPERLINK(1)","date":"2024-05-01","location":"Zz \"Hall\", Zzcity","rating":4.5,"rating_note":"Löud, and long"}' | sed -E 's/.*"id":([0-9]+).*/\1/')
req ey POST concerts/ '{"artist":"Not Yours","date":"2024-05-02"}' >/dev/null
req ex POST friends/ "{\"username\":\"$EY\"}" >/dev/null; EXR=$(sql "SELECT id FROM friendships WHERE to_user = (SELECT id FROM users WHERE username = '$EY')"); req ey POST "friend-request/?id=$EXR" '{"action":"accept"}' >/dev/null
up ex account/photo/ "$D/pic.png" >/dev/null; media_up ex "$EC" photo "$D/pic.png" >/dev/null
t "export: needs login"             ' 401' nobody GET account/export/
check "export: a zip"               '200 application/zip' "$(curl -s -b "$D/ex" -o "$D/ex.zip" -w '%{http_code} %{content_type}' "$B/account/export/")"
check "export: whole"               'No errors' "$(unzip -t "$D/ex.zip" 2>&1)"
CSV=$(unzip -p "$D/ex.zip" shows.csv); ALL=$(unzip -p "$D/ex.zip" crowdnote.json)
check "export: the spreadsheet"     "\"'=HYPERLINK(1)\",\"\",\"2024-05-01\",\"Zz \"\"Hall\"\", Zzcity\",\"\",\"\",\"4.5\",\"Löud, and long\"" "$CSV"
check "export: it's all JSON"       'export@example.com|1|4.5|Pal Zzpal|1' "$("$PHP" -r '$d = json_decode(stream_get_contents(STDIN), true); echo $d["account"]["email"], "|", count($d["concerts"]), "|", $d["concerts"][0]["rating"], "|", $d["friends"][0]["name"], "|", count($d["photos_and_videos"]);' <<< "$ALL")"
check "export: the photos"          '2' "$(unzip -Z1 "$D/ex.zip" | grep -cE '^(photos/[0-9]+\.webp|profile-photo\.[a-z]+)$')"
check "export: nothing secret or someone else's" 'none' "none$(grep -oE 'zzpal@|Not Yours|\$2y\$|password|login_version' <<< "$ALL" || true)"
check "export: nothing left behind" '0' "$(find "$D/uploads/media/tmp" -name 'export*' | wc -l | tr -d ' ')"
for i in 1 2 3 4; do curl -s -b "$D/ex" -o /dev/null "$B/account/export/"; done; t "export: not all day" ' 429' ex GET account/export/
req ex DELETE account/ '{"password":"export-pass"}' >/dev/null

X=tester$RANDOM$RANDOM
req x POST signup/ "{\"username\":\"$X\",\"password\":\"bye-bye-123\",\"fname\":\"Del\",\"lname\":\"Ete\",\"email\":\"del@example.com\"}" >/dev/null
req x POST concerts/ '{"artist":"Gone","date":"2024-01-01","location":"Nowhere"}' >/dev/null
up x account/photo/ "$D/pic.png" >/dev/null
XC=$(mysql_cli "$DB_NAME" -N -e "SELECT id FROM concerts WHERE user_id = (SELECT id FROM users WHERE username = '$X')")
media_up x "$XC" photo "$D/pic.png" >/dev/null
t "delete: wrong password"          ' 403' x DELETE account/ '{"password":"nope"}'
t "delete: done"                    'Account deleted' x DELETE account/ '{"password":"bye-bye-123"}'
t "delete: logged out"              ' 401' x GET me/
check "delete: account gone"        '0' "$(mysql_cli "$DB_NAME" -N -e "SELECT COUNT(*) FROM users WHERE username = '$X'")"
check "delete: shows gone"          '0' "$(mysql_cli "$DB_NAME" -N -e "SELECT COUNT(*) FROM concerts WHERE artist = 'Gone' AND location = 'Nowhere'")"
check "delete: photo gone"          '0' "$(ls "$D/uploads/avatars" | wc -l | tr -d ' ')"
check "delete: show media gone"     '0' "$(ls "$D/uploads/media" | grep -c '\.')"
t "delete: can't log in"            'Incorrect username or password' z POST login/ "{\"username\":\"$X\",\"password\":\"bye-bye-123\"}"
delete_test_accounts
check "test accounts removed"    '0' "$(mysql_cli "$DB_NAME" -N -e "SELECT COUNT(*) FROM users WHERE username REGEXP '^(tester|other)[0-9]+\$'")"
echo; echo "PASSED $pass  FAILED $fail"; rm -rf "$D"; export CROWDNOTE_CONFIG="$REAL_CONFIG" # stopping MySQL reads it
[ "$fail" = 0 ]
