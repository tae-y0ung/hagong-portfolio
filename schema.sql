-- 배포 때 BAZE 가 이 파일을 D1 에 적용한다. 바꿀 때는 기존 표를 지우지 말고 더하기만 한다.
CREATE TABLE IF NOT EXISTS rate_limit (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  window_start INTEGER NOT NULL
);

-- 소유자가 /admin 에서 바꾸는 값(src/content.ts 의 settings). value 는 JSON. 없으면 content.ts 의 기본값.
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT
);

-- _base 의 /admin 견본이 쓰는 문의 표. 새 템플릿은 자기 표로 바꾸거나 지운다(아직 배포 전일 때만).
CREATE TABLE IF NOT EXISTS inquiry (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  contact TEXT NOT NULL,
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'new',
  assignee TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE TABLE IF NOT EXISTS lab_session (
  hash TEXT PRIMARY KEY, owner TEXT NOT NULL, email TEXT NOT NULL,
  expires INTEGER NOT NULL, unlocked INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS lab_lock (
  owner TEXT PRIMARY KEY, salt TEXT NOT NULL, digest TEXT NOT NULL,
  minutes INTEGER NOT NULL, attempts INTEGER NOT NULL, cooldown INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS lab_throttle (
  key TEXT PRIMARY KEY, used INTEGER NOT NULL, until_ms INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS lab_records (
  seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL CHECK (kind IN ('idea','project','log')),
  title TEXT NOT NULL, body TEXT NOT NULL, category TEXT NOT NULL DEFAULT '',
  tags TEXT NOT NULL DEFAULT '', extra TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT '', day TEXT NOT NULL DEFAULT '',
  source TEXT UNIQUE REFERENCES lab_records(id) ON DELETE RESTRICT,
  project TEXT REFERENCES lab_records(id) ON DELETE SET NULL,
  position INTEGER NOT NULL DEFAULT 0, created TEXT NOT NULL, updated TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS lab_records_kind ON lab_records(kind, position);
CREATE INDEX IF NOT EXISTS lab_records_project ON lab_records(project);
-- Extensions use the existing record key so old rows, attachments, and history stay untouched.
CREATE TABLE IF NOT EXISTS lab_record_types (
  record TEXT PRIMARY KEY REFERENCES lab_records(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK(kind IN ('research','paper','report','experiment','study','course','activity','education','award','volunteer'))
);
CREATE INDEX IF NOT EXISTS lab_record_types_kind ON lab_record_types(kind);
CREATE TABLE IF NOT EXISTS lab_sections (
  project TEXT NOT NULL REFERENCES lab_records(id) ON DELETE CASCADE,
  section INTEGER NOT NULL CHECK(section BETWEEN 1 AND 8), blocks TEXT NOT NULL DEFAULT '[]',
  PRIMARY KEY(project, section)
);
CREATE TABLE IF NOT EXISTS lab_history (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  project TEXT NOT NULL REFERENCES lab_records(id) ON DELETE CASCADE,
  note TEXT NOT NULL, at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS lab_archive_sections (
  record TEXT NOT NULL REFERENCES lab_record_types(record) ON DELETE CASCADE,
  section INTEGER NOT NULL CHECK(section BETWEEN 1 AND 10), blocks TEXT NOT NULL DEFAULT '[]',
  PRIMARY KEY(record,section)
);
CREATE INDEX IF NOT EXISTS lab_history_project ON lab_history(project, seq);
CREATE TABLE IF NOT EXISTS lab_files (
  id TEXT PRIMARY KEY, path TEXT NOT NULL UNIQUE, name TEXT NOT NULL, mime TEXT NOT NULL,
  size INTEGER NOT NULL, created TEXT NOT NULL, pending INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS lab_links (
  record TEXT NOT NULL REFERENCES lab_records(id) ON DELETE CASCADE,
  file TEXT NOT NULL REFERENCES lab_files(id) ON DELETE RESTRICT,
  caption TEXT NOT NULL DEFAULT '', position INTEGER NOT NULL DEFAULT 0,
  cover INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(record,file)
);
CREATE INDEX IF NOT EXISTS lab_links_file ON lab_links(file);
CREATE UNIQUE INDEX IF NOT EXISTS lab_links_cover ON lab_links(record) WHERE cover = 1;
CREATE TABLE IF NOT EXISTS lab_preferences (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TRIGGER IF NOT EXISTS lab_file_unlinked AFTER DELETE ON lab_links
WHEN NOT EXISTS(SELECT 1 FROM lab_links WHERE file=OLD.file)
BEGIN
  UPDATE lab_files SET pending=1 WHERE id=OLD.file;
END;
