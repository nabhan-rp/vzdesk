-- VZ Desk (desk.vz.gay + 17 App Subdomains + view.vz.gay/pub.vz.gay UGC)
-- Cloudflare D1 SQLite Production Schema
-- Deploy: npx wrangler d1 execute vz_desk_db --remote --file=cloudflare/schema.sql

CREATE TABLE IF NOT EXISTS documents (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL CHECK (
    type IN (
      'docs', 'sheets', 'presentations', 'forms', 'diary', 'press',
      'flowcharts', 'draw', 'craft', 'design', 'motion',
      'math', 'ekonometrics', 'metrics',
      'chat', 'groups', 'contacts'
    )
  ),
  title TEXT NOT NULL,
  folder TEXT NOT NULL DEFAULT 'Workspace',
  starred INTEGER NOT NULL DEFAULT 0,
  version INTEGER NOT NULL DEFAULT 1,
  owner_sub TEXT NOT NULL,
  owner_name TEXT NOT NULL,
  owner_email TEXT NOT NULL,
  visibility TEXT NOT NULL DEFAULT 'private' CHECK (
    visibility IN ('private', 'restricted', 'unlisted', 'published')
  ),
  unlisted_token TEXT UNIQUE,
  unlisted_can_edit INTEGER NOT NULL DEFAULT 0,
  payload_json TEXT NOT NULL,
  r2_object_key TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_documents_owner_updated
  ON documents (owner_sub, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_documents_type_updated
  ON documents (type, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_documents_unlisted_token
  ON documents (unlisted_token);

-- Restricted access by Auth0 SSO login email (NOT @imy.li alias)
CREATE TABLE IF NOT EXISTS document_acl_emails (
  id TEXT PRIMARY KEY,
  document_id TEXT NOT NULL,
  sso_email TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('viewer', 'commenter', 'editor')),
  added_at TEXT NOT NULL,
  UNIQUE (document_id, sso_email),
  FOREIGN KEY (document_id) REFERENCES documents (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_acl_email_lookup
  ON document_acl_emails (sso_email, document_id);

-- Restricted access by VZ Groups IDs
CREATE TABLE IF NOT EXISTS document_acl_groups (
  document_id TEXT NOT NULL,
  group_id TEXT NOT NULL,
  added_at TEXT NOT NULL,
  PRIMARY KEY (document_id, group_id),
  FOREIGN KEY (document_id) REFERENCES documents (id) ON DELETE CASCADE
);

-- Search-Engine-Indexed UGC Publications across all 17 file types (view.vz.gay + pub.vz.gay alias)
CREATE TABLE IF NOT EXISTS document_publications (
  document_id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  seo_title TEXT NOT NULL,
  seo_description TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'General',
  canonical_host TEXT NOT NULL DEFAULT 'view.vz.gay',
  alias_host TEXT NOT NULL DEFAULT 'pub.vz.gay',
  shortlink_url TEXT,
  view_count INTEGER NOT NULL DEFAULT 0,
  published_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (document_id) REFERENCES documents (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_publications_slug
  ON document_publications (slug);

CREATE TABLE IF NOT EXISTS document_revisions (
  id TEXT PRIMARY KEY,
  document_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  author_sub TEXT NOT NULL,
  author_name TEXT NOT NULL,
  snapshot_json TEXT NOT NULL,
  r2_object_key TEXT,
  encoding TEXT NOT NULL DEFAULT 'json',
  created_at TEXT NOT NULL,
  FOREIGN KEY (document_id) REFERENCES documents (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_revisions_doc_version
  ON document_revisions (document_id, version DESC);

-- Tier 2 hot active-edit compressed chunks for documents >180 KB (keeps rows well below D1 1 MB limit & 0 R2 Class A ops during autosave)
CREATE TABLE IF NOT EXISTS document_payload_chunks (
  document_id TEXT NOT NULL,
  chunk_index INTEGER NOT NULL,
  total_chunks INTEGER NOT NULL,
  encoding TEXT NOT NULL DEFAULT 'gzip+base64',
  sha256 TEXT NOT NULL,
  chunk_data TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (document_id, chunk_index),
  FOREIGN KEY (document_id) REFERENCES documents (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_payload_chunks_doc
  ON document_payload_chunks (document_id, chunk_index ASC);

CREATE TABLE IF NOT EXISTS form_responses (
  id TEXT PRIMARY KEY,
  document_id TEXT NOT NULL,
  respondent TEXT NOT NULL DEFAULT 'Anonymous',
  values_json TEXT NOT NULL,
  submitted_at TEXT NOT NULL,
  FOREIGN KEY (document_id) REFERENCES documents (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_form_responses_doc
  ON form_responses (document_id, submitted_at DESC);

-- Dedicated Cloudflare R2 metadata index for workspace image assets (/assets) & custom fonts (/fonts)
-- Kept separate from `documents` so the 17-app `documents.type` CHECK constraint is never violated.
CREATE TABLE IF NOT EXISTS workspace_r2_objects (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('asset', 'font')),
  owner_sub TEXT NOT NULL,
  r2_key TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_r2_objects_owner_kind
  ON workspace_r2_objects (owner_sub, kind, updated_at DESC);

-- Personal per-account SSO user block list (full enforcement: hide shared docs, filter chat, reject new shares)
CREATE TABLE IF NOT EXISTS user_blocks (
  id TEXT PRIMARY KEY,
  blocker_sub TEXT NOT NULL,
  blocker_email TEXT NOT NULL,
  blocked_email TEXT NOT NULL,
  blocked_name TEXT,
  reason TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (blocker_sub, blocked_email)
);

CREATE INDEX IF NOT EXISTS idx_user_blocks_blocker
  ON user_blocks (blocker_sub, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_user_blocks_target_email
  ON user_blocks (blocked_email, blocker_email);

-- Owner-managed global platform bans (enforced across all write/share/publish/chat routes)
CREATE TABLE IF NOT EXISTS platform_bans (
  id TEXT PRIMARY KEY,
  banned_email TEXT NOT NULL UNIQUE,
  banned_sub TEXT,
  reason TEXT NOT NULL,
  related_ticket_id TEXT,
  banned_by_email TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_platform_bans_email
  ON platform_bans (banned_email);


