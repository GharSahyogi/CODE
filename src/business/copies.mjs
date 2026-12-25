// A locked copy of the whole database that the team keeps somewhere else, and putting one back on the server.
// Copies beside the database (src/backups.mjs) are lost with the disk. This one is not.
//
// File: "GSCOPY01", time (8 bytes), salt (16), nonce (12), then the gzipped database under AES-256-GCM, then the tag (16).
// The key comes from a passphrase that is never stored, so nobody can open the file without it.
import { createCipheriv, createDecipheriv, randomBytes, scrypt } from 'node:crypto';
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync, statfsSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { promisify } from 'node:util';
import { gunzip, gzip } from 'node:zlib';
import { requireRole, verifyPassword } from '../auth.mjs';
import { backupFolder, listSnapshots, returnedName, returnedKept, verifySnapshot } from '../backups.mjs';
import { fail, limitAuth } from '../http.mjs';
import { migrations } from '../migrations.mjs';
import { notifier } from '../notifications.mjs';

const magic = Buffer.from('GSCOPY01');
const headLength = magic.length + 8 + 16 + 12;
export const largestUpload = 200 * 1024 * 1024;
const largestDatabase = 1024 * 1024 * 1024;
const derive = promisify(scrypt);
const keyFrom = (passphrase, salt) => derive(passphrase.normalize('NFKC'), salt, 32, { N:2 ** 15, r:8, p:1, maxmem:64 * 1024 * 1024 });

export async function lock(bytes, passphrase, time) {
  const stamp = Buffer.alloc(8);
  stamp.writeBigUInt64BE(BigInt(time));
  const head = Buffer.concat([magic, stamp, randomBytes(28)]);
  const cipher = createCipheriv('aes-256-gcm', await keyFrom(passphrase, head.subarray(16, 32)), head.subarray(32));
  cipher.setAAD(head);
  const body = cipher.update(await promisify(gzip)(bytes));
  return Buffer.concat([head, body, cipher.final(), cipher.getAuthTag()]);
}

export async function unlock(file, passphrase) {
  if (file.length <= headLength + 16 || !file.subarray(0, magic.length).equals(magic)) fail(400, 'This is not a GharSahyogi backup file.');
  const head = file.subarray(0, headLength);
  const decipher = createDecipheriv('aes-256-gcm', await keyFrom(passphrase, head.subarray(16, 32)), head.subarray(32));
  decipher.setAAD(head);
  decipher.setAuthTag(file.subarray(-16));
  let zipped;
  try { zipped = Buffer.concat([decipher.update(file.subarray(headLength, -16)), decipher.final()]); }
  catch { fail(400, 'The passphrase is wrong, or the file is damaged.'); }
  return { time:Number(head.readBigUInt64BE(magic.length)), bytes:await promisify(gunzip)(zipped, { maxOutputLength:largestDatabase }) };
}

// Work on whole databases happens in a private folder off the main disk, and never outlives the request.
async function privately(work) {
  const folder = mkdtempSync(join(tmpdir(), 'gs-copy-'));
  try { return await work(join(folder, 'copy.sqlite')); }
  finally { rmSync(folder, { recursive:true, force:true }); }
}

export const makeCopy = (db, passphrase, now = Date.now()) => privately(async file => {
  db.prepare('VACUUM INTO ?').run(file);
  chmodSync(file, 0o600);
  const copy = new DatabaseSync(file);
  // Nothing in the file should let anyone sign in as somebody. VACUUM removes what was deleted from the file itself.
  try { copy.exec('DELETE FROM sessions; DELETE FROM verification_codes; DELETE FROM sign_in_challenges; DELETE FROM sign_in_flows; DELETE FROM sign_in_pending; DELETE FROM phone_codes; DELETE FROM push_outbox; DELETE FROM push_devices; VACUUM'); }
  finally { copy.close(); }
  verifySnapshot(file);
  return lock(readFileSync(file), passphrase, now);
});

const passphraseOf = value => {
  if (typeof value !== 'string' || value.length < 14 || value.length > 200) fail(400, 'Use a passphrase of 14 to 200 characters.');
  return value;
};

