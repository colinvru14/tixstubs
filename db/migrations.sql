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
