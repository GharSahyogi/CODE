import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from './src/db.mjs';
import { dashboardRoutes } from './src/routes/dashboard.mjs';
import { activityPage } from './public/operations-view.js';

test('activity pages enforce admin access and remain stable when new events arrive', async () => {
  const database = openDatabase(':memory:');
  try {
    database.run("INSERT INTO users(id,email,name,password,role) VALUES (1,'admin@example.test','<Admin>','unused','admin')");
    for (let i = 0; i < 101; i++) database.audit(1, 'account_name_updated', i);
    const routes = dashboardRoutes({...database, founding:async () => ({})});
    const page = routes['POST /api/admin/activity'];
    const user = {id:1,role:'admin'};
    assert.throws(() => page({body:{}}), {status:401});
    assert.throws(() => page({body:{},user:{role:'family'}}), {status:403});
    for (const before of [-1, 'bad', 1.5]) assert.throws(() => page({body:{before},user}), {status:400});
    const initial = await routes['GET /api/dashboard']({user});
    assert.equal(initial.activity.length, 50);
    assert.equal(initial.activityHasMore, true);
    const first = page({body:{},user});
    database.audit(1, 'account_name_updated', 102);
    const second = page({body:{before:first.nextBefore},user});
    const last = page({body:{before:second.nextBefore},user});
    assert.equal(second.activity.length, 50);
    assert.equal(last.activity.length, 1);
    assert.equal(last.hasMore, false);
    assert.equal(new Set([...first.activity,...second.activity,...last.activity].map(row => row.id)).size, 101);
    assert.equal(page({body:{before:0},user}).nextBefore, null);
    assert.match(activityPage(first), /Older activity/);
    assert.match(activityPage(first), /&lt;Admin&gt;/);
    assert.doesNotMatch(activityPage(last), /Older activity/);
  } finally { database.db.close(); }
});

import { operationsRoutes } from './src/routes/operations.mjs';
import { matching } from './public/operations-view.js';

test('matching suggestions span pages and require an administrator', () => {
  const database = openDatabase(':memory:');
  try {
    database.run("INSERT INTO users(id,email,name,password,role) VALUES (1,'admin@example.test','Admin','unused','admin')");
    for (let i = 2; i <= 62; i++) {
      database.run("INSERT INTO users(id,email,name,password,role) VALUES (?,?,?,'unused','professional')",i,`p${i}@example.test`,`Professional ${i}`);
      database.run("INSERT INTO professionals(user_id,category,locality,experience,skills,availability,charges,consent_at,visible,approved) VALUES (?,'Cooking','Pune',1,'Cooking','Monday',100,'today',1,1)",i);
    }
    database.run("INSERT INTO requirements(family_id,category,locality,schedule,budget,details) VALUES (1,'Cooking','Pune','Monday',100,'')");
    const routes = operationsRoutes(database);
    const user = {id:1,role:'admin'};
    const request = routes['POST /api/admin/queue']({user,body:{queue:'requests'}}).items[0];
    const page = offset => routes['POST /api/admin/matches']({user,body:{id:request.id,offset}});
    const pages = [request,page(25),page(50)];
    assert.deepEqual(pages.map(p => p.matching.candidates.length), [25,25,11]);
    assert.equal(new Set(pages.flatMap(p => p.matching.candidates.map(c => c.user_id))).size,61);
    assert.match(matching(request), /More matching professionals/);
    assert.doesNotMatch(matching(pages[2]), /More matching professionals/);
    assert.throws(() => routes['POST /api/admin/matches']({body:{}}),{status:401});
  } finally { database.db.close(); }
});
