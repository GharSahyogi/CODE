import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { normalizeLocality } from '../public/services.js';
import { migrate, migrations } from './migrations.mjs';
import { takeSnapshot } from './backups.mjs';

export function openDatabase(databasePath) {
  if (databasePath !== ':memory:') mkdirSync(dirname(databasePath), { recursive: true });
  const db = new DatabaseSync(databasePath);
  db.function('normalize_locality', { deterministic: true }, normalizeLocality);
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA journal_mode = WAL;
  `);
  // An upgrade cannot be undone and older releases refuse the result, so copy existing data first.
  // If the copy fails, startup stops with the data untouched.
  const { user_version: version } = db.prepare('PRAGMA user_version').get();
  const existing = db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='users'").get();
  if (databasePath !== ':memory:' && existing && version < migrations.length) {
    const { name } = takeSnapshot(db, databasePath, { kind: 'upgrade' });
    console.log(`Database backed up as ${name} before upgrading.`);
  }
  migrate(db);
  const get = (sql, ...args) => db.prepare(sql).get(...args);
  const all = (sql, ...args) => db.prepare(sql).all(...args);
  const run = (sql, ...args) => db.prepare(sql).run(...args);
  const audit = (actor, action, subject) => run('INSERT INTO audit(actor,action,subject) VALUES (?,?,?)', actor, action, subject);
  function transaction(fn) {
    db.exec('BEGIN IMMEDIATE');
    try { const result = fn(); db.exec('COMMIT'); return result; }
    catch (error) { db.exec('ROLLBACK'); throw error; }
  }
  return { db, get, all, run, audit, transaction };
}
