CREATE TABLE IF NOT EXISTS online_time (
  account TEXT NOT NULL CHECK (account IN ('sync', 'limited', 'extra')),
  day TEXT NOT NULL,
  milliseconds INTEGER NOT NULL CHECK (milliseconds >= 0 AND milliseconds <= 86400000),
  through INTEGER NOT NULL,
  PRIMARY KEY (account, day)
);
