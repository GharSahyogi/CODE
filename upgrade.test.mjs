import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { migrate, migrations } from './src/migrations.mjs';

// The live site ran every migration up to and including this one before the business features were added.
const live = migrations.findIndex(item => item.name === 'requested professional') + 1;

test('upgrading a database in use keeps every record and starts every new choice empty', () => {
  assert.ok(live > 0 && migrations.length > live);
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys=ON');
  migrate(db, migrations.slice(0, live));
  db.exec(`INSERT INTO users(id,email,name,password,role) VALUES (1,'a@x','Admin','p','admin'),(2,'f@x','Family','p','family'),(3,'p@x','Pro','p','professional');
    INSERT INTO professionals(user_id,category,locality,experience,skills,availability,charges,consent_at,visible,approved,directory_consent_at,city,avail_days,avail_periods) VALUES (3,'Cooking','Baner',5,'Meals','Evenings',500,'2026-01-01',1,1,'2026-01-01','pune',31,4);
    INSERT INTO requirements(id,family_id,category,locality,schedule,budget,details,status,city,requested_professional_id) VALUES (1,2,'Cooking','Baner','Weekdays',900,'Dinner','connected','pune',3);
    INSERT INTO enquiries(id,requirement_id,professional_id,status) VALUES (1,1,3,'connected');
    INSERT INTO visits(id,enquiry_id,starts_at,ends_at,status) VALUES (1,1,1000,2000,'completed');
    INSERT INTO support_requests(id,reporter_id,kind,status,version) VALUES (1,2,'general','open',1);
    INSERT INTO audit(actor,action,subject) VALUES (1,'profile_approved',3);`);
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().map(row => row.name);
  const before = new Map(tables.map(name => [name, db.prepare(`SELECT * FROM ${name}`).all()]));

  migrate(db);
  for (const [name, rows] of before) {
    const after = db.prepare(`SELECT * FROM ${name}`).all();
    assert.equal(after.length, rows.length, name);
    rows.forEach((row, index) => assert.deepEqual(Object.fromEntries(Object.keys(row).map(key => [key, after[index][key]])), {...row}, name));
  }
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
  assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
  assert.equal(db.prepare('SELECT openings_consent_at FROM professionals').get().openings_consent_at, null, 'nobody shares open times until they choose to');
  assert.equal(db.prepare('SELECT direct FROM enquiries').get().direct, 0);
  assert.equal(db.prepare('SELECT sum(sign_in_code) AS n FROM users').get().n, 0);
  for (const name of ['settings', 'policies', 'open_areas', 'plans', 'agreements', 'payments', 'incidents']) assert.equal(db.prepare(`SELECT count(*) AS n FROM ${name}`).get().n, 0, name);
  migrate(db); // Running again changes nothing.
});

test('earlier subscriptions get their exact price back only when the plan is untouched since', () => {
  const db = new DatabaseSync(':memory:');
  migrate(db, migrations.slice(0, migrations.findIndex(item => item.name === 'exact prices for earlier subscriptions')));
  db.exec("INSERT INTO users(id,email,name,password,role) VALUES (1,'f@x','Family','p','family')");
  const chosen = Date.parse('2026-12-20T10:00:00Z');
  const add = (id, changed, budget = 9001, unit = 'month') => {
    db.prepare("INSERT INTO plans(id,category,name,summary,includes,visits,visit_minutes,price_paise,period,notice_days,status,revision,updated_at) VALUES (?,'Cooking','Dinners','','Dinner',22,90,900050,'month',7,'published',3,?)").run(id, changed);
    db.prepare("INSERT INTO requirements(id,family_id,category,locality,schedule,budget,budget_unit,details,plan_id,created_at) VALUES (?,1,'Cooking','Baner','',?,?,'',?,'2026-12-20 10:00:00')").run(id, budget, unit, id);
  };
  add(1, chosen - 1000);
  add(2, chosen + 1000); // Changed afterwards.
  add(3, chosen - 1000, 8000); // The price doesn't fit what was saved.
  add(4, chosen - 1000, 9001, 'week');
  db.exec("INSERT INTO requirements(id,family_id,category,locality,schedule,budget,details) VALUES (5,1,'Cooking','Baner','',500,'')");
  migrate(db);
  const terms = db.prepare('SELECT plan_terms FROM requirements ORDER BY id').all().map(row => row.plan_terms && JSON.parse(row.plan_terms));
  assert.deepEqual(terms, [{id:1, revision:3, name:'Dinners', includes:'Dinner', visits:22, visit_minutes:90, price_paise:900050, period:'month', notice_days:7}, null, null, null, null]);
});

test('saved plans for a single visit lose their notice, and nothing else changes', () => {
  const db = new DatabaseSync(':memory:');
  const step = migrations.findIndex(item => item.name === 'no notice period on plans for a single visit');
  migrate(db, migrations.slice(0, step));
  for (const [id, period] of [[1, 'visit'], [2, 'month'], [3, 'week']]) db.prepare("INSERT INTO plans(id,category,name,summary,includes,visit_minutes,price_paise,period,notice_days,status,revision,updated_at) VALUES (?,'Elderly care','Company','','',120,59900,?,7,'published',3,5)").run(id, period);
  const before = db.prepare('SELECT * FROM plans ORDER BY id').all().map(row => ({...row}));
  migrate(db, migrations.slice(0, step + 1));
  const after = db.prepare('SELECT * FROM plans ORDER BY id').all().map(row => ({...row}));
  assert.deepEqual(after, [{...before[0], notice_days:null}, before[1], before[2]]);
});
