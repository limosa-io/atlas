CREATE TABLE IF NOT EXISTS mail_usage (
  month TEXT PRIMARY KEY,
  attempts INTEGER NOT NULL CHECK(attempts >= 0)
);
