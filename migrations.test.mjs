import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { migrate, migrations } from './src/migrations.mjs';

const version = db => db.prepare('PRAGMA user_version').get().user_version;
const columns = (db, table) => db.prepare(`PRAGMA table_info(${table})`).all().map(column => column.name);

test('migrations build the schema on a new database and are idempotent', () => {
  const db = new DatabaseSync(':memory:');
  assert.equal(migrate(db), migrations.length);
  assert.equal(version(db), migrations.length);
  assert.ok(columns(db, 'professionals').includes('directory_consent_at'));
  assert.ok(columns(db, 'requirements').includes('duration_minutes'));
  assert.ok(columns(db, 'users').includes('email_verified_at'));
  assert.ok(columns(db, 'verification_codes').includes('code_hash'));
  const schema = db.prepare('SELECT sql FROM sqlite_master ORDER BY name').all();
  migrate(db);
  assert.deepEqual(db.prepare('SELECT sql FROM sqlite_master ORDER BY name').all(), schema);
});

test('migrations adopt a database created before versioning without losing data', () => {
  const db = new DatabaseSync(':memory:');
  // A pre-versioning database: core tables, directory consent already added, no rate periods.
  migrations[0].up(db);
  db.exec('ALTER TABLE professionals ADD COLUMN directory_consent_at TEXT');
  db.exec("INSERT INTO users(email,name,password,role) VALUES ('a@example.test','A','x','family')");
  db.exec("INSERT INTO requirements(family_id,category,locality,schedule,budget,details) VALUES (1,'Cooking','L','S',10,'')");
  assert.equal(version(db), 0);
  migrate(db);
  assert.equal(version(db), migrations.length);
  assert.deepEqual({...db.prepare('SELECT budget, budget_unit, duration_minutes FROM requirements').get()},
    { budget: 10, budget_unit: null, duration_minutes: null });
});

test('a failed migration rolls back and a newer database is refused', () => {
  const db = new DatabaseSync(':memory:');
  const broken = [...migrations, { name: 'broken', up(db) { db.exec('CREATE TABLE extra(id INTEGER)'); db.exec('NOT SQL'); } }];
  assert.throws(() => migrate(db, broken), new RegExp(`Migration ${migrations.length + 1} \\(broken\\) failed`));
  assert.equal(version(db), migrations.length);
  assert.ok(!columns(db, 'extra').length);
  db.exec(`PRAGMA user_version = ${migrations.length + 1}`);
  assert.throws(() => migrate(db), /newer than this release supports/);
});
