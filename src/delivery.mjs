const purposes = {
  password_reset: 'reset your GharSahyogi password',
  email_verification: 'verify your GharSahyogi email address'
};
export function message({purpose, code, minutes}) {
  return `Your code to ${purposes[purpose]} is ${code}. It expires in ${minutes} minutes. ` +
    'If you did not ask for it, ignore this message.';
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
    }
  };
}

function kulaAdapter({
  apiKey = process.env.KULA_API_KEY?.trim(),
  from = process.env.KULA_FROM?.trim() || 'GharSahyogi <no-reply@gharsahyogi.in>',
  request = fetch
} = {}) {
  if (!apiKey) throw new Error('KULA_API_KEY is required for Kula delivery.');
  return {
    name: 'kula',
    async send({to, purpose, code, minutes}) {
      // Kula accepts display names. Account addresses must be single, bare mailboxes.
      if (!/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(to)) throw new Error('Invalid recipient.');
      const subject = purpose === 'password_reset'
        ? 'Reset your GharSahyogi password' : 'Verify your GharSahyogi email address';
      const response = await request('https://api.kulamail.com/v1/emails', {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
        headers: { Authorization: 'Bearer ' + apiKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({from, to, subject, text: message({purpose, code, minutes}),
          track: {opens: false, clicks: false}})
      }).catch(() => { throw new Error('Kula request failed.'); });
      await response.body?.cancel();
      if (!response.ok) throw new Error(`Kula rejected the email (HTTP ${response.status}).`);
    }
  };
}

const adapters = { stub: stubAdapter, kula: kulaAdapter };
export function createDelivery({provider = process.env.DELIVERY_PROVIDER || (process.env.KULA_API_KEY ? 'kula' : 'stub'), ...options} = {}) {
  const adapter = adapters[provider];
  if (!Object.hasOwn(adapters, provider)) throw new Error(`Unknown DELIVERY_PROVIDER "${provider}". Available: ${Object.keys(adapters).join(', ')}.`);
  return adapter(options);
}
