// Verified copies of the SQLite database, and restoring one at startup.
// Snapshots live beside the database, so they cover bad releases, mistakes and corruption.
// They do not cover losing the disk: src/business/copies.mjs makes one to keep elsewhere, and the host's own
// volume backups should be on as well.
import { DatabaseSync } from 'node:sqlite';
import { chmodSync, copyFileSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync, statfsSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';

const day = 86_400_000;
// How many of each kind to keep: a week of daily copies and the last three taken before an upgrade.
const kept = {daily:7, upgrade:3};
export const returnedKept = 2;
const snapshotName = /^(daily|upgrade|returned)-(\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z)(-v\d+)?\.sqlite$/;
const stamp = time => new Date(time).toISOString().replace(/[:.]/g, '-');

// A copy that the team kept elsewhere and put back.
export const returnedName = time => `returned-${stamp(time)}.sqlite`;

export const backupFolder = (databasePath, env = process.env) => env.BACKUP_DIR || join(dirname(databasePath), 'backups');

export function listSnapshots(folder) {
  if (!existsSync(folder)) return [];
  return readdirSync(folder).map(name => ({name, match:name.match(snapshotName)})).filter(item => item.match)
    .map(({name, match}) => ({name, kind:match[1], stamp:match[2], time:Date.parse(match[2].replace(/T(\d\d)-(\d\d)-(\d\d)-/, 'T$1:$2:$3.'))}))
    .sort((a, b) => b.time - a.time);
}

// Throws unless the file is a complete, readable GharSahyogi database.
export function verifySnapshot(file) {
  const copy = new DatabaseSync(file, {readOnly:true});
  try {
    const result = copy.prepare('PRAGMA integrity_check').get().integrity_check;
    if (result !== 'ok') throw new Error('The database copy is damaged: ' + result);
    return {version:copy.prepare('PRAGMA user_version').get().user_version, users:copy.prepare('SELECT count(*) AS n FROM users').get().n};
  } finally { copy.close(); }
}

export function takeSnapshot(db, databasePath, {kind = 'daily', folder = backupFolder(databasePath), now = Date.now} = {}) {
  mkdirSync(folder, {recursive:true, mode:0o700});
  for (const name of readdirSync(folder)) if (name.endsWith('.partial')) rmSync(join(folder, name));
  // A full disk would stop the live database too, so never use the last of it for a copy.
  const {bavail, bsize} = statfsSync(folder);
  if (bavail * bsize < statSync(databasePath).size * 2) throw new Error('Not enough free disk space for a database backup.');
  const version = db.prepare('PRAGMA user_version').get().user_version;
  const name = `${kind}-${stamp(now())}${kind === 'upgrade' ? '-v' + version : ''}.sqlite`;
  const partial = join(folder, name + '.partial');
  // VACUUM INTO writes a consistent copy that includes changes still in the write-ahead log.
  db.prepare('VACUUM INTO ?').run(partial);
  chmodSync(partial, 0o600);
  const checked = verifySnapshot(partial);
  if (checked.version !== version) throw new Error('The database copy has the wrong version.');
  renameSync(partial, join(folder, name));
  for (const old of listSnapshots(folder).filter(item => item.kind === kind).slice(kept[kind])) rmSync(join(folder, old.name));
  return {name, ...checked};
}

export function dailySnapshot(db, databasePath, {folder = backupFolder(databasePath), now = Date.now} = {}) {
  const latest = listSnapshots(folder).find(item => item.kind === 'daily');
  return latest && now() - latest.time < day ? null : takeSnapshot(db, databasePath, {folder, now});
}

function restoredFrom(databasePath) {
  if (!existsSync(databasePath)) return null;
  let current;
  try {
    current = new DatabaseSync(databasePath, {readOnly:true});
    return current.prepare('SELECT request FROM restored_from').get()?.request ?? null;
  } catch { return null; } // Never restored, or too damaged to read.
  finally { current?.close(); }
}

// request: a snapshot name, 'latest', or either followed by @label to repeat an earlier restore.
// The request is recorded inside the restored database, so a restart does not restore again.
export function restoreSnapshot(databasePath, request, {folder = backupFolder(databasePath), now = Date.now, supported = Infinity} = {}) {
  if (restoredFrom(databasePath) === request) return null;
  const wanted = request.split('@')[0];
  const snapshot = listSnapshots(folder).find(item => wanted === 'latest' ? item.kind !== 'returned' : item.name === wanted);
  if (!snapshot) throw new Error(`Backup "${wanted}" was not found in ${folder}.`);
  const source = join(folder, snapshot.name);
  const checked = verifySnapshot(source);
  if (checked.version > supported) throw new Error('That backup was made by a newer release.');

  const prepared = databasePath + '.restoring';
  rmSync(prepared, {force:true});
  copyFileSync(source, prepared);
  const db = new DatabaseSync(prepared);
  try {
    // Old sign-ins and codes may have been revoked since, and queued emails may already have been sent.
    // Copies from earlier releases may not have every table yet.
    const has = name => db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name);
    db.exec(`BEGIN;
      ${['push_devices','sessions','verification_codes','sign_in_challenges','sign_in_flows','sign_in_pending','phone_codes'].filter(has).map(name => `DELETE FROM ${name};`).join(' ')}
      ${has('email_outbox') ? `UPDATE email_outbox SET failed_at=${Number(now())}, last_error='Not sent after a database restore.' WHERE sent_at IS NULL AND failed_at IS NULL;` : ''}
      ${has('team_invitations') ? `UPDATE team_invitations SET revoked_at=${Number(now())} WHERE used_by IS NULL AND revoked_at IS NULL;` : ''}
      ${has('people_links') ? `UPDATE people_links SET revoked_at=${Number(now())} WHERE used_at IS NULL AND revoked_at IS NULL;` : ''}
      CREATE TABLE IF NOT EXISTS restored_from(request TEXT NOT NULL, restored_at INTEGER NOT NULL);
      DELETE FROM restored_from;
      COMMIT;`);
    db.prepare('INSERT INTO restored_from VALUES (?,?)').run(request, now());
  } finally { db.close(); }

  // Keep the replaced database, with its write-ahead log, in case the restore was a mistake.
  const aside = join(folder, `replaced-${stamp(now())}.sqlite`);
  for (const suffix of ['-wal', '-shm', '']) {
    if (existsSync(databasePath + suffix)) renameSync(databasePath + suffix, aside + suffix);
  }
  renameSync(prepared, databasePath);
  return {...checked, name:snapshot.name, replaced:basename(aside)};
}
