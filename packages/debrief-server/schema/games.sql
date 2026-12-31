-- Games that were sent by themselves. No row says whose it is, or which others are theirs.
-- (One that its player attached to feedback too has the same moves there.)
-- The id is random and the rows are kept in its order, so not in that of their arrival.
CREATE TABLE IF NOT EXISTS debrief_games (
    id TEXT PRIMARY KEY,
    app TEXT NOT NULL,
    day INTEGER NOT NULL,
    level TEXT NOT NULL,
    ended TEXT NOT NULL,
    steps INTEGER NOT NULL,
    replay TEXT NOT NULL
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS debrief_games_day ON debrief_games (app, day, level);
