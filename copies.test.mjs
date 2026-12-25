import assert from 'node:assert/strict';
import { test } from 'node:test';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join as path } from 'node:path';
import { Readable } from 'node:stream';
import { copyRoutes, lock, makeCopy, unlock } from './src/business/copies.mjs';
import { listSnapshots, restoreSnapshot } from './src/backups.mjs';
import { openDatabase } from './src/db.mjs';
import { passwordHash } from './src/auth.mjs';
import { queueNudges } from './src/nudges.mjs';

const phrase = 'four random words here';
async function site(t) {
  const folder = mkdtempSync(path(tmpdir(), 'gs-copies-'));
  const file = path(folder, 'site.sqlite');
  const database = openDatabase(file);
  t.after(() => { database.db.close(); rmSync(folder, {recursive:true, force:true}); });
  database.run("INSERT INTO users(id,email,name,password,role) VALUES (1,'a@example.test','Admin',?,'admin'),(2,'b@example.test','Other admin','x','admin'),(3,'c@example.test','Family','x','family')", await passwordHash('admin password'));
  const routes = copyRoutes({...database, databasePath:file});
  let address = 0;
  const from = () => ({headers:{}, socket:{remoteAddress:'copies-' + address++}});
  const admin = {id:1, role:'admin'};
  return {...database, file, folder, admin, routes,
    make:(body = {}, user = admin) => routes['POST /api/admin/copies/make']({user, req:from(), body:{passphrase:phrase, again:phrase, password:'admin password', ...body}}),
    bring(bytes, details = {}, user = admin, type = 'application/octet-stream') {
      const text = Buffer.from(JSON.stringify({password:'admin password', passphrase:phrase, ...details}));
      const length = Buffer.alloc(4); length.writeUInt32BE(text.length);
      return routes['POST /api/admin/copies/return']({user, req:Object.assign(Readable.from([length, text, bytes]), from(), {headers:{'content-type':type}})});
    }};
}
const status = code => error => error.status === code;

test('a downloaded backup is unreadable without its passphrase and lets nobody sign in', async t => {
  const s = await site(t);
  s.run("INSERT INTO sessions(token,user_id,expires) VALUES ('findable-session',1,9999999999999)");
  const copy = await s.make();
  assert.ok(!copy.includes('SQLite format') && !copy.includes('example.test'));
  const {bytes, time} = await unlock(copy, phrase);
  assert.ok(Math.abs(Date.now() - time) < 60_000);
  assert.ok(bytes.includes('c@example.test') && !bytes.includes('findable-session'), 'the session is gone from the file itself');
  assert.equal(s.get('SELECT count(*) AS n FROM sessions').n, 1, 'the live site is untouched');
  assert.deepEqual(s.all("SELECT user_id FROM notifications WHERE kind='copy_downloaded'").map(row => row.user_id), [1, 2]);
  assert.notDeepEqual(await makeCopy(s.db, phrase), await makeCopy(s.db, phrase));
});

test('making and bringing back need an administrator, their password and a good passphrase', async t => {
  const s = await site(t);
  for (const user of [null, {id:3, role:'family'}]) {
    await assert.rejects(s.make({}, user), error => [401, 403].includes(error.status));
    await assert.rejects(s.bring(Buffer.alloc(0), {}, user), error => [401, 403].includes(error.status));
  }
  await assert.rejects(s.make({password:'wrong password'}), status(403));
  await assert.rejects(s.make({passphrase:'short', again:'short'}), status(400));
  await assert.rejects(s.make({again:phrase + '!'}), status(400));
  const copy = await s.make();
  await assert.rejects(s.bring(copy, {password:'wrong password'}), status(403));
  await assert.rejects(s.bring(copy, {passphrase:phrase + '!'}), /passphrase is wrong/);
  await assert.rejects(s.bring(copy, {}, s.admin, 'application/json'), status(415));
});

test('damaged and foreign files are refused and leave nothing behind', async t => {
  const s = await site(t);
  const copy = await s.make();
  for (const at of [9, 20, 40, 60, copy.length - 1]) {
    const broken = Buffer.from(copy); broken[at] ^= 1;
    await assert.rejects(s.bring(broken, {keep:true}), status(400), 'byte ' + at);
  }
  await assert.rejects(s.bring(copy.subarray(0, -40), {keep:true}), status(400));
  await assert.rejects(s.bring(Buffer.from('not a backup'), {keep:true}), status(400));
  await assert.rejects(s.bring(await lock(Buffer.from('not a database, but locked properly'), phrase, 1), {keep:true}), /damaged/);
  assert.deepEqual(listSnapshots(path(s.folder, 'backups')), []);
  assert.deepEqual(readdirSync(tmpdir()).filter(name => name.startsWith('gs-copy-')), []);
});

test('a backup put back can be restored by name, and never by accident', async t => {
  const s = await site(t);
  const copy = await s.make();
  assert.deepEqual(Object.keys(await s.bring(copy)), ['made', 'users'], 'checking keeps nothing');
  assert.ok(!existsSync(path(s.folder, 'backups')));
  const {name, users} = await s.bring(copy, {keep:true});
  assert.equal(users, 3);
  const empty = path(s.folder, 'new.sqlite');
  assert.throws(() => restoreSnapshot(empty, 'latest', {folder:path(s.folder, 'backups')}), /not found/, 'latest means the server’s own');
  restoreSnapshot(empty, name, {folder:path(s.folder, 'backups')});
  const restored = openDatabase(empty);
  assert.equal(restored.get('SELECT count(*) AS n FROM users').n, 3);
  restored.db.close();
});

test('restoring does not bring back sign-in links that were open then', async t => {
  const s = await site(t);
  s.run("INSERT INTO people_links(token_hash,role,name,phone,language,user_id,expires,created_by,created_at) VALUES ('h','family','F','+919811100000','en',3,9999999999999,1,1)");
  const {name} = await s.bring(await s.make(), {keep:true});
  const target = path(s.folder, 'new.sqlite');
  restoreSnapshot(target, name, {folder:path(s.folder, 'backups')});
  const restored = openDatabase(target);
  assert.equal(restored.get('SELECT count(*) AS n FROM people_links WHERE used_at IS NULL AND revoked_at IS NULL').n, 0);
  restored.db.close();
});

test('the team is reminded once, two weeks after the last download', async t => {
  const s = await site(t);
  const noon = Date.UTC(2027, 0, 20, 6, 30);
  const told = () => s.get("SELECT count(*) AS n FROM notifications WHERE kind='team_copy_due'").n;
  queueNudges(s, noon);
  assert.equal(told(), 0, 'not before anyone has downloaded one');
  s.run("INSERT INTO audit(actor,action,subject,created_at) VALUES (1,'copy_downloaded',1,'2027-01-05 06:00:00')");
  queueNudges(s, noon - 3 * 86_400_000);
  assert.equal(told(), 0);
  queueNudges(s, noon); queueNudges(s, noon + 3_600_000);
  assert.equal(told(), 2, 'one for each administrator');
});
