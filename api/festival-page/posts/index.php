<?php
/**
 * The forum, tips and chat on a festival's or show's page. Each post is as festival_posts() gives it.
 * GET ?id=<page id>&kind=topic[&q=<words>][&before=<next>] → {posts, next}: the ones with the latest replies first; q: with all of those words, in them or their replies
 *     ?id=...&kind=tip                         → {posts}: the most liked first
 *     ?id=...&kind=chat[&before=<message id>]  → {posts, more}: the latest CHAT_PAGE (before that one), oldest first. Only if you've added the
 *                                                festival. Without before, they count as read.
 *     ?id=...&topic=<topic id>                 → {topic, replies}: oldest first
 * POST ?id=<page id> {kind: topic, title, body} | {kind: reply, topic, body} | {kind: tip, section, body} | {kind: chat, body} → {post}.
 *     Only if you've added the festival.
 * DELETE ?id=<page id>&post=<yours> → deletes it; a topic goes with its replies
 */
require __DIR__ . '/../../lib/bootstrap.php';
require __DIR__ . '/../../lib/festival-pages.php';
require __DIR__ . '/../../lib/push.php';

$method = method('GET', 'POST', 'DELETE');
$userId = require_user();
$page = festival_page_or_404($userId);
$gone = ['status' => 0, 'message' => 'That isn’t here any more.'];

if ($method === 'DELETE') {
    $stmt = db()->prepare('SELECT id FROM festival_posts WHERE id = ? AND page_id = ? AND user_id = ?');
    $stmt->execute([query_int('post'), $page['id'], $userId]);
    $id = $stmt->fetchColumn();
    if (!$id) {
        respond($gone, 404);
    }
    drop_festival_posts('id = ?', [$id]);
    respond(['status' => 1, 'message' => 'Deleted']);
}

if ($method === 'GET' && isset($_GET['topic'])) {
    $topic = festival_posts("fp.id = ? AND fp.page_id = ? AND fp.kind = 'topic'", [query_int('topic'), $page['id']], 'fp.id', 1, $userId)[0] ?? null;
    if (!$topic) {
        respond($gone, 404);
    }
    respond(['topic' => $topic, 'replies' => festival_posts('fp.parent_id = ?', [$topic['id']], 'fp.id', REPLIES_SHOWN, $userId)]);
}

$in = $method === 'POST' ? json_body() : [];
$kind = (string) ($method === 'POST' ? $in['kind'] ?? '' : $_GET['kind'] ?? '');
if (!isset(POST_MAX[$kind]) || ($method === 'GET' && $kind === 'reply')) {
    respond(['status' => 0, 'message' => 'A topic, a tip or a message?'], 422);
}
if (!$page['mine'] && ($method === 'POST' || $kind === 'chat')) {
    respond(['status' => 0, 'message' => "Add this {$page['kind']} to join in."], 403);
}

if ($method === 'GET') {
    $where = 'fp.page_id = ? AND fp.kind = ?';
    $params = [$page['id'], $kind];
    if ($kind === 'tip') {
        respond(['posts' => festival_posts($where, $params, 'helpful DESC, fp.id DESC', TIPS_SHOWN, $userId)]);
    }
    if ($kind === 'chat') {
        if (isset($_GET['before'])) {
            $where .= ' AND fp.id < ?';
            $params[] = query_int('before');
        }
        $posts = festival_posts($where, $params, 'fp.id DESC', CHAT_PAGE + 1, $userId);
        $more = count($posts) > CHAT_PAGE;
        $posts = array_reverse(array_slice($posts, 0, CHAT_PAGE));
        if ($posts && !isset($_GET['before'])) {
            chat_read($page, $userId, end($posts)['id']);
        }
        respond(['posts' => $posts, 'more' => $more]);
    }
    $q = is_string($_GET['q'] ?? null) ? mb_substr(trim($_GET['q']), 0, 100) : '';
    [$matching, $words] = topics_matching($q, $userId);
    $where .= $matching;
    array_push($params, ...$words);
    // by the latest reply, which isn't a column, so the ones before are skipped rather than compared
    $skip = max(0, min(10000, (int) ($_GET['before'] ?? 0)));
    $posts = festival_posts($where, $params, 'last_at DESC, fp.id DESC', TOPICS_PAGE + 1, $userId, $skip);
    respond(['posts' => array_slice($posts, 0, TOPICS_PAGE), 'next' => count($posts) > TOPICS_PAGE ? (string) ($skip + TOPICS_PAGE) : null]);
}

$body = $in['body'] ?? '';
$title = $kind === 'topic' ? $in['title'] ?? '' : '';
$section = $kind === 'tip' ? $in['section'] ?? '' : '';
$parent = null;
if ($kind === 'topic' && ($title === '' || mb_strlen($title) > 150)) {
    respond(['status' => 0, 'message' => $title === '' ? 'Give it a title.' : 'Please keep the title under 150 characters.'], 422);
}
if ($body === '' && $kind !== 'topic') {
    respond(['status' => 0, 'message' => 'Write something first.'], 422);
}
if (mb_strlen($body) > POST_MAX[$kind]) {
    respond(['status' => 0, 'message' => 'Please keep it under ' . number_format(POST_MAX[$kind]) . ' characters.'], 422);
}
if ($kind === 'tip' && !in_array($section, TIP_SECTIONS[$page['kind']], true)) {
    respond(['status' => 0, 'message' => 'Pick what it’s about.'], 422);
}
if ($kind === 'reply') {
    $topic = festival_post((int) ($in['topic'] ?? 0), $userId);
    if (!$topic || $topic['kind'] !== 'topic' || $topic['page_id'] !== $page['id']) {
        respond($gone, 404);
    }
    $parent = $topic['id'];
}
[$max, $seconds] = POST_LIMITS[$kind];
if (take_attempt("festival-$kind", (string) $userId, $max, $seconds) === null) {
    respond(['status' => 0, 'message' => $kind === 'chat' ? 'Slow down a little. Try again in a minute.' : 'That’s a lot at once. Try again later.'], 429);
}
db()->prepare('INSERT INTO festival_posts (page_id, user_id, kind, parent_id, section, title, body, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    ->execute([$page['id'], $userId, $kind, $parent, $section, $title, $body, utc_now()]);
$id = (int) db()->lastInsertId();
if ($kind === 'reply') {
    push_topic_reply($parent, $userId, $body);
} elseif ($kind === 'chat') {
    push_chat($page, $id, $userId, $body);
}
respond(['status' => 1, 'post' => festival_posts('fp.id = ?', [$id], 'fp.id', 1, $userId)[0]], 201);
