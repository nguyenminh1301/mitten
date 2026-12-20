PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS patients (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  first_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  time_zone TEXT NOT NULL,
  regimen_tags TEXT NOT NULL,
  is_demo_persona INTEGER NOT NULL DEFAULT 0,
  age INTEGER NOT NULL,
  cycle_number INTEGER NOT NULL,
  cycle_start_date TEXT NOT NULL,
  callable INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS caregivers (
  id TEXT PRIMARY KEY,
  patient_id TEXT NOT NULL REFERENCES patients(id),
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  relationship TEXT NOT NULL,
  priority INTEGER NOT NULL,
  callable INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS care_plans (
  patient_id TEXT PRIMARY KEY REFERENCES patients(id),
  call_time TEXT NOT NULL,
  retry_delay_minutes INTEGER NOT NULL,
  max_attempts_per_day INTEGER NOT NULL,
  medications TEXT NOT NULL,
  missed_calls_before_alert INTEGER NOT NULL,
  family_sms INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS calls (
  id TEXT PRIMARY KEY,
  patient_id TEXT NOT NULL REFERENCES patients(id),
  direction TEXT NOT NULL,
  trigger TEXT NOT NULL,
  twilio_call_sid TEXT UNIQUE,
  relay_token TEXT NOT NULL,
  status TEXT NOT NULL,
  outcome TEXT,
  level TEXT,
  started_at TEXT NOT NULL,
  ended_at TEXT,
  summary TEXT,
  open_items TEXT NOT NULL DEFAULT '[]'
);
CREATE INDEX IF NOT EXISTS calls_patient_started ON calls(patient_id, started_at);

CREATE TABLE IF NOT EXISTS turns (
  id INTEGER PRIMARY KEY,
  call_id TEXT NOT NULL REFERENCES calls(id),
  seq INTEGER NOT NULL,
  speaker TEXT NOT NULL,
  text TEXT NOT NULL,
  at TEXT NOT NULL,
  UNIQUE (call_id, seq)
);

CREATE TABLE IF NOT EXISTS observations (
  id INTEGER PRIMARY KEY,
  call_id TEXT NOT NULL REFERENCES calls(id),
  slot TEXT NOT NULL,
  name TEXT,
  value_num REAL,
  unit TEXT,
  data TEXT NOT NULL,
  recorded_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS observations_call ON observations(call_id);

CREATE TABLE IF NOT EXISTS alerts (
  id TEXT PRIMARY KEY,
  patient_id TEXT NOT NULL REFERENCES patients(id),
  call_id TEXT REFERENCES calls(id),
  level TEXT NOT NULL,
  rule_ids TEXT NOT NULL,
  reasons TEXT NOT NULL,
  created_at TEXT NOT NULL,
  handled_by TEXT,
  handled_at TEXT
);
CREATE INDEX IF NOT EXISTS alerts_patient_handled ON alerts(patient_id, handled_at);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  alert_id TEXT NOT NULL REFERENCES alerts(id),
  caregiver_id TEXT NOT NULL REFERENCES caregivers(id),
  channel TEXT NOT NULL,
  to_number TEXT NOT NULL,
  message TEXT NOT NULL,
  status TEXT NOT NULL,
  twilio_call_sid TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS config (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
