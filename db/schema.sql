-- CrowdNote database schema (MySQL 8 / MariaDB). Creates empty tables; safe to re-run.
-- Changes to existing tables go in db/migrations.sql too, so databases created earlier catch up.
-- Production: SiteGround database dbblhpoqpqogsc. Local development: see README "Backend".

CREATE TABLE IF NOT EXISTS `users` (
  `id` int NOT NULL AUTO_INCREMENT,
  `fname` text NOT NULL,
  `lname` text NOT NULL,
  `username` varchar(32) NOT NULL,
  `password` text NOT NULL COMMENT 'password_hash() output, never plain text',
  `email` text NOT NULL,
  `account_made` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `photo` varchar(64) NOT NULL DEFAULT '' COMMENT 'profile photo file name in upload_dir/avatars, or empty',
  `hide_unrated` tinyint DEFAULT 0 COMMENT '1: friends do not see past shows without a rating; null: they do, but this person has not been told yet',
  `login_version` int NOT NULL DEFAULT 0 COMMENT 'goes up with a new password, which ends older sessions',
  `email_confirmed_at` datetime DEFAULT NULL COMMENT 'UTC: when they showed that the address is theirs; no notifications are emailed before',
  `new_email` varchar(100) NOT NULL DEFAULT '' COMMENT 'the address they want instead, until its link is opened',
  `bell_seen_at` datetime DEFAULT NULL COMMENT 'UTC: the latest thing in the bell they have seen (see api/lib/notifications.php)',
  `start_done` tinyint NOT NULL DEFAULT 0 COMMENT '1: they put the first steps on the home page away',
  PRIMARY KEY (`id`),
  UNIQUE KEY `username` (`username`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `concerts` (
  `id` int NOT NULL AUTO_INCREMENT,
  `artist` text NOT NULL,
  `artist_key` varchar(200) NOT NULL DEFAULT '' COMMENT 'band_key(artist), the same for every spelling; empty until filled in (api/lib/bands.php)',
  `shared_with` varchar(500) NOT NULL DEFAULT '' COMMENT 'other headliners of a shared bill, e.g. "Headstones & Finger Eleven"',
  `date` date NOT NULL,
  `location` text NOT NULL,
  `cover_img` text NOT NULL,
  `rating` decimal(2,1) DEFAULT NULL COMMENT '0 to 5 stars in halves; NULL = not rated',
  `rating_note` varchar(1000) NOT NULL DEFAULT '' COMMENT 'what the user wrote about their rating',
  `favourite_song` varchar(200) NOT NULL DEFAULT '' COMMENT 'their favourite of the night, kept with the rating',
  `stub_id` int DEFAULT NULL COMMENT 'shared with friends who went: every concert row with this stub_id is one person on the stub',
  `festival_id` int DEFAULT NULL COMMENT 'the user''s festival they saw it at',
  `stage` varchar(200) NOT NULL DEFAULT '' COMMENT 'at that festival',
  `rated_at` datetime DEFAULT NULL COMMENT 'UTC, when the rating or note last changed; NULL for ratings from before it was kept',
  `user_id` int NOT NULL,
  `visibility` enum('public','friends','private') NOT NULL DEFAULT 'public' COMMENT 'who may see it: private is only its owner',
  `held` tinyint NOT NULL DEFAULT 0 COMMENT '1: reported, so only its owner sees it',
  `page_id` int DEFAULT NULL COMMENT 'its show page (festival_pages); NULL: not worked out yet, or it was at a festival',
  `chat_seen_id` int NOT NULL DEFAULT 0 COMMENT 'the last message read in the chat of its page',
  PRIMARY KEY (`id`),
  KEY `user_id` (`user_id`),
  KEY `stub_id` (`stub_id`),
  KEY `artist_key` (`artist_key`),
  KEY `festival_id` (`festival_id`),
  KEY `page_id` (`page_id`, `date`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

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
  `concert_id` int NOT NULL COMMENT 'the inviter''s concert, copied for the friend on accepting; 0 for a festival',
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
  `held` tinyint NOT NULL DEFAULT 0 COMMENT '1: reported, so only its owner sees it',
  PRIMARY KEY (`id`),
  KEY `stub_id` (`stub_id`, `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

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

CREATE TABLE IF NOT EXISTS `festivals` (
  `id` int NOT NULL AUTO_INCREMENT,
  `festival` text NOT NULL,
  `start_date` date NOT NULL,
  `end_date` date NOT NULL,
  `location` text NOT NULL,
  `user_id` int NOT NULL,
  `cover_img` text NOT NULL,
  `stub_id` int DEFAULT NULL COMMENT 'shared with friends who went, like concerts.stub_id',
  `page_id` int DEFAULT NULL COMMENT 'its festival page; NULL: not worked out yet',
  `chat_seen_id` int NOT NULL DEFAULT 0 COMMENT 'the last chat message read',
  `packing` text COMMENT 'JSON: your packing list; NULL: the usual one',
  PRIMARY KEY (`id`),
  KEY `user_id` (`user_id`),
  KEY `stub_id` (`stub_id`),
  KEY `page_id` (`page_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Friends talking about someone's rating of a show, in the feed.
CREATE TABLE IF NOT EXISTS `rating_comments` (
  `id` int NOT NULL AUTO_INCREMENT,
  `concert_id` int NOT NULL COMMENT 'the rated concert row: its owner and their friends can comment',
  `user_id` int NOT NULL,
  `body` varchar(2000) NOT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `held` tinyint NOT NULL DEFAULT 0 COMMENT '1: reported, so only its owner sees it',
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

-- 2026-12: photos and videos on a stub, shared by everyone on it (see api/lib/media.php).
CREATE TABLE IF NOT EXISTS `stub_media` (
  `id` int NOT NULL AUTO_INCREMENT,
  `stub_id` int NOT NULL,
  `user_id` int NOT NULL COMMENT 'who added it',
  `kind` enum('photo','video') NOT NULL,
  `status` enum('uploading','processing','ready','failed') NOT NULL DEFAULT 'uploading' COMMENT 'processing: a video being made smaller',
  `size` bigint NOT NULL COMMENT 'bytes: while uploading, of the file being sent; once ready, of the file served',
  `received` bigint NOT NULL DEFAULT 0,
  `file` varchar(64) NOT NULL DEFAULT '' COMMENT 'in upload_dir/media',
  `thumb` varchar(64) NOT NULL DEFAULT '',
  `width` int NOT NULL DEFAULT 0,
  `height` int NOT NULL DEFAULT 0,
  `duration` decimal(7,2) DEFAULT NULL COMMENT 'seconds, for videos',
  `created_at` datetime NOT NULL COMMENT 'UTC',
  `ready_at` datetime DEFAULT NULL COMMENT 'UTC',
  `held` tinyint NOT NULL DEFAULT 0 COMMENT '1: reported, so only its owner sees it',
  PRIMARY KEY (`id`),
  KEY `stub_status` (`stub_id`, `status`),
  KEY `user_id` (`user_id`),
  KEY `file` (`file`),
  KEY `thumb` (`thumb`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Bands' average setlists from setlist.fm, kept for a week.
CREATE TABLE IF NOT EXISTS `band_setlists` (
  `artist_key` varchar(200) NOT NULL,
  `payload` mediumtext NOT NULL COMMENT 'JSON: the average setlist (see api/lib/setlistfm.php)',
  `checked_at` datetime NOT NULL COMMENT 'UTC',
  PRIMARY KEY (`artist_key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Invites sent by email, to someone who may not have an account (see api/lib/email-invites.php).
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

-- Who played in a city on a day, from setlist.fm. Kept for a day at most.
CREATE TABLE IF NOT EXISTS `festival_lineups` (
  `lineup_key` char(64) NOT NULL,
  `payload` mediumtext NOT NULL COMMENT 'JSON: see lineup_day()',
  `checked_at` datetime NOT NULL COMMENT 'UTC',
  PRIMARY KEY (`lineup_key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Links to set a new password (see api/lib/password-reset.php).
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
  `kind` enum('rating','comment','stub_comment','media','person','festival_post') NOT NULL,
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

-- 2026-12: likes on ratings and comments (see api/lib/likes.php).
CREATE TABLE IF NOT EXISTS `likes` (
  `kind` enum('rating','comment','stub_comment','festival_post') NOT NULL,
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
  `token` varchar(500) CHARACTER SET ascii NOT NULL COMMENT 'Apple''s or Google''s address for the app on that phone',
  `platform` enum('ios','android') NOT NULL DEFAULT 'ios',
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
  `requests` tinyint NOT NULL DEFAULT 1 COMMENT 'to be friends, and yours being accepted',
  `invites` tinyint NOT NULL DEFAULT 1 COMMENT 'to shows',
  `forum` tinyint NOT NULL DEFAULT 1 COMMENT 'replies in topics you wrote in',
  `chat` tinyint NOT NULL DEFAULT 1 COMMENT 'the first message you have not read',
  `prices` tinyint NOT NULL DEFAULT 1 COMMENT 'dropping, for shows you track',
  `reminders` tinyint NOT NULL DEFAULT 1 COMMENT 'a show today, and rating yesterday''s',
  `shows` tinyint NOT NULL DEFAULT 1 COMMENT 'new ones near you',
  PRIMARY KEY (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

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
  `kind` enum('festival','show') NOT NULL DEFAULT 'festival' COMMENT 'show: a single concert (api/lib/show-pages.php)',
  `name_key` varchar(200) NOT NULL COMMENT 'see festival_name_key()',
  `year` smallint NOT NULL COMMENT 'it starts in',
  `place_key` varchar(200) NOT NULL COMMENT 'its city; empty until someone gives one',
  `created_at` datetime NOT NULL COMMENT 'UTC',
  `info_key` char(64) NOT NULL DEFAULT '' COMMENT 'the place and dates the info is for',
  `info` mediumtext COMMENT 'JSON: see festival_info()',
  `info_until` datetime DEFAULT NULL COMMENT 'UTC; when to look it up again',
  `date` date DEFAULT NULL COMMENT 'of a show',
  `facts` text COMMENT 'JSON: what Ticketmaster says of a show; NULL: only what people added',
  `prices` mediumtext COMMENT 'JSON: see show_prices()',
  `prices_until` datetime DEFAULT NULL COMMENT 'UTC; when to look them up again',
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
  `price` decimal(10,2) DEFAULT NULL COMMENT 'what a drop is counted from: when they last heard, or the highest since',
  `currency` char(3) NOT NULL DEFAULT '',
  `with_fees` tinyint NOT NULL DEFAULT 0 COMMENT 'whether that price has them',
  `price_at` datetime DEFAULT NULL COMMENT 'UTC: when that price was seen',
  `told_at` datetime DEFAULT NULL COMMENT 'UTC: when they last heard of a drop',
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
