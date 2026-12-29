CREATE TABLE chibi_pocket_link (
  singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
  identity_hash TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  account_id TEXT NOT NULL REFERENCES account(id) ON DELETE CASCADE
);
