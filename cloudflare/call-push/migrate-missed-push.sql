-- Inspect PRAGMA table_info(devices) first; apply exactly once. Existing devices remain opted out.
ALTER TABLE devices ADD COLUMN missed_enabled INTEGER NOT NULL DEFAULT 0 CHECK(missed_enabled IN (0,1));
