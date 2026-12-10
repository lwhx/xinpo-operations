CREATE TABLE phone_accounts (
  id TEXT PRIMARY KEY,
  account TEXT NOT NULL,
  positioning TEXT NOT NULL,
  phone_number TEXT NOT NULL DEFAULT ''
);
--> statement-breakpoint
CREATE TABLE series_folders (
  id TEXT PRIMARY KEY,
  phone_id TEXT NOT NULL REFERENCES phone_accounts(id),
  name TEXT NOT NULL,
  path TEXT NOT NULL DEFAULT ''
);
--> statement-breakpoint
CREATE TABLE notes (
  id TEXT PRIMARY KEY,
  phone_id TEXT NOT NULL REFERENCES phone_accounts(id),
  series_id TEXT REFERENCES series_folders(id),
  folder_name TEXT NOT NULL,
  product TEXT NOT NULL DEFAULT '',
  model TEXT NOT NULL DEFAULT '',
  generated_date TEXT,
  folder_path TEXT NOT NULL DEFAULT '',
  material_stage TEXT NOT NULL CHECK (material_stage IN ('preparing', 'ready', 'archived')),
  remarks TEXT NOT NULL DEFAULT '',
  publications TEXT NOT NULL CHECK (json_valid(publications)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1
);
--> statement-breakpoint
CREATE INDEX notes_phone_idx ON notes (phone_id);
--> statement-breakpoint
CREATE TABLE app_metadata (key TEXT PRIMARY KEY);
