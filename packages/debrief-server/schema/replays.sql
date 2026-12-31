-- Games that players sent with what they wrote. Deleted with it.
CREATE TABLE IF NOT EXISTS debrief_replays (
    feedback INTEGER PRIMARY KEY, -- of debrief_feedback
    app TEXT NOT NULL,
    day INTEGER NOT NULL,
    replay TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS debrief_replays_day ON debrief_replays (app, day);
