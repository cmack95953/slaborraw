CREATE TABLE IF NOT EXISTS sync_keys (
  key_hash TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS history (
  key_hash TEXT NOT NULL,
  id TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0,
  payload TEXT NOT NULL,
  thumb_key TEXT,
  PRIMARY KEY (key_hash, id)
);

CREATE INDEX IF NOT EXISTS history_key_updated ON history (key_hash, updated_at DESC);
