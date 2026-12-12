-- ConnectX database schema (PostgreSQL)
-- Owner: Member 3 (Database Developer)
-- Safe to run more than once (IF NOT EXISTS everywhere).

CREATE TABLE IF NOT EXISTS users (
  id            SERIAL PRIMARY KEY,
  username      VARCHAR(50)  UNIQUE NOT NULL,
  email         VARCHAR(255) UNIQUE NOT NULL,
  password_hash TEXT         NOT NULL,
  avatar_url    TEXT,
  last_seen     TIMESTAMPTZ  DEFAULT now(),
  created_at    TIMESTAMPTZ  DEFAULT now()
);

CREATE TABLE IF NOT EXISTS conversations (
  id         SERIAL PRIMARY KEY,
  is_group   BOOLEAN      NOT NULL DEFAULT false,
  name       VARCHAR(100),                       -- only used for groups
  created_by INT REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ  DEFAULT now()
);

CREATE TABLE IF NOT EXISTS conversation_members (
  conversation_id      INT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  user_id              INT NOT NULL REFERENCES users(id)         ON DELETE CASCADE,
  last_read_message_id INT NOT NULL DEFAULT 0,   -- powers unread counters
  joined_at            TIMESTAMPTZ DEFAULT now(),
  PRIMARY KEY (conversation_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_members_user ON conversation_members(user_id);

CREATE TABLE IF NOT EXISTS messages (
  id              SERIAL PRIMARY KEY,
  conversation_id INT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  sender_id       INT NOT NULL REFERENCES users(id),
  body            TEXT,
  edited_at       TIMESTAMPTZ,
  deleted         BOOLEAN NOT NULL DEFAULT false,  -- soft delete
  created_at      TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_messages_conv ON messages(conversation_id, id DESC);

CREATE TABLE IF NOT EXISTS attachments (
  id         SERIAL PRIMARY KEY,
  message_id INT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
  file_url   TEXT NOT NULL,
  file_name  TEXT,
  mime_type  TEXT,
  size_bytes INT
);
CREATE INDEX IF NOT EXISTS idx_attachments_msg ON attachments(message_id);

-- One row per (message, recipient). 'delivered' is upgraded to 'read'.
CREATE TABLE IF NOT EXISTS message_status (
  message_id INT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
  user_id    INT NOT NULL REFERENCES users(id)    ON DELETE CASCADE,
  status     VARCHAR(10) NOT NULL CHECK (status IN ('delivered', 'read')),
  updated_at TIMESTAMPTZ DEFAULT now(),
  PRIMARY KEY (message_id, user_id)
);

-- ---------------------------------------------------------------------------
-- v2 additions (safe to run on an existing database)
-- ---------------------------------------------------------------------------

-- Uploaded files (profile photos, images, documents) live in the database, so they survive
-- when a free host restarts and wipes its disk. Served by the API at /uploads/<name>.
CREATE TABLE IF NOT EXISTS files (
  name        TEXT PRIMARY KEY,                 -- random file name, e.g. 3f9a...c1.png
  mime_type   TEXT NOT NULL,
  size_bytes  INT  NOT NULL,
  data        BYTEA NOT NULL,
  uploaded_by INT REFERENCES users(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ DEFAULT now()
);

-- Reply to a message (the quoted message). If the original is ever hard-deleted the link is cleared.
ALTER TABLE messages ADD COLUMN IF NOT EXISTS reply_to_id INT REFERENCES messages(id) ON DELETE SET NULL;

-- Emoji reactions: one reaction per person per message (like WhatsApp); tapping another emoji replaces it.
CREATE TABLE IF NOT EXISTS message_reactions (
  message_id INT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
  user_id    INT NOT NULL REFERENCES users(id)    ON DELETE CASCADE,
  emoji      VARCHAR(16) NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now(),
  PRIMARY KEY (message_id, user_id)
);

-- "About" line shown on a person's contact info (like WhatsApp's About).
ALTER TABLE users ADD COLUMN IF NOT EXISTS about VARCHAR(140) NOT NULL DEFAULT 'Hey there! I am using ConnectX';

-- Blocked contacts: blocker_id does not want to chat / be called by blocked_id.
CREATE TABLE IF NOT EXISTS blocks (
  blocker_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  blocked_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ DEFAULT now(),
  PRIMARY KEY (blocker_id, blocked_id),
  CHECK (blocker_id <> blocked_id)
);
