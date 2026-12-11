CREATE TABLE oauth_client_metadata (
  client_id TEXT PRIMARY KEY REFERENCES oauth_clients(id),
  grant_types TEXT NOT NULL
);
CREATE TABLE oauth_refresh_tokens (
  hash TEXT PRIMARY KEY,
  grant_id TEXT NOT NULL REFERENCES oauth_grants(id),
  expires INTEGER NOT NULL,
  used INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX oauth_refresh_grant ON oauth_refresh_tokens(grant_id);
