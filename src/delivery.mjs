import { sayIn } from './notifications.mjs';

const purposes = {
  password_reset: 'reset your GharSahyogi password',
  email_verification: 'verify your GharSahyogi email address',
  sign_in: 'sign in to GharSahyogi'
};
const subjects = {
  password_reset: 'Reset your GharSahyogi password',
  email_verification: 'Verify your GharSahyogi email address',
  sign_in: 'Your GharSahyogi sign-in code'
};
export function message({purpose, code, minutes, language}) {
  return sayIn(language)(`Your code to ${purposes[purpose]} is ${code}. It expires in ${minutes} minutes. ` +
    'If you did not ask for it, ignore this message.');
}
function stubAdapter({log = console.log, production = process.env.NODE_ENV === 'production' || process.env.COOKIE_SECURE === '1' || !!process.env.RAILWAY_ENVIRONMENT} = {}) {
  const outbox = [];
  return {
    name: 'stub',
    outbox,
    async send(delivery) {
      if (production) throw new Error('Email delivery is not configured.');
      outbox.push(delivery);
      if (outbox.length > 50) outbox.shift();
      log(`[delivery:stub] ${delivery.channel} to ${delivery.to}: ${message(delivery)}`);
    },
    async sendNotice(notice) {
      if (production) throw new Error('Email delivery is not configured.');
      outbox.push({channel:'email', kind:'notice', ...notice});
      if (outbox.length > 50) outbox.shift();
      log(`[delivery:stub] notice to ${notice.to}: ${notice.subject}`);
    }
  };
}

function resendAdapter({
  apiKey = process.env.RESEND_API_KEY?.trim(),
  from = process.env.RESEND_FROM?.trim() || 'GharSahyogi <no-reply@gharsahyogi.in>',
  request = fetch
} = {}) {
  if (!apiKey) throw new Error('RESEND_API_KEY is required for Resend delivery.');
  async function email(to, subject, text) {
    // Resend accepts display names. Account addresses must be single, bare mailboxes.
    if (!/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(to)) throw new Error('Invalid recipient.');
    const response = await request('https://api.resend.com/emails', {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
      headers: { Authorization: 'Bearer ' + apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({from, to: [to], subject, text})
    }).catch(() => { throw new Error('Resend request failed.'); });
    const receipt = await response.json().catch(() => null);
    if (!response.ok) throw new Error(`Resend rejected the email (HTTP ${response.status}).`);
    if (typeof receipt?.id !== 'string' || !receipt.id) throw new Error('Resend did not confirm the send.');
  }
  return {
    name: 'resend',
    send({to, purpose, code, minutes, language}) {
      return email(to, sayIn(language)(subjects[purpose]), message({purpose, code, minutes, language}));
    },
    sendNotice({to, subject, text}) { return email(to, subject, text); }
  };
}

const adapters = { stub: stubAdapter, resend: resendAdapter };
export function createDelivery({provider = process.env.DELIVERY_PROVIDER || (process.env.RESEND_API_KEY ? 'resend' : 'stub'), ...options} = {}) {
  const adapter = adapters[provider];
  if (!Object.hasOwn(adapters, provider)) throw new Error(`Unknown DELIVERY_PROVIDER "${provider}". Available: ${Object.keys(adapters).join(', ')}.`);
  return adapter(options);
}
