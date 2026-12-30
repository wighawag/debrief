-- What went wrong. The same error in the same build is counted, not kept twice.
CREATE TABLE IF NOT EXISTS debrief_errors (
    id TEXT PRIMARY KEY,      -- a hash of app, build, message and stack
    app TEXT NOT NULL,
    build TEXT NOT NULL,
    message TEXT NOT NULL,
    stack TEXT NOT NULL,
    about TEXT NOT NULL,      -- of the first time
    times INTEGER NOT NULL,
    first_day INTEGER NOT NULL,
    last_day INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS debrief_errors_day ON debrief_errors (app, first_day);
