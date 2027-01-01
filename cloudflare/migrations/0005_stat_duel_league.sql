-- Extend league_runs game CHECK constraint to include 'stat-duel'.
CREATE TABLE league_runs_new (
  code TEXT NOT NULL REFERENCES league_members(code),
  game TEXT NOT NULL CHECK (game IN ('higher-or-lower','odd-one-out','career-path','stat-duel')),
  turn TEXT NOT NULL,
  state TEXT,
  streak INTEGER NOT NULL DEFAULT 0,
  best INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (code, game)
);
INSERT INTO league_runs_new (code, game, turn, state, streak, best)
  SELECT code, game, turn, state, streak, best FROM league_runs;
DROP TABLE league_runs;
ALTER TABLE league_runs_new RENAME TO league_runs;
CREATE INDEX IF NOT EXISTS league_top ON league_runs(game, best DESC, code) WHERE best > 0;

