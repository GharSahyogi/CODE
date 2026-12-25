// Google and Apple: the address to send someone to, and what their answer proves. Each is off until its keys are set.
import { createHash, randomBytes, sign } from 'node:crypto';

const part = value => Buffer.from(JSON.stringify(value)).toString('base64url');
const trimmed = (env, ...names) => { const values = names.map(name => env[name]?.trim()); return values.every(Boolean) ? values : null; };
const returnTo = (provider, env) => new URL(`/sign-in/${provider}/return`, env.PUBLIC_ORIGIN || 'https://gharsahyogi.in').href;

const definitions = {
  google: {
    keys:env => trimmed(env, 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'),
    authorize:'https://accounts.google.com/o/oauth2/v2/auth',
    token:'https://oauth2.googleapis.com/token',
    issuers:['https://accounts.google.com', 'accounts.google.com'],
    ask:verifier => ({ scope:'openid email profile', prompt:'select_account', code_challenge_method:'S256', code_challenge:createHash('sha256').update(verifier).digest('base64url') }),
    exchange:([, secret], verifier) => ({ client_secret:secret, code_verifier:verifier }),
    // A Google account can be made with someone else's address, or one that has since changed hands. Google only
    // vouches for its own mail and for Workspace domains, so only those may open an account that already exists.
    vouches:claims => /@gmail\.com$/i.test(claims.email) || Boolean(claims.hd)
  },
  apple: {
    keys:env => trimmed(env, 'APPLE_CLIENT_ID', 'APPLE_TEAM_ID', 'APPLE_KEY_ID', 'APPLE_PRIVATE_KEY'),
    authorize:'https://appleid.apple.com/auth/authorize',
    token:'https://appleid.apple.com/auth/token',
    issuers:['https://appleid.apple.com'],
    // Apple only gives a name and email by posting them back.
    ask:() => ({ scope:'name email', response_mode:'form_post' }),
    exchange([client, team, key, pem]) {
      const now = Math.floor(Date.now() / 1000);
      const unsigned = part({ alg:'ES256', kid:key }) + '.' + part({ iss:team, iat:now, exp:now + 300, aud:'https://appleid.apple.com', sub:client });
      const signature = sign('sha256', Buffer.from(unsigned), { key:pem.replaceAll('\\n', '\n'), dsaEncoding:'ieee-p1363' });
      return { client_secret:unsigned + '.' + signature.toString('base64url') };
    },
    vouches:claims => /@((icloud|me|mac)\.com|privaterelay\.appleid\.com)$/i.test(claims.email)
  }
};
export const providers = Object.keys(definitions);
export const providerReady = (provider, env = process.env) => Object.hasOwn(definitions, provider) && Boolean(definitions[provider].keys(env));

export function askProvider(provider, env = process.env) {
  const definition = definitions[provider];
  const [state, nonce, verifier] = [0, 1, 2].map(() => randomBytes(32).toString('base64url'));
  const url = new URL(definition.authorize);
  url.search = new URLSearchParams({ client_id:definition.keys(env)[0], redirect_uri:returnTo(provider, env), response_type:'code', state, nonce, ...definition.ask(verifier) });
  return { url:url.href, state, nonce, verifier };
}

// Swaps the one-time code for who they are. The token comes straight from the provider over HTTPS in answer to our own
// secret, which is why its signature is not checked again (OpenID Connect Core, 3.1.3.7).
export async function readAnswer(provider, { code, nonce, verifier }, { env = process.env, request = fetch, now = Date.now } = {}) {
  const definition = definitions[provider];
  const keys = definition.keys(env);
  const response = await request(definition.token, { method:'POST', redirect:'error', signal:AbortSignal.timeout(8000), headers:{ 'Content-Type':'application/x-www-form-urlencoded', Accept:'application/json' },
    body:new URLSearchParams({ grant_type:'authorization_code', code, client_id:keys[0], redirect_uri:returnTo(provider, env), ...definition.exchange(keys, verifier) }) });
  const answer = await response.json().catch(() => null);
  // Anyone can come back with a made-up code. That is not a problem with the site, so nobody is alerted.
  if (answer?.error === 'invalid_grant') return null;
  if (!response.ok || typeof answer?.id_token !== 'string') throw new Error(`${provider} refused the sign-in (HTTP ${response.status}${/^[a-z_]{1,40}$/.test(answer?.error) ? ', ' + answer.error : ''}).`);
  let claims;
  try { claims = JSON.parse(Buffer.from(answer.id_token.split('.')[1], 'base64url').toString()); } catch { claims = null; }
  if (!claims || !definition.issuers.includes(claims.iss) || claims.aud !== keys[0] || !(claims.exp * 1000 > now()) || claims.nonce !== nonce ||
      typeof claims.sub !== 'string' || !claims.sub || claims.sub.length > 255) throw new Error(`${provider} sent an answer that does not match the question.`);
  const checked = claims.email_verified === true || claims.email_verified === 'true';
  const email = typeof claims.email === 'string' && checked ? claims.email.trim().toLowerCase() : '';
  return { subject:claims.sub, email, name:typeof claims.name === 'string' ? claims.name : '', vouched:Boolean(email) && definition.vouches({ ...claims, email }) };
}
