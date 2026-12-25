import test from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from './src/db.mjs';
import { bootstrapAdmin, passwordHash, resetAdmin, verifyPassword } from './src/auth.mjs';

const first = 'First-password-1234', second = 'Second-password-1234';
const env = { ADMIN_EMAIL:'Admin@example.test', ADMIN_PASSWORD:first };
async function site() {
  const db = openDatabase(':memory:');
  await bootstrapAdmin(db, env);
  db.run("INSERT INTO users(email,name,password,role) VALUES ('meera@example.test','Meera',?,'family')", await passwordHash(first));
  return db;
}
const accepts = async (db, email, password) => {
  const { id } = db.get('SELECT id FROM users WHERE email=?', email);
  try { await verifyPassword(db.get, id, password); return true; } catch { return false; }
};

test('a reset changes one administrator, once, and nobody else', async () => {
  const db = await site();
  assert.equal(await resetAdmin(db, { ...env, ADMIN_PASSWORD:second }), null, 'a new password alone changes nothing');
  assert.equal(await accepts(db, 'admin@example.test', first), true);
  db.run("UPDATE users SET sign_in_code=1 WHERE role='admin'");
  for (const id of [1, 2]) db.run("INSERT INTO sessions(token,user_id,expires,created_at) VALUES (?,?,?,?)", 'token' + id, id, 9e15, 1);
  const others = () => db.all("SELECT * FROM users WHERE role<>'admin'");
  const before = others();

  assert.match(await resetAdmin(db, { ...env, ADMIN_PASSWORD:second, ADMIN_RESET:'one' }), /sign-in reset/);
  assert.deepEqual([await accepts(db, 'admin@example.test', first), await accepts(db, 'admin@example.test', second)], [false, true]);
  assert.equal(db.get("SELECT sign_in_code FROM users WHERE role='admin'").sign_in_code, 0);
  assert.deepEqual(db.all('SELECT user_id FROM sessions').map(item => item.user_id), [2], 'the family stays signed in');
  assert.deepEqual(others(), before);
  assert.equal(db.get("SELECT count(*) AS n FROM audit WHERE action='admin_reset_from_server'").n, 1);

  // A restart with the word still set does not undo a password changed since.
  assert.match(await resetAdmin(db, { ...env, ADMIN_RESET:'one' }), /already used/);
  assert.equal(await accepts(db, 'admin@example.test', second), true);
  assert.match(await resetAdmin(db, { ...env, ADMIN_RESET:'two' }), /sign-in reset/);
  assert.equal(await accepts(db, 'admin@example.test', first), true);
});

test('a reset can add an administrator, but never takes over a family account or stops the site', async () => {
  const db = await site();
  assert.match(await resetAdmin(db, { ADMIN_EMAIL:'new@example.test', ADMIN_PASSWORD:second, ADMIN_RESET:'one' }), /sign-in created/);
  assert.equal(await accepts(db, 'new@example.test', second), true);
  assert.equal(await accepts(db, 'admin@example.test', first), true);
  assert.match(await resetAdmin(db, { ADMIN_EMAIL:'meera@example.test', ADMIN_PASSWORD:second, ADMIN_RESET:'two' }), /belongs to a family/);
  assert.equal(db.get("SELECT role FROM users WHERE email='meera@example.test'").role, 'family');
  assert.equal(await accepts(db, 'meera@example.test', first), true);
  for (const broken of [{}, { ADMIN_EMAIL:'admin@example.test', ADMIN_PASSWORD:'short' }, { ADMIN_EMAIL:'nope', ADMIN_PASSWORD:second }]) assert.match(await resetAdmin(db, { ...broken, ADMIN_RESET:'three' }), /did nothing/);
});
