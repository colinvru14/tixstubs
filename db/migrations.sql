-- Brings an existing CrowdNote database up to date with db/schema.sql. Safe to re-run: each step
-- checks first and does nothing if it's already applied. Runs on every `npm run dev` (dev database)
-- and on every deploy before the new code is uploaded (production, see .github/workflows/deploy.yml).
-- MySQL has no "ADD COLUMN IF NOT EXISTS", hence the information_schema check.

-- 2026-12: concerts.shared_with, the other headliners of a shared bill.
SET @step := (SELECT IF(COUNT(*) = 0,
  'ALTER TABLE concerts ADD COLUMN shared_with varchar(500) NOT NULL DEFAULT \'\' AFTER artist',
  'DO 0')
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'concerts' AND COLUMN_NAME = 'shared_with');
PREPARE step FROM @step;
EXECUTE step;
DEALLOCATE PREPARE step;

-- 2026-12: concerts.rating (0-5 in half stars, NULL = not rated) and concerts.rating_note.
SET @step := (SELECT IF(COUNT(*) = 0,
  'ALTER TABLE concerts ADD COLUMN rating decimal(2,1) DEFAULT NULL AFTER cover_img',
  'DO 0')
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'concerts' AND COLUMN_NAME = 'rating');
PREPARE step FROM @step;
EXECUTE step;
DEALLOCATE PREPARE step;

SET @step := (SELECT IF(COUNT(*) = 0,
  'ALTER TABLE concerts ADD COLUMN rating_note varchar(1000) NOT NULL DEFAULT \'\' AFTER rating',
  'DO 0')
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'concerts' AND COLUMN_NAME = 'rating_note');
PREPARE step FROM @step;
EXECUTE step;
DEALLOCATE PREPARE step;

