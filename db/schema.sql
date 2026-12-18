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
  PRIMARY KEY (`id`),
  UNIQUE KEY `username` (`username`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `concerts` (
  `id` int NOT NULL AUTO_INCREMENT,
  `artist` text NOT NULL,
  `shared_with` varchar(500) NOT NULL DEFAULT '' COMMENT 'other headliners of a shared bill, e.g. "Headstones & Finger Eleven"',
  `date` date NOT NULL,
  `location` text NOT NULL,
  `cover_img` text NOT NULL,
  `rating` decimal(2,1) DEFAULT NULL COMMENT '0 to 5 stars in halves; NULL = not rated',
  `rating_note` varchar(1000) NOT NULL DEFAULT '' COMMENT 'what the user wrote about their rating',
  `stub_id` int DEFAULT NULL COMMENT 'shared with friends who went: every concert row with this stub_id is one person on the stub',
  `rated_at` datetime DEFAULT NULL COMMENT 'UTC, when the rating or note last changed; NULL for ratings from before it was kept',
  `user_id` int NOT NULL,
  PRIMARY KEY (`id`),
  KEY `user_id` (`user_id`),
  KEY `stub_id` (`stub_id`)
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
  PRIMARY KEY (`id`),
  KEY `user_id` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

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
