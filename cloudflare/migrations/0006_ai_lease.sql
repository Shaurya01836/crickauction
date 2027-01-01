-- Local migration only (do NOT apply to production until approved).
-- Moves terminal-room AI rating locks out of Durable Objects into D1.
CREATE TABLE IF NOT EXISTS ai_leases (
  auction_id TEXT PRIMARY KEY,
  owner TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);