-- 2026-12: shared stubs. concerts.stub_id links the copies of friends who went together.
-- A concert shared by friends who went together. The people on it are the concert rows pointing here
-- (each keeps their own copy, with their own rating); comments (and later photos) belong to the stub.
CREATE TABLE IF NOT EXISTS `stubs` (
  `id` int NOT NULL AUTO_INCREMENT,
  `created_by` int NOT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Someone on a stub adding a friend: the friend accepts (and gets the concert) or declines.
CREATE TABLE IF NOT EXISTS `stub_invites` (
  `id` int NOT NULL AUTO_INCREMENT,
  `stub_id` int NOT NULL,
  `concert_id` int NOT NULL COMMENT 'the inviter''s concert, copied for the friend on accepting',
  `from_user` int NOT NULL,
  `to_user` int NOT NULL,
  `status` enum('pending','accepted','declined','cancelled') NOT NULL DEFAULT 'pending',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `responded_at` datetime DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `to_user` (`to_user`, `status`),
  KEY `stub_id` (`stub_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `stub_comments` (
  `id` int NOT NULL AUTO_INCREMENT,
  `stub_id` int NOT NULL,
  `user_id` int NOT NULL,
  `body` varchar(2000) NOT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `stub_id` (`stub_id`, `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET @step := (SELECT IF(COUNT(*) = 0,
  'ALTER TABLE concerts ADD COLUMN stub_id int DEFAULT NULL AFTER rating_note, ADD KEY stub_id (stub_id)',
  'DO 0')
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'concerts' AND COLUMN_NAME = 'stub_id');
PREPARE step FROM @step;
EXECUTE step;
DEALLOCATE PREPARE step;

-- 2026-12: friends.
-- Friends: a request from one person to another; accepted means they're friends (either direction).
-- Only friends can find each other in search and add each other to shows.
CREATE TABLE IF NOT EXISTS `friendships` (
  `id` int NOT NULL AUTO_INCREMENT,
  `from_user` int NOT NULL,
  `to_user` int NOT NULL,
  `status` enum('pending','accepted','declined','cancelled','removed') NOT NULL DEFAULT 'pending',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `responded_at` datetime DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `from_user` (`from_user`, `status`),
  KEY `to_user` (`to_user`, `status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2026-12: the feed. concerts.rated_at orders it; rating_comments are friends' replies to a rating.
SET @step := (SELECT IF(COUNT(*) = 0,
  'ALTER TABLE concerts ADD COLUMN rated_at datetime DEFAULT NULL AFTER stub_id',
  'DO 0')
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'concerts' AND COLUMN_NAME = 'rated_at');
PREPARE step FROM @step;
EXECUTE step;
DEALLOCATE PREPARE step;

-- Friends talking about someone's rating of a show, in the feed.
CREATE TABLE IF NOT EXISTS `rating_comments` (
  `id` int NOT NULL AUTO_INCREMENT,
  `concert_id` int NOT NULL COMMENT 'the rated concert row: its owner and their friends can comment',
  `user_id` int NOT NULL,
  `body` varchar(2000) NOT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `concert_id` (`concert_id`, `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2026-12: Discover, shows near you picked for your taste.
-- Where you go to shows. Rounded to about a kilometre: the city, not the house.
CREATE TABLE IF NOT EXISTS `user_areas` (
  `user_id` int NOT NULL,
  `label` varchar(120) NOT NULL COMMENT 'e.g. "Toronto, ON"',
  `lat` decimal(5,2) NOT NULL,
  `lng` decimal(6,2) NOT NULL,
  `radius_km` smallint NOT NULL DEFAULT 50,
  `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- A connected Spotify account. Only read access to top and followed artists is asked for.
CREATE TABLE IF NOT EXISTS `spotify_links` (
  `user_id` int NOT NULL,
  `spotify_id` varchar(64) NOT NULL,
  `display_name` varchar(200) NOT NULL DEFAULT '',
  `access_token` varchar(1000) NOT NULL DEFAULT '',
  `refresh_token` varchar(1000) NOT NULL DEFAULT '',
  `expires_at` datetime DEFAULT NULL COMMENT 'UTC, when access_token runs out',
  `connected_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `synced_at` datetime DEFAULT NULL COMMENT 'UTC, when spotify_artists was last read from Spotify',
  `broken` tinyint NOT NULL DEFAULT 0 COMMENT '1 once Spotify stops accepting the tokens: connect again',
  PRIMARY KEY (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- The artists someone listens to on Spotify, as last read; weight says how much.
CREATE TABLE IF NOT EXISTS `spotify_artists` (
  `user_id` int NOT NULL,
  `artist_key` varchar(200) NOT NULL COMMENT 'artist_key(name): "The Beatles" and "beatles" are the same',
  `name` varchar(300) NOT NULL,
  `weight` float NOT NULL,
  `top_rank` smallint DEFAULT NULL COMMENT 'best place in their top artists (1 = most played); NULL if only followed',
  `follows` tinyint NOT NULL DEFAULT 0,
  `image` varchar(500) NOT NULL DEFAULT '',
  `url` varchar(300) NOT NULL DEFAULT '' COMMENT 'the artist on Spotify',
  PRIMARY KEY (`user_id`, `artist_key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Artist name -> Ticketmaster artist and genre, so each name is looked up once a month at most.
CREATE TABLE IF NOT EXISTS `tm_artists` (
  `artist_key` varchar(200) NOT NULL,
  `tm_id` varchar(40) DEFAULT NULL COMMENT 'NULL: Ticketmaster has no artist by that name',
  `name` varchar(300) NOT NULL DEFAULT '',
  `genre_id` varchar(40) NOT NULL DEFAULT '',
  `genre` varchar(100) NOT NULL DEFAULT '',
  `subgenre_id` varchar(40) NOT NULL DEFAULT '',
  `subgenre` varchar(100) NOT NULL DEFAULT '',
  `checked_at` datetime NOT NULL COMMENT 'UTC',
  PRIMARY KEY (`artist_key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Someone's Discover page as last worked out (it takes several Ticketmaster searches), kept for hours.
CREATE TABLE IF NOT EXISTS `discover_cache` (
  `user_id` int NOT NULL,
  `built_at` datetime NOT NULL COMMENT 'UTC',
  `payload` mediumtext NOT NULL,
  PRIMARY KEY (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2026-12: signing in with Google or Apple. One row per way someone can sign in besides a password.
CREATE TABLE IF NOT EXISTS `user_identities` (
  `id` int NOT NULL AUTO_INCREMENT,
  `user_id` int NOT NULL,
  `provider` enum('google','apple') NOT NULL,
  `subject` varchar(255) NOT NULL COMMENT 'the provider''s own id for the person (the ID token''s sub)',
  `email` varchar(100) NOT NULL DEFAULT '' COMMENT 'as the provider gave it (Apple''s may be a private relay address)',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `provider_subject` (`provider`, `subject`),
  KEY `user_id` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2026-12: profile photos. users.photo is the file's name in the upload folder (see api/lib/photos.php).
SET @step := (SELECT IF(COUNT(*) = 0,
  'ALTER TABLE users ADD COLUMN photo varchar(64) NOT NULL DEFAULT \'\' AFTER account_made',
  'DO 0')
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'photo');
PREPARE step FROM @step;
EXECUTE step;
DEALLOCATE PREPARE step;

-- 2026-12: photos and videos on a stub, shared by everyone on it (see api/lib/media.php).
CREATE TABLE IF NOT EXISTS `stub_media` (
  `id` int NOT NULL AUTO_INCREMENT,
  `stub_id` int NOT NULL,
  `user_id` int NOT NULL COMMENT 'who added it',
  `kind` enum('photo','video') NOT NULL,
  `status` enum('uploading','ready','failed') NOT NULL DEFAULT 'uploading',
  `size` bigint NOT NULL COMMENT 'bytes: while uploading, of the file being sent; once ready, of the file served',
  `received` bigint NOT NULL DEFAULT 0,
  `file` varchar(64) NOT NULL DEFAULT '' COMMENT 'in upload_dir/media',
  `thumb` varchar(64) NOT NULL DEFAULT '',
  `width` int NOT NULL DEFAULT 0,
  `height` int NOT NULL DEFAULT 0,
  `duration` decimal(7,2) DEFAULT NULL COMMENT 'seconds, for videos',
  `created_at` datetime NOT NULL COMMENT 'UTC',
  `ready_at` datetime DEFAULT NULL COMMENT 'UTC',
  PRIMARY KEY (`id`),
  KEY `stub_status` (`stub_id`, `status`),
  KEY `user_id` (`user_id`),
  KEY `file` (`file`),
  KEY `thumb` (`thumb`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2026-12: videos are made smaller on the server after they're uploaded (see api/lib/media-queue.php).
SET @step := (SELECT IF(COUNT(*) = 1,
  'ALTER TABLE stub_media MODIFY COLUMN status enum(\'uploading\',\'processing\',\'ready\',\'failed\') NOT NULL DEFAULT \'uploading\' COMMENT \'processing: a video being made smaller\'',
  'DO 0')
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'stub_media' AND COLUMN_NAME = 'status' AND COLUMN_TYPE NOT LIKE '%processing%');
PREPARE step FROM @step;
EXECUTE step;
DEALLOCATE PREPARE step;

-- 2026-12: band pages. artist_key is filled in by the API (api/lib/bands.php).
SET @step := (SELECT IF(COUNT(*) = 0,
  'ALTER TABLE concerts ADD COLUMN artist_key varchar(200) NOT NULL DEFAULT \'\' AFTER artist, ADD KEY artist_key (artist_key)',
  'DO 0')
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'concerts' AND COLUMN_NAME = 'artist_key');
PREPARE step FROM @step;
EXECUTE step;
DEALLOCATE PREPARE step;

-- 2026-12: a favourite song with each rating.
SET @step := (SELECT IF(COUNT(*) = 0,
  'ALTER TABLE concerts ADD COLUMN favourite_song varchar(200) NOT NULL DEFAULT \'\' AFTER rating_note',
  'DO 0')
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'concerts' AND COLUMN_NAME = 'favourite_song');
PREPARE step FROM @step;
EXECUTE step;
DEALLOCATE PREPARE step;

-- 2026-12: bands' average setlists from setlist.fm, kept for a week.
CREATE TABLE IF NOT EXISTS `band_setlists` (
  `artist_key` varchar(200) NOT NULL,
  `payload` mediumtext NOT NULL COMMENT 'JSON: the average setlist (see api/lib/setlistfm.php)',
  `checked_at` datetime NOT NULL COMMENT 'UTC',
  PRIMARY KEY (`artist_key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2026-12: invites by email (see api/lib/email-invites.php).
CREATE TABLE IF NOT EXISTS `email_invites` (
  `id` int NOT NULL AUTO_INCREMENT,
  `token_hash` char(64) NOT NULL COMMENT 'sha256 of the secret in the link',
  `from_user` int NOT NULL,
  `email` varchar(100) NOT NULL COMMENT 'emptied once the invite is used or taken back',
  `email_hash` char(64) NOT NULL COMMENT 'sha256 of the address in lower case; empty for a link they send themselves',
  `stub_id` int DEFAULT NULL COMMENT 'null: just an invite to be friends',
  `concert_id` int DEFAULT NULL COMMENT 'the inviter''s concert',
  `to_user` int DEFAULT NULL COMMENT 'who used it',
  `status` enum('pending','accepted','cancelled') NOT NULL DEFAULT 'pending',
  `created_at` datetime NOT NULL COMMENT 'UTC; deleted 60 days later',
  `responded_at` datetime DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `token_hash` (`token_hash`),
  KEY `from_user` (`from_user`, `status`),
  KEY `email_hash` (`email_hash`, `status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Addresses that asked for no more invites.
CREATE TABLE IF NOT EXISTS `email_optouts` (
  `email_hash` char(64) NOT NULL,
  `created_at` datetime NOT NULL COMMENT 'UTC',
  PRIMARY KEY (`email_hash`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2026-12: the artists you saw at a festival are concerts linked to it, and the stage they were on.
SET @step := (SELECT IF(COUNT(*) = 0,
  'ALTER TABLE concerts ADD COLUMN festival_id int DEFAULT NULL AFTER stub_id, ADD COLUMN stage varchar(200) NOT NULL DEFAULT \'\' AFTER festival_id, ADD KEY festival_id (festival_id)',
  'DO 0')
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'concerts' AND COLUMN_NAME = 'festival_id');
PREPARE step FROM @step;
EXECUTE step;
DEALLOCATE PREPARE step;

-- Who played in a city on a day, from setlist.fm. Kept for a day at most.
CREATE TABLE IF NOT EXISTS `festival_lineups` (
  `lineup_key` char(64) NOT NULL,
  `payload` mediumtext NOT NULL COMMENT 'JSON: see lineup_day()',
  `checked_at` datetime NOT NULL COMMENT 'UTC',
  PRIMARY KEY (`lineup_key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2026-12: festivals shared with friends, like concerts.
SET @step := (SELECT IF(COUNT(*) = 0,
  'ALTER TABLE festivals ADD COLUMN stub_id int DEFAULT NULL, ADD KEY stub_id (stub_id)',
  'DO 0')
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'festivals' AND COLUMN_NAME = 'stub_id');
PREPARE step FROM @step;
EXECUTE step;
DEALLOCATE PREPARE step;

-- 2026-12: resetting a forgotten password.
SET @step := (SELECT IF(COUNT(*) = 0,
  'ALTER TABLE users ADD COLUMN login_version int NOT NULL DEFAULT 0',
  'DO 0')
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'login_version');
PREPARE step FROM @step;
EXECUTE step;
DEALLOCATE PREPARE step;

CREATE TABLE IF NOT EXISTS `password_resets` (
  `token_hash` char(64) NOT NULL COMMENT 'sha256 of the secret in the link',
  `user_id` int NOT NULL,
  `created_at` datetime NOT NULL COMMENT 'UTC; works for an hour',
  PRIMARY KEY (`token_hash`),
  KEY `user_id` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Recent tries at logging in and asking for resets, to limit them (see api/lib/limits.php). Kept for a day.
CREATE TABLE IF NOT EXISTS `attempts` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `attempt_key` char(64) NOT NULL COMMENT 'keyed hash of what was tried and by whom',
  `created_at` datetime NOT NULL COMMENT 'UTC',
  PRIMARY KEY (`id`),
  KEY `attempt_key` (`attempt_key`, `created_at`),
  KEY `created_at` (`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2026-12: friends see past shows without a rating on your profile, unless you turn that off. Accounts from
-- before start as null, which is how the site knows to tell them; new ones start as 0.
SET @step := (SELECT IF(COUNT(*) = 0,
  'ALTER TABLE users ADD COLUMN hide_unrated tinyint DEFAULT NULL',
  'DO 0')
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'hide_unrated');
PREPARE step FROM @step;
EXECUTE step;
DEALLOCATE PREPARE step;
ALTER TABLE users ALTER COLUMN hide_unrated SET DEFAULT 0;

-- 2026-12: who may see a concert.
SET @step := (SELECT IF(COUNT(*) = 0,
  "ALTER TABLE concerts ADD COLUMN visibility enum('public','friends','private') NOT NULL DEFAULT 'public'",
  'DO 0')
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'concerts' AND COLUMN_NAME = 'visibility');
PREPARE step FROM @step;
EXECUTE step;
DEALLOCATE PREPARE step;

-- 2026-12: blocking people, and reporting what they post.
CREATE TABLE IF NOT EXISTS `blocks` (
  `id` int NOT NULL AUTO_INCREMENT,
  `user_id` int NOT NULL COMMENT 'who blocked',
  `blocked_id` int NOT NULL,
  `created_at` datetime NOT NULL COMMENT 'UTC',
  PRIMARY KEY (`id`),
  UNIQUE KEY `pair` (`user_id`, `blocked_id`),
  KEY `blocked_id` (`blocked_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- What people reported (see api/lib/safety.php). Kept for a year.
CREATE TABLE IF NOT EXISTS `reports` (
  `id` int NOT NULL AUTO_INCREMENT,
  `reporter_id` int NOT NULL,
  `owner_id` int NOT NULL COMMENT 'whose it is',
  `kind` enum('rating','comment','stub_comment','media','person') NOT NULL,
  `target_id` int NOT NULL COMMENT 'the concert, comment, photo or user',
  `reason` varchar(20) NOT NULL,
  `details` text NOT NULL,
  `snapshot` text NOT NULL COMMENT 'what it said when it was reported',
  `token_hash` char(64) NOT NULL COMMENT 'sha256 of the secret in the email link',
  `status` enum('open','kept','hidden') NOT NULL DEFAULT 'open',
  `created_at` datetime NOT NULL COMMENT 'UTC',
  PRIMARY KEY (`id`),
  UNIQUE KEY `once` (`reporter_id`, `kind`, `target_id`),
  KEY `target` (`kind`, `target_id`),
  KEY `token_hash` (`token_hash`),
  KEY `owner_id` (`owner_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET @step := (SELECT IF(COUNT(*) = 0,
  'ALTER TABLE concerts ADD COLUMN held tinyint NOT NULL DEFAULT 0',
  'DO 0')
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'concerts' AND COLUMN_NAME = 'held');
PREPARE step FROM @step;
EXECUTE step;
DEALLOCATE PREPARE step;

SET @step := (SELECT IF(COUNT(*) = 0,
  'ALTER TABLE rating_comments ADD COLUMN held tinyint NOT NULL DEFAULT 0',
  'DO 0')
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'rating_comments' AND COLUMN_NAME = 'held');
PREPARE step FROM @step;
EXECUTE step;
DEALLOCATE PREPARE step;

SET @step := (SELECT IF(COUNT(*) = 0,
  'ALTER TABLE stub_comments ADD COLUMN held tinyint NOT NULL DEFAULT 0',
  'DO 0')
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'stub_comments' AND COLUMN_NAME = 'held');
PREPARE step FROM @step;
EXECUTE step;
DEALLOCATE PREPARE step;

SET @step := (SELECT IF(COUNT(*) = 0,
  'ALTER TABLE stub_media ADD COLUMN held tinyint NOT NULL DEFAULT 0',
  'DO 0')
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'stub_media' AND COLUMN_NAME = 'held');
PREPARE step FROM @step;
EXECUTE step;
DEALLOCATE PREPARE step;

-- 2026-12: the bell. How far each person has looked.
SET @step := (SELECT IF(COUNT(*) = 0,
  'ALTER TABLE users ADD COLUMN bell_seen_at datetime DEFAULT NULL',
  'DO 0')
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'bell_seen_at');
PREPARE step FROM @step;
EXECUTE step;
DEALLOCATE PREPARE step;

-- 2026-12: likes on ratings and comments (see api/lib/likes.php).
CREATE TABLE IF NOT EXISTS `likes` (
  `kind` enum('rating','comment','stub_comment') NOT NULL,
  `target_id` int NOT NULL COMMENT 'the concert or the comment',
  `user_id` int NOT NULL,
  `created_at` datetime NOT NULL COMMENT 'UTC',
  PRIMARY KEY (`kind`, `target_id`, `user_id`),
  KEY `user_id` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2026-12: notifications on the iPhone app (see api/lib/push.php).
CREATE TABLE IF NOT EXISTS `push_devices` (
  `id` int NOT NULL AUTO_INCREMENT,
  `user_id` int NOT NULL COMMENT 'who is logged in on it',
  `token` varchar(200) CHARACTER SET ascii NOT NULL COMMENT 'Apple''s address for the app on that phone',
  `environment` enum('production','sandbox') DEFAULT NULL COMMENT 'which of Apple''s servers knows it; NULL until one took a notification',
  `login_version` int NOT NULL COMMENT 'users.login_version when it logged in',
  `seen_at` datetime NOT NULL COMMENT 'UTC',
  PRIMARY KEY (`id`),
  UNIQUE KEY `token` (`token`),
  KEY `user_id` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Which of them someone gets. No row: all.
CREATE TABLE IF NOT EXISTS `push_settings` (
  `user_id` int NOT NULL,
  `likes` tinyint NOT NULL DEFAULT 1,
  `comments` tinyint NOT NULL DEFAULT 1,
  `photos` tinyint NOT NULL DEFAULT 1,
  PRIMARY KEY (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2026-12: push_settings.requests and invites, notifications for friend requests and being added to a show.
SET @step := (SELECT IF(COUNT(*) = 0,
  'ALTER TABLE push_settings ADD COLUMN requests tinyint NOT NULL DEFAULT 1 COMMENT \'to be friends, and yours being accepted\' AFTER photos',
  'DO 0')
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'push_settings' AND COLUMN_NAME = 'requests');
PREPARE step FROM @step;
EXECUTE step;
DEALLOCATE PREPARE step;

SET @step := (SELECT IF(COUNT(*) = 0,
  'ALTER TABLE push_settings ADD COLUMN invites tinyint NOT NULL DEFAULT 1 COMMENT \'to shows\' AFTER requests',
  'DO 0')
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'push_settings' AND COLUMN_NAME = 'invites');
PREPARE step FROM @step;
EXECUTE step;
DEALLOCATE PREPARE step;

-- Friends whose new ratings someone wants to hear of.
CREATE TABLE IF NOT EXISTS `friend_alerts` (
  `user_id` int NOT NULL COMMENT 'who is notified',
  `friend_id` int NOT NULL,
  PRIMARY KEY (`user_id`, `friend_id`),
  KEY `friend_id` (`friend_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2026-12: festival pages (see api/lib/festival-pages.php). Everyone has their own row in festivals; those of the
-- same festival in the same year share one of these.
CREATE TABLE IF NOT EXISTS `festival_pages` (
  `id` int NOT NULL AUTO_INCREMENT,
  `name_key` varchar(200) NOT NULL COMMENT 'see festival_name_key()',
  `year` smallint NOT NULL COMMENT 'it starts in',
  `place_key` varchar(200) NOT NULL COMMENT 'its city; empty until someone gives one',
  `created_at` datetime NOT NULL COMMENT 'UTC',
  `info_key` char(64) NOT NULL DEFAULT '' COMMENT 'the place and dates the info is for',
  `info` mediumtext COMMENT 'JSON: see festival_info()',
  `info_until` datetime DEFAULT NULL COMMENT 'UTC; when to look it up again',
  PRIMARY KEY (`id`),
  KEY `name_key` (`name_key`, `year`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- What people write on them: forum topics and replies, tips, and the chat.
CREATE TABLE IF NOT EXISTS `festival_posts` (
  `id` int NOT NULL AUTO_INCREMENT,
  `page_id` int NOT NULL,
  `user_id` int NOT NULL,
  `kind` enum('topic','reply','tip','chat') NOT NULL,
  `parent_id` int DEFAULT NULL COMMENT 'the topic a reply is to',
  `section` varchar(20) NOT NULL DEFAULT '' COMMENT 'what a tip is about: see TIP_SECTIONS',
  `title` varchar(150) NOT NULL DEFAULT '' COMMENT 'of a topic',
  `body` text NOT NULL,
  `held` tinyint NOT NULL DEFAULT 0 COMMENT 'hidden after reports',
  `created_at` datetime NOT NULL COMMENT 'UTC',
  PRIMARY KEY (`id`),
  KEY `page` (`page_id`, `kind`, `id`),
  KEY `parent_id` (`parent_id`),
  KEY `user_id` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET @step := (SELECT IF(COUNT(*) = 0,
  'ALTER TABLE festivals ADD COLUMN page_id int DEFAULT NULL COMMENT \'its festival page; NULL: not worked out yet\', ADD KEY page_id (page_id)',
  'DO 0')
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'festivals' AND COLUMN_NAME = 'page_id');
PREPARE step FROM @step;
EXECUTE step;
DEALLOCATE PREPARE step;

SET @step := (SELECT IF(COUNT(*) = 0,
  'ALTER TABLE festivals ADD COLUMN chat_seen_id int NOT NULL DEFAULT 0 COMMENT \'the last chat message read\'',
  'DO 0')
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'festivals' AND COLUMN_NAME = 'chat_seen_id');
PREPARE step FROM @step;
EXECUTE step;
DEALLOCATE PREPARE step;

SET @step := (SELECT IF(COUNT(*) = 0,
  'ALTER TABLE festivals ADD COLUMN packing text COMMENT \'JSON: your packing list; NULL: the usual one\'',
  'DO 0')
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'festivals' AND COLUMN_NAME = 'packing');
PREPARE step FROM @step;
EXECUTE step;
DEALLOCATE PREPARE step;

SET @step := (SELECT IF(COUNT(*) = 1,
  'ALTER TABLE reports MODIFY COLUMN kind enum(\'rating\',\'comment\',\'stub_comment\',\'media\',\'person\',\'festival_post\') NOT NULL',
  'DO 0')
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'reports' AND COLUMN_NAME = 'kind' AND COLUMN_TYPE NOT LIKE '%festival_post%');
PREPARE step FROM @step;
EXECUTE step;
DEALLOCATE PREPARE step;

SET @step := (SELECT IF(COUNT(*) = 1,
  'ALTER TABLE likes MODIFY COLUMN kind enum(\'rating\',\'comment\',\'stub_comment\',\'festival_post\') NOT NULL',
  'DO 0')
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'likes' AND COLUMN_NAME = 'kind' AND COLUMN_TYPE NOT LIKE '%festival_post%');
PREPARE step FROM @step;
EXECUTE step;
DEALLOCATE PREPARE step;

-- 2026-12: pages for single shows, with prices (see api/lib/show-pages.php).
SET @step := (SELECT IF(COUNT(*) = 0,
  'ALTER TABLE festival_pages ADD COLUMN kind enum(\'festival\',\'show\') NOT NULL DEFAULT \'festival\' COMMENT \'show: a single concert (api/lib/show-pages.php)\' AFTER id, ADD COLUMN date date DEFAULT NULL COMMENT \'of a show\', ADD COLUMN facts text COMMENT \'JSON: what Ticketmaster says of a show; NULL: only what people added\', ADD COLUMN prices mediumtext COMMENT \'JSON: see show_prices()\', ADD COLUMN prices_until datetime DEFAULT NULL COMMENT \'UTC; when to look them up again\'',
  'DO 0')
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'festival_pages' AND COLUMN_NAME = 'kind');
PREPARE step FROM @step;
EXECUTE step;
DEALLOCATE PREPARE step;

SET @step := (SELECT IF(COUNT(*) = 0,
  'ALTER TABLE concerts ADD COLUMN page_id int DEFAULT NULL COMMENT \'its show page (festival_pages); NULL: not worked out yet, or it was at a festival\', ADD COLUMN chat_seen_id int NOT NULL DEFAULT 0 COMMENT \'the last message read in the chat of its page\', ADD KEY page_id (page_id, date)',
  'DO 0')
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'concerts' AND COLUMN_NAME = 'page_id');
PREPARE step FROM @step;
EXECUTE step;
DEALLOCATE PREPARE step;

-- What people paid for a ticket to a show, or saw it for (see api/lib/show-pages.php). Shown without who added it.
CREATE TABLE IF NOT EXISTS `show_prices` (
  `id` int NOT NULL AUTO_INCREMENT,
  `page_id` int NOT NULL,
  `user_id` int NOT NULL,
  `kind` enum('paid','seen') NOT NULL,
  `amount` decimal(10,2) NOT NULL COMMENT 'for one ticket',
  `currency` char(3) NOT NULL,
  `seller` varchar(20) NOT NULL COMMENT 'see PRICE_SELLERS',
  `day` date NOT NULL,
  `created_at` datetime NOT NULL COMMENT 'UTC',
  PRIMARY KEY (`id`),
  KEY `page_id` (`page_id`, `day`),
  KEY `user_id` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Shows someone hasn't added, but tracks the prices of.
CREATE TABLE IF NOT EXISTS `show_watches` (
  `user_id` int NOT NULL,
  `page_id` int NOT NULL,
  `created_at` datetime NOT NULL COMMENT 'UTC',
  PRIMARY KEY (`user_id`, `page_id`),
  KEY `page_id` (`page_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2026-12: notifications in browsers and by email, and ones made by the site itself (see api/lib/notify.php).
-- Which emails someone gets. No row: what EMAIL_SETTINGS says.
CREATE TABLE IF NOT EXISTS `email_settings` (
  `user_id` int NOT NULL,
  `likes` tinyint NOT NULL DEFAULT 0,
  `comments` tinyint NOT NULL DEFAULT 1,
  `photos` tinyint NOT NULL DEFAULT 0,
  `requests` tinyint NOT NULL DEFAULT 1,
  `invites` tinyint NOT NULL DEFAULT 1,
  `forum` tinyint NOT NULL DEFAULT 0,
  `prices` tinyint NOT NULL DEFAULT 0,
  `reminders` tinyint NOT NULL DEFAULT 0,
  `shows` tinyint NOT NULL DEFAULT 1,
  PRIMARY KEY (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- What the background work remembers about someone.
CREATE TABLE IF NOT EXISTS `notify_state` (
  `user_id` int NOT NULL,
  `time_zone` varchar(64) NOT NULL DEFAULT '' COMMENT 'their browser''s, e.g. America/Toronto',
  `email_since` datetime DEFAULT NULL COMMENT 'UTC: the first thing they have not been emailed about; NULL: nothing waits',
  `emailed_until` datetime DEFAULT NULL COMMENT 'UTC: nothing from before this is emailed: it was, or they came and saw it',
  `shows_checked_at` datetime DEFAULT NULL COMMENT 'UTC: when their area was last checked for new shows',
  PRIMARY KEY (`user_id`),
  KEY `email_since` (`email_since`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Browsers that get notifications (Web Push).
CREATE TABLE IF NOT EXISTS `web_push` (
  `id` int NOT NULL AUTO_INCREMENT,
  `user_id` int NOT NULL COMMENT 'who is logged in in it',
  `endpoint_hash` char(64) CHARACTER SET ascii NOT NULL COMMENT 'sha256',
  `endpoint` varchar(1000) CHARACTER SET ascii NOT NULL COMMENT 'the address the browser''s maker gave it',
  `p256dh` varchar(100) CHARACTER SET ascii NOT NULL COMMENT 'its public key, base64url',
  `auth` varchar(40) CHARACTER SET ascii NOT NULL COMMENT 'base64url',
  `login_version` int NOT NULL COMMENT 'users.login_version when it logged in',
  `seen_at` datetime NOT NULL COMMENT 'UTC',
  PRIMARY KEY (`id`),
  UNIQUE KEY `endpoint_hash` (`endpoint_hash`),
  KEY `user_id` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Things in the bell that nobody did: a price that dropped, a show today. Kept for BELL_DAYS.
CREATE TABLE IF NOT EXISTS `user_alerts` (
  `id` int NOT NULL AUTO_INCREMENT,
  `user_id` int NOT NULL,
  `alert_key` varchar(80) CHARACTER SET ascii NOT NULL COMMENT 'the same thing is only told once',
  `kind` enum('price_drop','new_shows','show_day','rate_show') NOT NULL,
  `concert_id` int DEFAULT NULL COMMENT 'gone from the bell when that is',
  `festival_id` int DEFAULT NULL,
  `page_id` int DEFAULT NULL,
  `title` varchar(300) NOT NULL,
  `text` varchar(500) NOT NULL DEFAULT '',
  `open` varchar(300) NOT NULL COMMENT 'JSON: see notifications()',
  `credit` varchar(400) NOT NULL DEFAULT '' COMMENT 'JSON {name, url}: who a price comes from',
  `created_at` datetime NOT NULL COMMENT 'UTC',
  PRIMARY KEY (`id`),
  UNIQUE KEY `once` (`user_id`, `alert_key`),
  KEY `created_at` (`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Artists someone has been told (or already knew) are coming near them.
CREATE TABLE IF NOT EXISTS `known_shows` (
  `user_id` int NOT NULL,
  `artist_key` varchar(200) NOT NULL,
  `seen_at` datetime NOT NULL COMMENT 'UTC: the last time it was on their Discover page',
  PRIMARY KEY (`user_id`, `artist_key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Keys the site makes for itself, and when background work last ran.
CREATE TABLE IF NOT EXISTS `site_state` (
  `name` varchar(40) NOT NULL,
  `value` text NOT NULL,
  PRIMARY KEY (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET @step := (SELECT IF(COUNT(*) = 0,
  'ALTER TABLE push_settings ADD COLUMN forum tinyint NOT NULL DEFAULT 1, ADD COLUMN chat tinyint NOT NULL DEFAULT 1, ADD COLUMN prices tinyint NOT NULL DEFAULT 1, ADD COLUMN reminders tinyint NOT NULL DEFAULT 1, ADD COLUMN shows tinyint NOT NULL DEFAULT 1',
  'DO 0')
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'push_settings' AND COLUMN_NAME = 'forum');
PREPARE step FROM @step;
EXECUTE step;
DEALLOCATE PREPARE step;

SET @step := (SELECT IF(COUNT(*) = 0,
  'ALTER TABLE show_watches ADD COLUMN price decimal(10,2) DEFAULT NULL COMMENT \'what a drop is counted from: when they last heard, or the highest since\', ADD COLUMN currency char(3) NOT NULL DEFAULT \'\', ADD COLUMN with_fees tinyint NOT NULL DEFAULT 0, ADD COLUMN price_at datetime DEFAULT NULL COMMENT \'UTC\', ADD COLUMN told_at datetime DEFAULT NULL COMMENT \'UTC: when they last heard of a drop\'',
  'DO 0')
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'show_watches' AND COLUMN_NAME = 'price');
PREPARE step FROM @step;
EXECUTE step;
DEALLOCATE PREPARE step;

SET @step := (SELECT IF(COUNT(*) = 0,
  'ALTER TABLE users ADD COLUMN email_confirmed_at datetime DEFAULT NULL COMMENT \'UTC: when they showed that the address is theirs; no notifications are emailed before\'',
  'DO 0')
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'email_confirmed_at');
PREPARE step FROM @step;
EXECUTE step;
DEALLOCATE PREPARE step;
-- Google and Apple have checked the addresses they give.
UPDATE users u JOIN user_identities i ON i.user_id = u.id AND i.email <> '' AND LOWER(i.email) = LOWER(u.email)
   SET u.email_confirmed_at = UTC_TIMESTAMP() WHERE u.email_confirmed_at IS NULL;

SET @step := (SELECT IF(COUNT(*) = 0,
  'ALTER TABLE users ADD COLUMN new_email varchar(100) NOT NULL DEFAULT \'\' COMMENT \'the address they want instead, until its link is opened\' AFTER email_confirmed_at',
  'DO 0')
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'new_email');
PREPARE step FROM @step;
EXECUTE step;
DEALLOCATE PREPARE step;

CREATE TABLE IF NOT EXISTS `error_reports` (
  `error_key` char(64) CHARACTER SET ascii NOT NULL COMMENT 'the same problem has the same one',
  `source` enum('server','browser') NOT NULL,
  `message` varchar(500) NOT NULL,
  `detail` text NOT NULL COMMENT 'where in the code',
  `page` varchar(200) NOT NULL DEFAULT '' COMMENT 'the last one it happened on, without ids',
  `browser` varchar(300) NOT NULL DEFAULT '',
  `times` int NOT NULL DEFAULT 1,
  `waiting` int NOT NULL DEFAULT 1 COMMENT 'times since it was last emailed',
  `first_at` datetime NOT NULL COMMENT 'UTC',
  `last_at` datetime NOT NULL COMMENT 'UTC; deleted 30 days later',
  PRIMARY KEY (`error_key`),
  KEY `last_at` (`last_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET @step := (SELECT IF(COUNT(*) = 0,
  'ALTER TABLE users ADD COLUMN start_done tinyint NOT NULL DEFAULT 0 COMMENT \'1: they put the first steps on the home page away\'',
  'DO 0')
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'start_done');
PREPARE step FROM @step;
EXECUTE step;
DEALLOCATE PREPARE step;

-- 2027-01: push_devices.platform, and room for Google's longer tokens: notifications on the Android app (see api/lib/fcm.php).
SET @step := (SELECT IF(COUNT(*) = 0,
  'ALTER TABLE push_devices MODIFY token varchar(500) CHARACTER SET ascii NOT NULL COMMENT \'Apple\'\'s or Google\'\'s address for the app on that phone\', ADD COLUMN platform enum(\'ios\',\'android\') NOT NULL DEFAULT \'ios\' AFTER token',
  'DO 0')
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'push_devices' AND COLUMN_NAME = 'platform');
PREPARE step FROM @step;
EXECUTE step;
DEALLOCATE PREPARE step;
