-- Sums of players. No row is about any one of them.
CREATE TABLE IF NOT EXISTS debrief_counts (
    app TEXT NOT NULL,
    since INTEGER NOT NULL,   -- the day they first played, in days since 1970
    build TEXT NOT NULL,
    what TEXT NOT NULL,
    players INTEGER NOT NULL,
    PRIMARY KEY (app, since, build, what)
);