// The passphrase and password travel in the body with the file, never in an address or header:
// four bytes for the length of the JSON, the JSON, then the file.
async function readUpload(req) {
  if (!/^application\/octet-stream(?:;|$)/i.test(req.headers['content-type'] || '')) fail(415, 'Send a backup file.');
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > largestUpload) fail(413, 'This file is too large to bring back here.');
    chunks.push(chunk);
  }
  const all = Buffer.concat(chunks);
  const length = all.length > 4 ? all.readUInt32BE(0) : 0;
  if (!length || length > 4096 || all.length < 4 + length) fail(400, 'Send a backup file.');
  let details;
  try { details = JSON.parse(all.subarray(4, 4 + length)); } catch { fail(400, 'Send a backup file.'); }
  if (!details || typeof details !== 'object') fail(400, 'Send a backup file.');
  return { ...details, file:all.subarray(4 + length) };
}

export function copyRoutes(deps) {
  const { db, get, audit, transaction, databasePath = process.env.DB_PATH || 'data/pilot.sqlite', now = Date.now } = deps;
  const notices = notifier(deps);
  let busy = false;
  // One at a time: each holds the whole database in memory.
  async function alone(work) {
    if (busy) fail(409, 'Another backup is being made or checked. Try again in a minute.');
    busy = true;
    try { return await work(); } finally { busy = false; }
  }
  return {
    'POST /api/admin/copies': ({ user }) => {
      requireRole(user, 'admin');
      const last = get("SELECT max(created_at) AS at FROM audit WHERE action='copy_downloaded'").at;
      const here = databasePath === ':memory:' ? [] : listSnapshots(backupFolder(databasePath));
      return { last:last ? Date.parse(last.replace(' ', 'T') + 'Z') : null, here:here.map(({ name, kind, time }) => ({ name, kind, time })) };
    },
    'POST /api/admin/copies/make': async ({ req, body, user }) => {
      requireRole(user, 'admin');
      limitAuth(req, user.id);
      const passphrase = passphraseOf(body.passphrase);
      if (body.again !== passphrase) fail(400, 'The two passphrases are different.');
      await verifyPassword(get, user.id, body.password);
      const copy = await alone(() => makeCopy(db, passphrase, now()));
      // Everyone who runs the site hears about it, because this file holds everything.
      transaction(() => { audit(user.id, 'copy_downloaded', user.id); notices.admins('copy_downloaded', user.id); });
      return copy;
    },
    // Opens a file to show that it works. With keep, it also puts it on the server. Restoring it still needs the host.
    'POST /api/admin/copies/return': async ({ req, user }) => {
      requireRole(user, 'admin');
      limitAuth(req, user.id);
      const details = await alone(() => readUpload(req));
      await verifyPassword(get, user.id, details.password);
      const passphrase = passphraseOf(details.passphrase);
      return alone(() => privately(async path => {
        const { time, bytes } = await unlock(details.file, passphrase);
        writeFileSync(path, bytes, { mode:0o600 });
        let found;
        try { found = verifySnapshot(path); } catch { fail(400, 'The file opened, but the database inside is damaged.'); }
        if (found.version > migrations.length) fail(409, 'This backup was made by a newer version of the site. Update the site first.');
        const result = { made:time, users:found.users };
        if (details.keep !== true) { audit(user.id, 'copy_checked', user.id); return result; }
        if (databasePath === ':memory:') fail(409, 'This server has no disk to keep the backup on.');
        const folder = backupFolder(databasePath);
        mkdirSync(folder, { recursive:true, mode:0o700 });
        const { bavail, bsize } = statfsSync(folder);
        if (bavail * bsize < statSync(path).size * 3) fail(409, 'There is not enough free space on the server for this backup.');
        const name = returnedName(now());
        copyFileSync(path, join(folder, name + '.partial'));
        chmodSync(join(folder, name + '.partial'), 0o600);
        renameSync(join(folder, name + '.partial'), join(folder, name));
        for (const old of listSnapshots(folder).filter(item => item.kind === 'returned').slice(returnedKept)) rmSync(join(folder, old.name));
        audit(user.id, 'copy_returned', user.id);
        return { ...result, name };
      }));
    }
  };
}
