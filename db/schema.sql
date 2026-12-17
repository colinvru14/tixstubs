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
  `user_id` int NOT NULL,
  PRIMARY KEY (`id`),
  KEY `user_id` (`user_id`)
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
