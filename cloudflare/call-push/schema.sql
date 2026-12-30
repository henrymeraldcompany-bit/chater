CREATE TABLE IF NOT EXISTS devices (
 device_hash TEXT PRIMARY KEY,
 endpoint_hash TEXT NOT NULL UNIQUE,
 uid TEXT NOT NULL,
 endpoint TEXT NOT NULL,
 p256dh TEXT NOT NULL,
 auth_secret TEXT NOT NULL,
 updated_at INTEGER NOT NULL,
 expires_at INTEGER NOT NULL,
 call_enabled INTEGER NOT NULL DEFAULT 1 CHECK(call_enabled IN (0,1)),
 message_enabled INTEGER NOT NULL DEFAULT 0 CHECK(message_enabled IN (0,1)),
 missed_enabled INTEGER NOT NULL DEFAULT 0 CHECK(missed_enabled IN (0,1))
);
CREATE INDEX IF NOT EXISTS devices_uid_active ON devices(uid,expires_at);
CREATE TABLE IF NOT EXISTS sent_calls(call_id TEXT PRIMARY KEY,expires_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS sent_calls_expiry ON sent_calls(expires_at);
CREATE TABLE IF NOT EXISTS device_versions (
 device_hash TEXT PRIMARY KEY,
 sequence INTEGER NOT NULL,
 updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS devices_expiry ON devices(expires_at);

CREATE TABLE IF NOT EXISTS message_prefs (uid TEXT PRIMARY KEY, muted_direct TEXT NOT NULL, muted_groups TEXT NOT NULL, blocked TEXT NOT NULL, updated_at INTEGER NOT NULL, version INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS sent_messages (message_key TEXT PRIMARY KEY, expires_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS sent_messages_expiry ON sent_messages(expires_at);
CREATE TABLE IF NOT EXISTS message_rate (uid TEXT NOT NULL, bucket INTEGER NOT NULL, attempts INTEGER NOT NULL, PRIMARY KEY(uid,bucket));
CREATE INDEX IF NOT EXISTS message_rate_bucket ON message_rate(bucket);
