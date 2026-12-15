import {queueVisitReminders} from './src/visit-reminders.mjs';
import { createServer } from 'node:http';
import { openDatabase } from './src/db.mjs';
import { bootstrapAdmin } from './src/auth.mjs';
import { fail } from './src/http.mjs';
import { createApi } from './src/api.mjs';
import { servePublic } from './src/static.mjs';
import { foundingCampaign } from './founding.mjs';
import { createDelivery } from './src/delivery.mjs';
import { sendDueEmails } from './src/notifications.mjs';

// Opening the database applies pending schema migrations (src/migrations.mjs).
const database = openDatabase(process.env.DB_PATH || 'data/pilot.sqlite');
const founding = foundingCampaign(database.db, database.transaction);
await bootstrapAdmin(database);
// Sends one-time codes. Tests read the stub adapter's outbox.
export const delivery = createDelivery();
const api = createApi({ ...database, founding, delivery });

// Delivers queued notification emails. Tests call it directly.
export const sendNotificationEmails = options =>
  sendDueEmails(database, delivery, { origin: process.env.PUBLIC_ORIGIN || 'https://gharsahyogi.in', ...options });

// Sessions were only pruned when someone signed in, and spent codes never were.
export function pruneExpired(now = Date.now()) {
  database.transaction(() => {
    database.run('DELETE FROM sessions WHERE expires<=?', now);
    database.run('DELETE FROM verification_codes WHERE expires<=?', now);
  });
}

export async function handleRequest(req, res) {
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','no-referrer');
  if (process.env.COOKIE_SECURE === '1') res.setHeader('Strict-Transport-Security','max-age=15552000');
  res.setHeader('Content-Security-Policy',"default-src 'self'; img-src 'self' data:; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
  try {
    const path = new URL(req.url, 'http://localhost').pathname;
    if (req.method === 'GET' && path === '/healthz') {
      const result = database.get('SELECT 1 AS healthy');
      if (result.healthy !== 1) fail(503, 'Service is not ready.');
      res.setHeader('Cache-Control','no-store');
      res.setHeader('Content-Type','application/json; charset=utf-8');
      res.end(JSON.stringify({status:'ok'}));
      return;
    }
    if (path.startsWith('/api/')) {
      res.setHeader('Cache-Control','no-store');
      res.setHeader('Content-Type','application/json; charset=utf-8');
      if (req.headers['sec-fetch-site'] === 'cross-site') fail(403, 'Cross-site requests are unavailable.');
      res.end(JSON.stringify(await api(req,res,path)));
    } else {
      servePublic(req, res, path);
    }
  } catch (error) {
    res.statusCode = error.status || 500;
    res.setHeader('Content-Type','application/json; charset=utf-8');
    if (!error.status) console.error(error);
    res.end(JSON.stringify({ error: error.status ? error.message : 'Something went wrong. Please try again.' }));
  }
}
if (process.env.GHARS_TEST !== '1') {
  pruneExpired();
  setInterval(() => { try { pruneExpired(); } catch (error) { console.error(error); } }, 3_600_000).unref();
  let sending = false;
  setInterval(async () => {
    if (sending) return;
    sending = true;
    try { queueVisitReminders(database); await sendNotificationEmails(); } catch (error) { console.error('Notification emails failed.', error); }
    finally { sending = false; }
  }, 30_000).unref();
  const server = createServer(handleRequest);
  const host = process.env.HOST || '127.0.0.1';
  server.listen(Number(process.env.PORT ?? 3000), host, () => {
    console.log('GharSahyogi listening at http://' + host + ':' + server.address().port);
  });
}
