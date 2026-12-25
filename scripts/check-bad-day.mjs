// Browser check: the worst day. A real server is running, its disk is destroyed, and the business is brought back
// on an empty server from nothing but the file someone downloaded.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import axe from 'axe-core';
import { launch } from './browser.mjs';

const root = mkdtempSync(join(tmpdir(), 'gs-bad-day-'));
const password = 'Local-browser-test-123';
const phrase = 'lamp river mango seven';
let server;
async function boot(folder, settings = {}) {
  const env = {...process.env, DB_PATH:join(root, folder, 'site.sqlite'), PORT:'0', HOST:'127.0.0.1', COOKIE_SECURE:'0', DELIVERY_PROVIDER:'stub', ADMIN_EMAIL:'admin@example.test', ADMIN_PASSWORD:password, ...settings};
  for (const name of ['GHARS_TEST', 'BACKUP_DIR', 'ALERT_EMAIL']) delete env[name];
  server = spawn(process.execPath, [new URL('../server.mjs', import.meta.url).pathname], {env, stdio:['ignore', 'pipe', 'pipe']});
  let log = '';
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('The server did not start: ' + log)), 20_000);
    for (const stream of [server.stdout, server.stderr]) stream.on('data', chunk => {
      log += chunk;
      const base = log.match(/listening at (http:\S+)/)?.[1];
      if (base) { clearTimeout(timer); resolve({base, log}); }
    });
    server.on('exit', () => reject(new Error('The server stopped: ' + log)));
  });
}
const kill = () => new Promise(resolve => { server.removeAllListeners('exit'); server.once('exit', resolve); server.kill('SIGKILL'); });

const browser = await launch();
const errors = [];
async function person(base, email, secret, width = 1440) {
  const context = await browser.newContext({viewport:{width, height:850}, acceptDownloads:true, reducedMotion:'reduce'});
  const tab = await context.newPage();
  tab.setDefaultTimeout(10_000);
  tab.on('pageerror', error => errors.push(error.message));
  const post = async (path, data) => { const response = await tab.request.post(`${base}/api/v1/${path}`, {data}); assert.ok(response.ok(), path + ': ' + await response.text()); return response.json(); };
  await post(email.startsWith('admin') ? 'login' : 'register', {email, password:secret, name:'Meera Shah', role:'family'});
  return {tab, post};
}
async function backups(tab, base) {
  await tab.goto(base + '/#dashboard');
  await tab.locator('.operations-sidebar [data-operations-section="Backups"]').click();
  const area = tab.locator('[data-operations-panel="Backups"]');
  await area.getByRole('heading', {name:'Keep a copy somewhere else'}).waitFor();
  return area;
}
try {
  // An ordinary day.
  const first = await boot('first');
  const family = await person(first.base, 'meera@example.test', password);
  await family.post('requirements', {category:'Cooking', city:'pune', locality:'Baner', days:['mon'], periods:['evening'], schedule:'Mondays, 6 pm', budget:500, budget_unit:'visit', details:'No peanuts', consent:true});
  const admin = await person(first.base, 'admin@example.test', password);
  let area = await backups(admin.tab, first.base);
  const make = area.locator('form').first();
  await make.locator('[name=passphrase]').fill(phrase);
  await make.locator('[name=again]').fill(phrase);
  await make.locator('[name=password]').fill(password);
  const [file] = await Promise.all([admin.tab.waitForEvent('download'), make.getByRole('button', {name:'Download backup'}).click()]);
  assert.match(file.suggestedFilename(), /^gharsahyogi-\d{4}-\d\d-\d\d\.gsbackup$/);
  const kept = join(root, 'kept.gsbackup');
  await file.saveAs(kept);
  assert.ok(!readFileSync(kept).includes('peanuts'));
  await area.getByText('Last downloaded on').waitFor();

  // Everything on the server is lost.
  await kill();
  rmSync(join(root, 'first'), {recursive:true});

  // An empty server. The wrong passphrase says so, and the right one puts the backup on the server.
  const second = await boot('second');
  const back = await person(second.base, 'admin@example.test', password);
  area = await backups(back.tab, second.base);
  const bring = area.locator('form').nth(1);
  await bring.locator('[name=file]').setInputFiles(kept);
  await bring.locator('[name=passphrase]').fill('not the right words');
  await bring.locator('[name=password]').fill(password);
  await bring.getByLabel('Also put it on this server').check();
  await bring.getByRole('button', {name:'Check backup'}).click();
  await bring.getByText('The passphrase is wrong, or the file is damaged.').waitFor();
  await bring.locator('[name=passphrase]').fill(phrase);
  await bring.getByRole('button', {name:'Check backup'}).click();
  await area.getByRole('heading', {name:'This backup opens'}).waitFor();
  const name = await area.locator('[data-copy-result] .file-name').textContent();
  for (const width of [1440, 360]) {
    await back.tab.setViewportSize({width, height:850});
    if (process.env.SHOTS) await back.tab.screenshot({path:`${process.env.SHOTS}/backups-${width}.png`, fullPage:true});
    assert.ok(await back.tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'fits ' + width);
    await back.tab.evaluate(axe.source);
    assert.deepEqual(await back.tab.evaluate(async () => (await window.axe.run()).violations.map(v => v.id + ': ' + v.nodes.map(n => n.target).join(' | '))), []);
  }

  // Restored, and a restart does not restore again.
  await kill();
  const third = await boot('second', {RESTORE_BACKUP:name});
  assert.match(third.log, /Restored returned-\S+ \(2 accounts\)/);
  await person(third.base, 'new@example.test', password);
  await kill();
  const fourth = await boot('second', {RESTORE_BACKUP:name});
  assert.doesNotMatch(fourth.log, /Restored/);
  const context = await browser.newContext();
  const login = await context.request.post(fourth.base + '/api/v1/login', {data:{email:'meera@example.test', password}});
  assert.ok(login.ok(), 'the family signs in with their own password');
  const [request] = (await (await context.request.get(fourth.base + '/api/v1/dashboard')).json()).requirements;
  assert.deepEqual([request.locality, request.details], ['Baner', 'No peanuts']);
  assert.ok((await context.request.post(fourth.base + '/api/v1/login', {data:{email:'new@example.test', password}})).ok(), 'work done after the restore is kept');
  assert.deepEqual(errors, []);
  console.log('Bad day: downloaded, everything lost, brought back on an empty server, and not restored twice.');
} finally {
  await browser.close();
  server?.removeAllListeners('exit');
  server?.kill('SIGKILL');
  rmSync(root, {recursive:true, force:true});
}
