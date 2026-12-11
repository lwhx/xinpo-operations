ALTER TABLE phone_accounts ADD COLUMN publish_interval_days INTEGER;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
