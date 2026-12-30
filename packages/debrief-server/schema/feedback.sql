-- What people wrote and chose to send. The day only, and nothing about who.
CREATE TABLE IF NOT EXISTS debrief_feedback (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    app TEXT NOT NULL,
    build TEXT NOT NULL,
    said TEXT NOT NULL,
    about TEXT NOT NULL,
    day INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS debrief_feedback_day ON debrief_feedback (app, day);
