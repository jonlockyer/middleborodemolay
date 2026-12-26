import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

export const databasePath = resolve(process.env.CHAPTER_DB ?? '.data/chapter.sqlite');

export function openDatabase() {
  process.umask(0o077);
  mkdirSync(dirname(databasePath), { recursive: true, mode: 0o700 });

  const db = new DatabaseSync(databasePath);
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS accounts (
      id TEXT PRIMARY KEY NOT NULL,
      email TEXT UNIQUE NOT NULL,
      name TEXT,
      member_group TEXT NOT NULL,
      office TEXT NOT NULL DEFAULT '',
      password TEXT,
      invite_hash TEXT UNIQUE,
      invite_expires INTEGER
    ) STRICT;
    CREATE TABLE IF NOT EXISTS permissions (
      account_id TEXT PRIMARY KEY NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      access TEXT NOT NULL CHECK (access IN ('owner', 'moderator'))
    ) STRICT;
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY NOT NULL,
      account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      expires INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS post_photos(id TEXT PRIMARY KEY,jpeg BLOB NOT NULL) STRICT;
    CREATE TABLE IF NOT EXISTS calendar_feeds(account_id TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE, token TEXT UNIQUE NOT NULL) STRICT;
    CREATE TABLE IF NOT EXISTS profile_photos (
      account_id TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
      version TEXT NOT NULL UNIQUE,
      png BLOB NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS calendar_exports (
      account_id TEXT REFERENCES accounts(id) ON DELETE CASCADE,
      event_id TEXT NOT NULL,
      PRIMARY KEY (account_id, event_id)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS unread_activity (
      recipient TEXT REFERENCES accounts(id) ON DELETE CASCADE,
      item TEXT NOT NULL, section TEXT NOT NULL, sender TEXT NOT NULL,
      PRIMARY KEY(recipient,item)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS room_icons (
      room TEXT PRIMARY KEY, version TEXT UNIQUE NOT NULL, png BLOB NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS group_invites(
      id TEXT PRIMARY KEY, invite_hash TEXT UNIQUE NOT NULL, member_group TEXT NOT NULL CHECK(member_group IN ('DeMolays','Parents')),
      max_uses INTEGER NOT NULL CHECK(max_uses BETWEEN 2 AND 50), used INTEGER NOT NULL DEFAULT 0,
      expires INTEGER NOT NULL, CHECK(used BETWEEN 0 AND max_uses)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS chapter_notebook(
      meeting TEXT PRIMARY KEY, revision INTEGER NOT NULL, agenda TEXT NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS chapter_state (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      state TEXT NOT NULL
    ) STRICT;
    INSERT OR IGNORE INTO chapter_state VALUES (1, '{"posts":[],"events":[],"conversations":{},"notifications":[]}');
  `);
  return db;
}

export function transaction(db, work) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = work();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
