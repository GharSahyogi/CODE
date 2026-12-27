import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';

export function fail(status, message) { throw Object.assign(new Error(message), { status }); }

export async function rawBody(req, most = 16384) {
  let bytes = 0;
  const chunks = [];
  for await (const chunk of req) {
    bytes += chunk.length;
    if (bytes > most) fail(413, 'Request is too large.');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString();
}
export async function jsonBody(req, most) {
  if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) fail(415, 'Send a JSON request.');
  const text = await rawBody(req, most);
  let value;
  try { value = JSON.parse(text); }
  catch { fail(400, 'Invalid JSON request.'); }
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(400, 'Invalid request.');
  return value;
}

// Behind Railway's edge every connection comes from the proxy, so the socket
// address is shared by all visitors. The edge sets X-Real-IP and replaces any
// copy the caller sent, so it is trusted on Railway or when TRUST_PROXY=1.
export function clientAddress(req, env = process.env) {
  const socket = req.socket?.remoteAddress || 'unknown';
  if (env.TRUST_PROXY !== '1' && !env.RAILWAY_ENVIRONMENT) return socket;
  const real = req.headers?.['x-real-ip'];
  if (typeof real === 'string' && /^[0-9a-fA-F:.]{2,45}$/.test(real.trim())) return real.trim();
  // Otherwise use the hop the trusted proxy appended, never the caller's own entries.
  const forwarded = req.headers?.['x-forwarded-for'];
  const last = typeof forwarded === 'string' ? forwarded.split(',').at(-1).trim() : '';
  return /^[0-9a-fA-F:.]{2,45}$/.test(last) ? last : socket;
}

// Indian mobile networks put many customers behind one address, so an address gets a loose
// allowance and each account at that address a tight one. The account count is kept per
// address so nobody can lock another person out by failing their sign-in from elsewhere.
export const authLimits = {address:100, account:10, invitation:20, contact:5, area:30, survey:40};
const attempts = new Map();
let nextSweep = 0;
function countAttempt(key, allowed) {
  const now = Date.now();
  if (now >= nextSweep) {
    for (const [name, attempt] of attempts) if (attempt.until <= now) attempts.delete(name);
    nextSweep = now + 60_000;
  }
  let attempt = attempts.get(key);
  if (!attempt || attempt.until <= now) attempts.set(key, attempt = {count:0, until:now + 60_000});
  if (++attempt.count > allowed) fail(429, 'Too many attempts. Try again in a minute.');
}

// account: the email being signed in to, or the id of the signed-in user.
export function limitAuth(req, account) {
  const address = clientAddress(req);
  countAttempt('address ' + address, authLimits.address);
  const name = ['string','number'].includes(typeof account) ? String(account).trim().toLowerCase().slice(0, 254) : '';
  countAttempt(`account ${address} ${name}`, authLimits.account);
}

// For pages where there is no account yet to count against.
export function limitAddress(req) {
  countAttempt('address ' + clientAddress(req), authLimits.address);
}

// Invitation codes are guessed across accounts, so they keep a strict limit per address.
export function limitInvitations(req) {
  countAttempt('invitation ' + clientAddress(req), authLimits.invitation);
}

// Anyone can write to the team from the Help page.
export function limitContact(req) {
  countAttempt('contact ' + clientAddress(req), authLimits.contact);
}

// A whole society may answer the survey through one connection.
export function limitSurvey(req) {
  countAttempt('survey ' + clientAddress(req), authLimits.survey);
}

// Each area lookup may ask an outside service.
export function limitAreaLookups(req) {
  countAttempt('area ' + clientAddress(req), authLimits.area);
}

// The language chosen on this device (public/language.js).
export const prefersHindi = req => /(?:^|;\s*)lang=hi(?:;|$)/.test(req.headers.cookie ?? '');

export function setCookie(res, token, maxAge) {
  const secure = process.env.COOKIE_SECURE === '1' ? '; Secure' : '';
  res.setHeader('Set-Cookie', 'gs_session=' + token + '; Path=/; HttpOnly; SameSite=Strict; Max-Age=' + maxAge + secure);
}

// Public responses only. Bytes, gzip and ETag are kept in memory until the source file changes.
const publicCache = new Map();
export function sendPublic(req, res, {key, version, content, compress = true, cacheControl = 'no-cache', vary}) {
  let entry = publicCache.get(key);
  if (entry?.version !== version) {
    const bytes = Buffer.from(content());
    entry = {version, bytes, gzip: compress ? gzipSync(bytes) : null,
      tag: createHash('sha256').update(bytes).digest('base64url').slice(0, 22)};
    publicCache.set(key, entry);
  }
  res.setHeader('Cache-Control', cacheControl);
  if (compress || vary) res.setHeader('Vary', [compress && 'Accept-Encoding', vary].filter(Boolean).join(', '));
  const gzip = compress && (req.headers['accept-encoding'] || '').split(',').some(item => {
    const [encoding, quality] = item.trim().split(';');
    return encoding.trim() === 'gzip' && (!quality || Number(quality.split('=')[1]) > 0);
  });
  // The gzip form gets its own tag; both validate against the same content.
  res.setHeader('ETag', `"${entry.tag}${gzip ? '-gz' : ''}"`);
  const known = (req.headers['if-none-match'] || '').split(',').map(tag => tag.trim().replace(/^W\//, '').replace(/^"|"$/g, '').replace(/-gz$/, ''));
  if (known.includes(entry.tag)) {
    res.statusCode = 304;
    return res.end();
  }
  if (gzip) res.setHeader('Content-Encoding', 'gzip');
  res.end(gzip ? entry.gzip : entry.bytes);
}
