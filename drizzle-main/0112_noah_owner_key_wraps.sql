-- 本人の鍵: 包んだデータの鍵（DEK）の置き場（2026-12-25。作業票 104）。
-- Wrapped owner data keys. Additive only. The unwrapped key, passkey PRF output and recovery code are never stored.
-- 足すだけの migration。今ある表・列・行は変えない。置くのは包んだ DEK だけ。DEK・PRF の値・復旧コードの列は無い。
-- 同じ本人の同じ包み方（パスキーは credential ごと）は 1 行。置き換える時は revision を上げる。version は、包んだ物の形の版。
CREATE TABLE IF NOT EXISTS noah_owner_key_wraps (
  owner_id TEXT NOT NULL CHECK (length(owner_id) BETWEEN 1 AND 256),
  method TEXT NOT NULL CHECK (method IN ('passkey_prf', 'recovery_code')),
  credential_id TEXT NOT NULL CHECK (length(credential_id) <= 1366),
  key_id TEXT NOT NULL CHECK (length(key_id) = 36),
  version INTEGER NOT NULL CHECK (version >= 1),
  salt TEXT NOT NULL CHECK (length(salt) = 44),
  nonce TEXT NOT NULL CHECK (length(nonce) = 16),
  wrapped_key TEXT NOT NULL CHECK (length(wrapped_key) = 64),
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (owner_id, method, credential_id),
  CHECK ((method = 'recovery_code') = (credential_id = ''))
);
