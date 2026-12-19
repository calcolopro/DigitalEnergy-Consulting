-- D1 schema for the website chat. Applied by hand once per database:
--   wrangler d1 execute <database> --remote --file server/chat/schema.sql
CREATE TABLE IF NOT EXISTS conversations (
  id          TEXT PRIMARY KEY,
  created_at  INTEGER NOT NULL,           -- unix seconds
  day         TEXT NOT NULL,              -- YYYY-MM-DD, UTC
  ip_hash     TEXT NOT NULL,              -- salted, changes every day
  locale      TEXT NOT NULL,
  turns       INTEGER NOT NULL DEFAULT 0, -- visitor messages accepted so far
  busy_until  INTEGER NOT NULL DEFAULT 0, -- one model call at a time per conversation
  messages    TEXT NOT NULL DEFAULT '[]', -- JSON: [{role, content}]
  pending     TEXT,                       -- JSON: {lead, thanks} waiting for the visitor's confirmation
  confirmed   INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS conversations_day ON conversations (day);
CREATE INDEX IF NOT EXISTS conversations_ip ON conversations (ip_hash, day);

CREATE TABLE IF NOT EXISTS leads (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  conversation_id TEXT NOT NULL UNIQUE,   -- one request per conversation, enforced by the database
  created_at      INTEGER NOT NULL,
  locale          TEXT NOT NULL,
  language        TEXT NOT NULL,
  name            TEXT NOT NULL,
  contact         TEXT NOT NULL,
  business        TEXT NOT NULL,
  need            TEXT NOT NULL,
  notified        INTEGER NOT NULL DEFAULT 0, -- 1 once the owner's Telegram notice was accepted
  source          TEXT NOT NULL DEFAULT 'chat', -- 'chat', or 'form' when the visitor filled the fallback form
  ip_hash         TEXT NOT NULL DEFAULT '',     -- only for 'form' requests sent without a conversation
  day             TEXT NOT NULL DEFAULT ''      -- YYYY-MM-DD, UTC
);
