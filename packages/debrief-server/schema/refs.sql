-- Sums of players by the link they first came by. No row is about any one of them.
CREATE TABLE IF NOT EXISTS debrief_refs (
    app TEXT NOT NULL,
    since INTEGER NOT NULL,   -- the day they first played, in days since 1970
    ref TEXT NOT NULL,
    what TEXT NOT NULL,
    players INTEGER NOT NULL,
    PRIMARY KEY (app, since, ref, what)
);
