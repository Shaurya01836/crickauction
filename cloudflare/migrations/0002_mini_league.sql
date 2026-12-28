-- Apply once to the directory database. No changes to auction tables.
CREATE TABLE IF NOT EXISTS league_members (
  code TEXT PRIMARY KEY,
  uid TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS league_friends (
  sender TEXT NOT NULL REFERENCES league_members(code),
  recipient TEXT NOT NULL REFERENCES league_members(code),
  accepted INTEGER NOT NULL DEFAULT 0 CHECK (accepted IN (0,1)),
  CHECK (sender <> recipient),
  PRIMARY KEY (sender, recipient)
);
CREATE UNIQUE INDEX IF NOT EXISTS league_pair ON league_friends(min(sender, recipient), max(sender, recipient));
CREATE INDEX IF NOT EXISTS league_inbox ON league_friends(recipient);

-- One current question and one all-time best per member and game.
CREATE TABLE IF NOT EXISTS league_runs (
  code TEXT NOT NULL REFERENCES league_members(code),
  game TEXT NOT NULL CHECK (game IN ('higher-or-lower','odd-one-out','career-path')),
  turn TEXT NOT NULL,
  state TEXT,
  streak INTEGER NOT NULL DEFAULT 0,
  best INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (code, game)
);
CREATE INDEX IF NOT EXISTS league_top ON league_runs(game, best DESC, code) WHERE best > 0;
