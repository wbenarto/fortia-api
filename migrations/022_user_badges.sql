-- Streak badges. The streak, freezes and which badges are earned are recomputed from
-- logs every time (src/lib/streaks.ts); this table keeps what history can't tell us:
-- that a badge was earned (so it stays earned even if old logs are deleted or fall out
-- of the lookback) and whether the user has already seen its celebration.
-- count is for repeatable badges (perfect_week, comeback); a higher count re-celebrates.
CREATE TABLE IF NOT EXISTS user_badges (
  clerk_id TEXT NOT NULL,
  badge_key TEXT NOT NULL,
  earned_on DATE NOT NULL,
  count INTEGER NOT NULL DEFAULT 1,
  seen_at TIMESTAMP,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  PRIMARY KEY (clerk_id, badge_key)
);
