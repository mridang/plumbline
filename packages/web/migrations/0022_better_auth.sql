-- Better Auth owns sign-in, sessions and the OAuth server for the MCP endpoint.
-- The old hand-written OAuth tables go; assistants reconnect once.
-- `users` stays the app's own record; a sign-in user points at it by `app_user_id`.
--
-- Order matters: the Better Auth `user` and `account` rows are copied out of
-- `users` (and `github_links`) before `google_sub` is dropped by the rebuild.
--
-- Every person keeps their `users.id`. Each one gets a `user` row whose
-- `app_user_id` is that id, and an `account` row per provider they signed in
-- with, so the next sign-in finds them by account, not by email:
--   Google users:    provider 'google', account_id = google_sub
--   GitHub-only:     provider 'github', account_id = the GitHub id ('github:<id>' sub)
--   linked GitHub:   provider 'github', account_id = github_links.github_id
-- Two old people can share an email (master keyed Google and GitHub people
-- apart). `user.email` is unique, so the lowest `users.id` of each email keeps
-- it and the others get a placeholder address that is never a real one. Their
-- own account row still resolves them to their own `users.id`.

DROP TABLE IF EXISTS oauth_tokens;
DROP TABLE IF EXISTS oauth_codes;
DROP TABLE IF EXISTS oauth_grants;
DROP TABLE IF EXISTS oauth_assertions;
DROP TABLE IF EXISTS oauth_clients;

CREATE TABLE user (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  email_verified INTEGER NOT NULL,
  image TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  app_user_id INTEGER
);

CREATE TABLE session (
  id TEXT PRIMARY KEY,
  expires_at INTEGER NOT NULL,
  token TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  ip_address TEXT,
  user_agent TEXT,
  user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE
);
CREATE INDEX idx_session_user_id ON session (user_id);

