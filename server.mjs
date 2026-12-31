import {queueVisitReminders} from './src/visit-reminders.mjs';
import { createServer } from 'node:http';
import { openDatabase } from './src/db.mjs';
import { bootstrapAdmin, resetAdmin } from './src/auth.mjs';
import { pruneAttempts } from './src/attempts.mjs';
import { fail } from './src/http.mjs';
import { createApi } from './src/api.mjs';
import { servePublic } from './src/static.mjs';
import { pruneSignIns, signInReturn } from './src/routes/sign-in.mjs';
import { createSite } from './src/business/site.mjs';
import { prunePushes, sendDuePushes } from './src/push.mjs';
import { queueNudges } from './src/nudges.mjs';
import { fillRoutines } from './src/routines.mjs';
import { closeMissedVisits } from './src/time-off.mjs';
import { endPackages } from './src/business/agreements.mjs';
import { remindPayments } from './src/business/books.mjs';
import { prunePeopleLinks } from './src/business/people.mjs';
import { foundingCampaign } from './founding.mjs';
import { createDelivery } from './src/delivery.mjs';
import { sendDueEmails } from './src/notifications.mjs';
import { createAlerts } from './src/alerts.mjs';
import { dailySnapshot, restoreSnapshot } from './src/backups.mjs';
import { pauseUnchecked } from './src/checks.mjs';
import { migrations } from './src/migrations.mjs';

// Sends one-time codes. Tests read the stub adapter's outbox.
export const delivery = createDelivery();
const report = createAlerts({ delivery });

const databasePath = process.env.DB_PATH || 'data/pilot.sqlite';
function openData() {
  // Setting RESTORE_BACKUP restores that copy once, before the database opens (README: Backups).
  const request = process.env.RESTORE_BACKUP?.trim();
  if (request && databasePath !== ':memory:') {
    const restored = restoreSnapshot(databasePath, request, { supported: migrations.length });
    if (restored) console.log(`Restored ${restored.name} (${restored.users} accounts). The previous database is kept as ${restored.replaced}.`);
  }
  // Opening the database applies pending schema migrations (src/migrations.mjs).
  return openDatabase(databasePath);
}
let database;
try { database = openData(); }
catch (error) {
  await report(error, 'startup');
  throw error;
}
const founding = foundingCampaign(database.db, database.transaction);
await bootstrapAdmin(database);
const adminReset = await resetAdmin(database);
if (adminReset) console.log(adminReset);
const site = createSite(database);
const api = createApi({ ...database, founding, delivery, report });

const returnFromProvider = signInReturn({ ...database, report });

// Delivers queued notification emails. Tests call it directly.
export const sendNotificationEmails = options =>
  sendDueEmails(database, delivery, { origin: process.env.PUBLIC_ORIGIN || 'https://gharsahyogi.in',
    onGiveUp: error => report(error, 'update email given up after retries'), ...options });

// Sessions were only pruned when someone signed in, and spent codes never were.
export function pruneExpired(now = Date.now()) {
  database.transaction(() => {
    database.run('DELETE FROM sessions WHERE expires<=?', now);
    database.run('DELETE FROM verification_codes WHERE expires<=?', now);
    database.run('DELETE FROM sign_in_challenges WHERE expires<=?', now);
    prunePeopleLinks(database, now);
    pruneSignIns(database, now);
    pruneAttempts(database, now);
  });
}

