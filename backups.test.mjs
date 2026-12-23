import assert from 'node:assert/strict';
import { test } from 'node:test';
import { existsSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { dailySnapshot, listSnapshots, restoreSnapshot, takeSnapshot, verifySnapshot } from './src/backups.mjs';
import { alertsPerHour, createAlerts, redact } from './src/alerts.mjs';
import { openDatabase } from './src/db.mjs';
import { migrate, migrations } from './src/migrations.mjs';

const day = 86_400_000;
function place(t) {
  const folder = mkdtempSync(join(tmpdir(), 'gs-backup-'));
  t.after(() => rmSync(folder, {recursive:true, force:true}));
  return {path:join(folder, 'pilot.sqlite'), backups:join(folder, 'backups')};
}
const addUser = (database, name) => database.run("INSERT INTO users(email,name,password,role) VALUES (?,?,'x','family')", name + '@example.test', name);
const names = database => database.all('SELECT name FROM users ORDER BY id').map(user => user.name);

test('daily copies include unflushed changes, run once a day and keep a week', t => {
  const {path, backups} = place(t);
  const database = openDatabase(path);
  t.after(() => database.db.close());
  addUser(database, 'first');
  let clock = Date.UTC(2026, 11, 1);
  const now = () => clock;
  const copy = dailySnapshot(database.db, path, {now});
  assert.equal(copy.users, 1);
  assert.equal(statSync(join(backups, copy.name)).mode & 0o777, 0o600);
  clock += day - 1;
  assert.equal(dailySnapshot(database.db, path, {now}), null);
  for (let i = 0; i < 9; i++) { clock += day; assert.ok(dailySnapshot(database.db, path, {now})); }
  const kept = listSnapshots(backups);
  assert.equal(kept.length, 7);
  assert.equal(kept[0].time, clock);
  assert.ok(!existsSync(join(backups, copy.name)));
});

test('existing data is copied before an upgrade and a new database is not', t => {
  const {path, backups} = place(t);
  const old = new DatabaseSync(path);
  migrate(old, migrations.slice(0, -1));
  old.exec("INSERT INTO users(email,name,password,role) VALUES ('old@example.test','old','x','family')");
  old.close();
  const upgraded = openDatabase(path);
  t.after(() => upgraded.db.close());
  const [copy] = listSnapshots(backups);
  assert.equal(copy.kind, 'upgrade');
  assert.deepEqual(verifySnapshot(join(backups, copy.name)), {version:migrations.length - 1, users:1});
  const fresh = place(t);
  openDatabase(fresh.path).db.close();
  assert.equal(existsSync(fresh.backups), false);
});

test('a restore brings data back once, signs everyone out and keeps the replaced database', t => {
  const {path, backups} = place(t);
  let database = openDatabase(path);
  addUser(database, 'kept');
  database.run("INSERT INTO sessions(token,user_id,expires) VALUES ('t',1,9999999999999)");
  const copy = takeSnapshot(database.db, path);
  database.run('DELETE FROM sessions');
  database.run("UPDATE users SET name='damaged'");
  addUser(database, 'later');
  database.db.close();

  assert.equal(restoreSnapshot(path, copy.name).users, 1);
  database = openDatabase(path);
  assert.deepEqual(names(database), ['kept']);
  assert.equal(database.all('SELECT * FROM sessions').length, 0);
  addUser(database, 'after');
  database.db.close();

  // The variable may still be set at the next restart.
  assert.equal(restoreSnapshot(path, copy.name), null);
  database = openDatabase(path);
  assert.deepEqual(names(database), ['kept','after']);
  database.db.close();
  const replaced = readdirSync(backups).find(name => name.startsWith('replaced-') && name.endsWith('.sqlite'));
  assert.equal(verifySnapshot(join(backups, replaced)).users, 2);
  // A label repeats the same restore on purpose.
  assert.equal(restoreSnapshot(path, copy.name + '@2').users, 1);
});

test('restoring works over a corrupt database and refuses unusable copies', t => {
  const {path, backups} = place(t);
  const database = openDatabase(path);
  addUser(database, 'kept');
  const copy = takeSnapshot(database.db, path);
  database.db.close();
  assert.throws(() => restoreSnapshot(path, '../pilot.sqlite'), /not found/);
  assert.throws(() => restoreSnapshot(path, copy.name, {supported:1}), /newer release/);
  const broken = 'daily-2030-01-01T00-00-00-000Z.sqlite';
  writeFileSync(join(backups, broken), 'not a database');
  assert.throws(() => restoreSnapshot(path, broken));
  const untouched = openDatabase(path);
  assert.deepEqual(names(untouched), ['kept']);
  untouched.db.close();
  writeFileSync(path, 'garbage');
  assert.equal(restoreSnapshot(path, copy.name).users, 1);
  const restored = openDatabase(path);
  assert.deepEqual(names(restored), ['kept']);
  restored.db.close();
});

test('alerts are redacted, grouped by problem and capped', async () => {
  const sent = [];
  let clock = Date.UTC(2026, 11, 23);
  const report = createAlerts({to:'team@example.test', now:() => clock, log:() => {}, delivery:{sendNotice:async notice => { sent.push(notice); }}});
  const problem = new Error('No row for asha@example.test, phone 9876543210');
  assert.equal(await report(problem, 'POST /api/requirements'), true);
  assert.equal(await report(problem, 'POST /api/requirements'), false);
  assert.equal(sent.length, 1);
  assert.match(sent[0].text, /No row for \[email\], phone \[number\]/);
  assert.doesNotMatch(sent[0].text, /asha|98765/);
  clock += 3_600_001;
  await report(problem, 'POST /api/requirements');
  assert.match(sent[1].text, /happened 1 more times/);
  for (let i = 0; i < 20; i++) await report(new Error('x'), 'place ' + i);
  assert.equal(sent.length, 1 + alertsPerHour);
  assert.equal(redact('token ' + 'ab12'.repeat(16)), 'token [token]');
});

test('a failing alert never breaks its caller and alerts stay off without an address', async () => {
  const lines = [];
  const log = (...parts) => lines.push(parts);
  const delivery = {sendNotice:async () => { throw new Error('Resend request failed.'); }};
  assert.equal(await createAlerts({delivery, to:'team@example.test', log})(new Error('x'), 'job'), false);
  assert.match(String(lines.at(-1)), /Resend request failed/);
  assert.equal(await createAlerts({delivery, to:'', log})(undefined, 'job'), false);
});
