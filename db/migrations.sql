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
