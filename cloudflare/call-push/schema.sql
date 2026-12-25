CREATE TABLE IF NOT EXISTS devices (
 device_hash TEXT PRIMARY KEY,
 endpoint_hash TEXT NOT NULL UNIQUE,
 uid TEXT NOT NULL,
 endpoint TEXT NOT NULL,
 p256dh TEXT NOT NULL,
 auth_secret TEXT NOT NULL,
 updated_at INTEGER NOT NULL,
 expires_at INTEGER NOT NULL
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