CREATE TABLE account (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  provider_id TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  access_token TEXT,
  refresh_token TEXT,
  id_token TEXT,
  access_token_expires_at INTEGER,
  refresh_token_expires_at INTEGER,
  scope TEXT,
  password TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_account_user_id ON account (user_id);
CREATE INDEX idx_account_provider ON account (provider_id, account_id);

-- One `user` row per old `users` row. Times are the old ISO text in epoch
-- milliseconds (Better Auth's timestamp_ms); an unreadable time becomes now.
INSERT INTO user (id, name, email, email_verified, image, created_at, updated_at, app_user_id)
  SELECT
    'legacy-' || u.id,
    coalesce(u.name, lower(u.email)),
    CASE
      WHEN u.id = (SELECT min(d.id) FROM users d WHERE lower(d.email) = lower(u.email))
        THEN lower(u.email)
      ELSE 'legacy-' || u.id || '@duplicate.invalid'
    END,
    CASE WHEN substr(u.google_sub, 1, 7) = 'github:' THEN 0 ELSE 1 END,
    u.picture,
    coalesce(CAST(round((julianday(u.created_at) - 2440587.5) * 86400000) AS INTEGER), CAST(round((julianday('now') - 2440587.5) * 86400000) AS INTEGER)),
    coalesce(CAST(round((julianday(u.updated_at) - 2440587.5) * 86400000) AS INTEGER), CAST(round((julianday('now') - 2440587.5) * 86400000) AS INTEGER)),
    u.id
  FROM users u;

-- Google people: the Google account id they signed in with.
INSERT INTO account (id, account_id, provider_id, user_id, created_at, updated_at)
  SELECT
    'legacy-google-' || u.id,
    u.google_sub,
    'google',
    'legacy-' || u.id,
    coalesce(CAST(round((julianday(u.created_at) - 2440587.5) * 86400000) AS INTEGER), CAST(round((julianday('now') - 2440587.5) * 86400000) AS INTEGER)),
    coalesce(CAST(round((julianday(u.updated_at) - 2440587.5) * 86400000) AS INTEGER), CAST(round((julianday('now') - 2440587.5) * 86400000) AS INTEGER))
  FROM users u
  WHERE substr(u.google_sub, 1, 7) <> 'github:';

-- GitHub-only people: their stable key is 'github:<id>', so the id is what follows.
INSERT INTO account (id, account_id, provider_id, user_id, created_at, updated_at)
  SELECT
    'legacy-github-' || u.id,
    substr(u.google_sub, 8),
    'github',
    'legacy-' || u.id,
    coalesce(CAST(round((julianday(u.created_at) - 2440587.5) * 86400000) AS INTEGER), CAST(round((julianday('now') - 2440587.5) * 86400000) AS INTEGER)),
    coalesce(CAST(round((julianday(u.updated_at) - 2440587.5) * 86400000) AS INTEGER), CAST(round((julianday('now') - 2440587.5) * 86400000) AS INTEGER))
  FROM users u
  WHERE substr(u.google_sub, 1, 7) = 'github:';

-- Connected GitHub accounts. Skipped when a row above already holds the same
-- GitHub id (a GitHub-only person is always linked to their own id).
INSERT INTO account (id, account_id, provider_id, user_id, created_at, updated_at)
  SELECT
    'legacy-link-' || g.user_id,
    CAST(g.github_id AS TEXT),
    'github',
    'legacy-' || g.user_id,
    coalesce(CAST(round((julianday(g.created_at) - 2440587.5) * 86400000) AS INTEGER), CAST(round((julianday('now') - 2440587.5) * 86400000) AS INTEGER)),
    coalesce(CAST(round((julianday(g.updated_at) - 2440587.5) * 86400000) AS INTEGER), CAST(round((julianday('now') - 2440587.5) * 86400000) AS INTEGER))
  FROM github_links g
  JOIN users u ON u.id = g.user_id
  WHERE NOT EXISTS (
    SELECT 1 FROM account a
    WHERE a.provider_id = 'github' AND a.account_id = CAST(g.github_id AS TEXT)
  );

CREATE TABLE users_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL,
  name TEXT,
  picture TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
INSERT INTO users_new (id, email, name, picture, created_at, updated_at)
  SELECT id, email, name, picture, created_at, updated_at FROM users;
DROP TABLE users;
ALTER TABLE users_new RENAME TO users;
CREATE INDEX idx_users_email ON users (lower(email));

CREATE TABLE verification (
  id TEXT PRIMARY KEY,
  identifier TEXT NOT NULL,
  value TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_verification_identifier ON verification (identifier);

CREATE TABLE jwks (
  id TEXT PRIMARY KEY,
  public_key TEXT NOT NULL,
  private_key TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER,
  alg TEXT,
  crv TEXT
);

CREATE TABLE oauth_client (
  id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL UNIQUE,
  client_secret TEXT,
  client_discovery_id TEXT,
  disabled INTEGER,
  skip_consent INTEGER,
  enable_end_session INTEGER,
  subject_type TEXT,
  scopes TEXT,
  client_credentials_scopes TEXT,
  user_id TEXT REFERENCES user(id) ON DELETE CASCADE,
  created_at INTEGER,
  updated_at INTEGER,
  name TEXT,
  uri TEXT,
  icon TEXT,
  contacts TEXT,
  tos TEXT,
  policy TEXT,
  software_id TEXT,
  software_version TEXT,
  software_statement TEXT,
  redirect_uris TEXT NOT NULL,
  post_logout_redirect_uris TEXT,
  backchannel_logout_uri TEXT,
  backchannel_logout_session_required INTEGER,
  token_endpoint_auth_method TEXT,
  application_type TEXT,
  jwks TEXT,
  jwks_uri TEXT,
  grant_types TEXT,
  response_types TEXT,
  require_p_k_c_e INTEGER,
  dpop_bound_access_tokens INTEGER,
  reference_id TEXT,
  metadata TEXT
);
CREATE INDEX idx_oauth_client_user_id ON oauth_client (user_id);

CREATE TABLE oauth_resource (
  id TEXT PRIMARY KEY,
  identifier TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  access_token_ttl INTEGER,
  refresh_token_ttl INTEGER,
  signing_algorithm TEXT,
  signing_key_id TEXT,
  allowed_scopes TEXT,
  custom_claims TEXT,
  dpop_bound_access_tokens_required INTEGER,
  disabled INTEGER,
  created_at INTEGER,
  updated_at INTEGER,
  policy_version INTEGER,
  metadata TEXT
);

CREATE TABLE oauth_client_resource (
  id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL REFERENCES oauth_client(client_id) ON DELETE CASCADE,
  resource_id TEXT NOT NULL REFERENCES oauth_resource(identifier) ON DELETE CASCADE,
  metadata TEXT,
  created_at INTEGER
);
CREATE INDEX idx_oauth_client_resource_client_id ON oauth_client_resource (client_id);
CREATE INDEX idx_oauth_client_resource_resource_id ON oauth_client_resource (resource_id);

CREATE TABLE oauth_refresh_token (
  id TEXT PRIMARY KEY,
  token TEXT NOT NULL UNIQUE,
  client_id TEXT NOT NULL REFERENCES oauth_client(client_id) ON DELETE CASCADE,
  session_id TEXT REFERENCES session(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  reference_id TEXT,
  authorization_code_id TEXT,
  resources TEXT,
  requested_user_info_claims TEXT,
  expires_at INTEGER,
  created_at INTEGER,
  revoked INTEGER,
  rotated_at INTEGER,
  rotation_replay_response TEXT,
  rotation_replay_expires_at INTEGER,
  auth_time INTEGER,
  confirmation TEXT,
  scopes TEXT NOT NULL
);
CREATE INDEX idx_oauth_refresh_token_client_id ON oauth_refresh_token (client_id);
CREATE INDEX idx_oauth_refresh_token_session_id ON oauth_refresh_token (session_id);
CREATE INDEX idx_oauth_refresh_token_user_id ON oauth_refresh_token (user_id);
CREATE INDEX idx_oauth_refresh_token_authorization_code_id ON oauth_refresh_token (authorization_code_id);

CREATE TABLE oauth_access_token (
  id TEXT PRIMARY KEY,
  token TEXT UNIQUE,
  client_id TEXT NOT NULL REFERENCES oauth_client(client_id) ON DELETE CASCADE,
  session_id TEXT REFERENCES session(id) ON DELETE CASCADE,
  user_id TEXT REFERENCES user(id) ON DELETE CASCADE,
  reference_id TEXT,
  authorization_code_id TEXT,
  resources TEXT,
  requested_user_info_claims TEXT,
  refresh_id TEXT REFERENCES oauth_refresh_token(id) ON DELETE CASCADE,
  expires_at INTEGER,
  created_at INTEGER,
  revoked INTEGER,
  confirmation TEXT,
  scopes TEXT NOT NULL
);
CREATE INDEX idx_oauth_access_token_client_id ON oauth_access_token (client_id);
CREATE INDEX idx_oauth_access_token_session_id ON oauth_access_token (session_id);
CREATE INDEX idx_oauth_access_token_user_id ON oauth_access_token (user_id);
CREATE INDEX idx_oauth_access_token_authorization_code_id ON oauth_access_token (authorization_code_id);
CREATE INDEX idx_oauth_access_token_refresh_id ON oauth_access_token (refresh_id);

CREATE TABLE oauth_consent (
  id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL REFERENCES oauth_client(client_id) ON DELETE CASCADE,
  user_id TEXT REFERENCES user(id) ON DELETE CASCADE,
  reference_id TEXT,
  resources TEXT,
  requested_user_info_claims TEXT,
  scopes TEXT NOT NULL,
  created_at INTEGER,
  updated_at INTEGER
);
CREATE INDEX idx_oauth_consent_client_id ON oauth_consent (client_id);
CREATE INDEX idx_oauth_consent_user_id ON oauth_consent (user_id);

CREATE TABLE oauth_client_assertion (
  id TEXT PRIMARY KEY,
  expires_at INTEGER NOT NULL
);
