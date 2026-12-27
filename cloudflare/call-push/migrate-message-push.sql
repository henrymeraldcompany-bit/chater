-- Add to the existing call-push D1 database only once; inspect table_info first.
ALTER TABLE devices ADD COLUMN call_enabled INTEGER NOT NULL DEFAULT 1 CHECK(call_enabled IN (0,1));
ALTER TABLE devices ADD COLUMN message_enabled INTEGER NOT NULL DEFAULT 0 CHECK(message_enabled IN (0,1));
CREATE TABLE IF NOT EXISTS message_prefs (uid TEXT PRIMARY KEY, muted_direct TEXT NOT NULL, muted_groups TEXT NOT NULL, blocked TEXT NOT NULL, updated_at INTEGER NOT NULL, version INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS sent_messages (message_key TEXT PRIMARY KEY, expires_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS sent_messages_expiry ON sent_messages(expires_at);
CREATE TABLE IF NOT EXISTS message_rate (uid TEXT NOT NULL, bucket INTEGER NOT NULL, attempts INTEGER NOT NULL, PRIMARY KEY(uid,bucket));
CREATE INDEX IF NOT EXISTS message_rate_bucket ON message_rate(bucket);
