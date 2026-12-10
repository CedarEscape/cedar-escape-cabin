-- Owner dashboard (private, behind Cloudflare Access). New tables only; nothing
-- existing is altered. Safe to re-run (IF NOT EXISTS).

-- Key/value settings: goal, stretch, monthly targets (JSON), cleaning cost, links...
CREATE TABLE IF NOT EXISTS owner_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL            -- JSON-encoded
);

-- One-off expenses (also where CSV imports land).
CREATE TABLE IF NOT EXISTS owner_expenses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date TEXT NOT NULL,            -- YYYY-MM-DD
  category TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  amount_cents INTEGER NOT NULL,
  source TEXT NOT NULL DEFAULT 'manual',   -- manual | csv
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_owner_expenses_date ON owner_expenses(date);

-- Recurring entries expand automatically (monthly or annual); no rows are copied.
CREATE TABLE IF NOT EXISTS owner_recurring (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  category TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  amount_cents INTEGER NOT NULL,
  frequency TEXT NOT NULL CHECK (frequency IN ('monthly','annual')),
  day_of_month INTEGER NOT NULL DEFAULT 1,
  month INTEGER,                 -- 1-12, annual entries only
  start_date TEXT,
  end_date TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Weekend price log: you fill this in; the Pricing Watch card reads the newest row.
CREATE TABLE IF NOT EXISTS owner_price_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  logged_on TEXT NOT NULL,
  stay_from TEXT NOT NULL,
  stay_to TEXT NOT NULL,
  my_price_cents INTEGER NOT NULL,
  comp_median_cents INTEGER NOT NULL,
  note TEXT NOT NULL DEFAULT ''
);

-- Cached, slimmed Hospitable data so the page loads fast and "Refresh now" has a timestamp.
CREATE TABLE IF NOT EXISTS owner_cache (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
