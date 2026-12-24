CREATE TABLE IF NOT EXISTS owner_reminders (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  recipient TEXT NOT NULL CHECK (recipient IN ('limited', 'extra')),
  id TEXT NOT NULL,
  sent_at INTEGER NOT NULL,
  UNIQUE (recipient, id)
);

CREATE INDEX IF NOT EXISTS owner_reminders_inbox ON owner_reminders (recipient, seq);
CREATE INDEX IF NOT EXISTS owner_reminders_expiry ON owner_reminders (sent_at);
