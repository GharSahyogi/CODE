import { gzipSync } from 'node:zlib';

export function fail(status, message) { throw Object.assign(new Error(message), { status }); }

export async function jsonBody(req) {
  if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) fail(415, 'Send a JSON request.');
  let bytes = 0;
  const chunks = [];
  for await (const chunk of req) {
    bytes += chunk.length;
    if (bytes > 16384) fail(413, 'Request is too large.');
    chunks.push(chunk);
  }
  let value;
  try { value = JSON.parse(Buffer.concat(chunks).toString()); }
  catch { fail(400, 'Invalid JSON request.'); }
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(400, 'Invalid request.');
  return value;
}

const attempts = new Map();
export function limitAuth(req) {
  const now = Date.now();
  for (const [address, attempt] of attempts) if (attempt.until <= now) attempts.delete(address);
  const address = req.socket.remoteAddress;
  const attempt = attempts.get(address) ?? { count: 0, until: now + 60_000 };
  attempts.set(address, attempt);
  if (++attempt.count > 20) fail(429, 'Too many attempts. Try again in a minute.');
}

export function setCookie(res, token, maxAge) {
  const secure = process.env.COOKIE_SECURE === '1' ? '; Secure' : '';
  res.setHeader('Set-Cookie', 'gs_session=' + token + '; Path=/; HttpOnly; SameSite=Strict; Max-Age=' + maxAge + secure);
}

// Only public, static content is eligible for compression and reuse.
const compressedAssets = new Map();
export function sendPublic(req, res, content, key) {
  res.setHeader('Vary', 'Accept-Encoding');
  const gzip = (req.headers['accept-encoding'] || '').split(',').some(entry => {
    const [encoding, quality] = entry.trim().split(';');
    return encoding.trim() === 'gzip' && (!quality || Number(quality.split('=')[1]) > 0);
  });
  if (!gzip) return res.end(content());
  let bytes = compressedAssets.get(key);
  if (!bytes) {
    bytes = gzipSync(content());
    compressedAssets.set(key, bytes);
  }
  res.setHeader('Content-Encoding','gzip');
  res.end(bytes);
}
