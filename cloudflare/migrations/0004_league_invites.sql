-- Short-lived 1v1 mini-game challenges between accepted friends.
CREATE TABLE IF NOT EXISTS league_invites (
  id TEXT PRIMARY KEY,
  sender TEXT NOT NULL REFERENCES league_members(code),
  recipient TEXT NOT NULL REFERENCES league_members(code),
  game TEXT NOT NULL CHECK (game IN ('stat-ladder','stat-auction','stat-duel','franchise-roulette','blind-ranking')),
  room_code TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS league_invites_inbox ON league_invites(recipient, expires_at);

