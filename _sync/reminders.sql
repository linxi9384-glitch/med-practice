CREATE TABLE IF NOT EXISTS reminders (
  sender TEXT NOT NULL CHECK (sender IN ('sync', 'limited', 'extra')),
  recipient TEXT NOT NULL CHECK (recipient IN ('sync', 'limited', 'extra') AND recipient <> sender),
  id TEXT NOT NULL,
  sent_at INTEGER NOT NULL,
  PRIMARY KEY (sender, recipient)
);