export async function handleRequest(req, res) {
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','no-referrer');
  if (process.env.COOKIE_SECURE === '1') res.setHeader('Strict-Transport-Security','max-age=15552000');
  res.setHeader('Content-Security-Policy',"default-src 'self'; img-src 'self' data:; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
  let path = '';
  try {
    path = new URL(req.url, 'http://localhost').pathname;
    // Uptime monitors and link checkers ask for the headers only. Node leaves out the body.
    if (req.method === 'HEAD' && !path.startsWith('/api/')) req.method = 'GET';
    if (req.method === 'GET' && path === '/healthz') {
      const result = database.get('SELECT 1 AS healthy');
      if (result.healthy !== 1) fail(503, 'Service is not ready.');
      res.setHeader('Cache-Control','no-store');
      res.setHeader('Content-Type','application/json; charset=utf-8');
      res.end(JSON.stringify({status:'ok'}));
      return;
    }
    if (/^\/sign-in\/(google|apple)\/return$/.test(path)) await returnFromProvider(req, res, new URL(req.url, 'http://localhost'));
    else if (path.startsWith('/api/')) {
      res.setHeader('Cache-Control','no-store');
      res.setHeader('Content-Type','application/json; charset=utf-8');
      if (req.headers['sec-fetch-site'] === 'cross-site') fail(403, 'Cross-site requests are unavailable.');
      const result = await api(req,res,path);
      if (Buffer.isBuffer(result)) {
        res.setHeader('Content-Type','application/octet-stream');
        res.setHeader('Content-Disposition','attachment');
        res.end(result);
      } else res.end(JSON.stringify(result));
    } else {
      servePublic(req, res, path, site);
    }
  } catch (error) {
    res.statusCode = error.status || 500;
    res.setHeader('Content-Type','application/json; charset=utf-8');
    if (!error.status) void report(error, `${req.method} ${path}`);
    res.end(JSON.stringify({ error: error.status ? error.message : 'Something went wrong. Please try again.', ...(error.code && error.status ? { code: error.code } : {}), ...(error.like && error.status ? { like: error.like } : {}) }));
  }
}
if (process.env.GHARS_TEST !== '1') {
  // The process state is unknown after these, so tell the team and let the host restart it.
  for (const event of ['uncaughtException', 'unhandledRejection']) {
    process.once(event, async error => {
      setTimeout(() => process.exit(1), 9_000);
      await report(error, 'crash');
      process.exit(1);
    });
  }
  // Shows at a glance, after every deploy, that the same database came back.
  const { families, professionals, team } = database.get(`SELECT coalesce(sum(role='family'),0) AS families,coalesce(sum(role='professional'),0) AS professionals,coalesce(sum(role='admin'),0) AS team FROM users WHERE deleted_at IS NULL`);
  console.log(`Accounts: ${families} families, ${professionals} professionals, ${team} on the team.`);
  if (delivery.name === 'stub') console.warn('Email is not set up, so codes and updates are not sent. Set RESEND_API_KEY.');
  if (!process.env.ALERT_EMAIL) console.warn('ALERT_EMAIL is not set, so problems are only written to this log.');
  const hourly = () => {
    try { pruneExpired(); prunePushes(database); } catch (error) { void report(error, 'expired sign-in cleanup'); }
    try { closeMissedVisits(database); } catch (error) { void report(error, 'closing visits in time off'); }
    try { fillRoutines(database); } catch (error) { void report(error, 'booking regular visits'); }
    try { endPackages(database); } catch (error) { void report(error, 'ending packages'); }
    try { remindPayments(database); } catch (error) { void report(error, 'payment reminders'); }
    try { queueNudges(database); } catch (error) { void report(error, 'reminders for things left waiting'); }
    try {
      const paused = pauseUnchecked(database);
      if (paused) console.log(`Paused ${paused} approved professionals until their checks are complete.`);
    } catch (error) { void report(error, 'professional check renewals'); }
    try {
      const copy = dailySnapshot(database.db, databasePath);
      if (copy) console.log(`Database backed up as ${copy.name} (${copy.users} accounts).`);
    } catch (error) { void report(error, 'daily database backup'); }
  };
  hourly();
  setInterval(hourly, 3_600_000).unref();
  let sending = false;
  let stopping = false;
  // Notifications go out on their own, so a slow email never delays them.
  let pushing = false;
  setInterval(async () => {
    if (pushing || stopping) return;
    pushing = true;
    try { await sendDuePushes(database, { origin: process.env.PUBLIC_ORIGIN || 'https://gharsahyogi.in' }); } catch (error) { void report(error, 'phone notifications'); }
    finally { pushing = false; }
  }, 5_000).unref();
  setInterval(async () => {
    if (sending || stopping) return;
    sending = true;
    try { queueVisitReminders(database); await sendNotificationEmails(); } catch (error) { void report(error, 'reminders and update emails'); }
    finally { sending = false; }
  }, 30_000).unref();
  const server = createServer(handleRequest);
  const host = process.env.HOST || '127.0.0.1';
  server.listen(Number(process.env.PORT ?? 3000), host, () => {
    console.log('GharSahyogi listening at http://' + host + ':' + server.address().port);
  });
  // The host sends this to the old copy at each release. Finishing what is under way and leaving with 0 tells it that all is
  // well. Without this, every release looks like a crash.
  process.once('SIGTERM', () => {
    stopping = true;
    console.log('Stopping, as asked. Finishing what is under way.');
    setTimeout(() => process.exit(0), 8_000).unref();
    // Browsers keep a connection open after their answer. Those that are done don't hold up the release.
    setInterval(() => server.closeIdleConnections(), 100).unref();
    server.close(async () => {
      while (sending || pushing) await new Promise(resolve => setTimeout(resolve, 50));
      database.db.close();
      process.exit(0);
    });
  });
}
