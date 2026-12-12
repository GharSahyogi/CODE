// Provider-agnostic delivery of one-time codes. No provider is selected yet
// (docs/OPEN_DECISIONS.md), so the only adapter is a stub. A real adapter only
// needs `async send({channel, to, purpose, code})` and an entry in `adapters`.
const purposes = {
  password_reset: 'reset your GharSahyogi password',
  email_verification: 'verify your GharSahyogi email address'
};
export function message({purpose, code, minutes}) {
  return `Your code to ${purposes[purpose]} is ${code}. It expires in ${minutes} minutes. ` +
    'If you did not ask for it, ignore this message.';
}
function stubAdapter({log = console.log, production = process.env.NODE_ENV === 'production'} = {}) {
  const outbox = [];
  return {
    name: 'stub',
    outbox,
    async send(delivery) {
      outbox.push(delivery);
      if (outbox.length > 50) outbox.shift();
      // Never print codes where real people could be waiting on them.
      log(production
        ? `[delivery:stub] ${delivery.purpose} code not sent to ${delivery.channel}: no delivery provider is configured.`
        : `[delivery:stub] ${delivery.channel} to ${delivery.to}: ${message(delivery)}`);
    }
  };
}
const adapters = { stub: stubAdapter };
export function createDelivery({provider = process.env.DELIVERY_PROVIDER || 'stub', ...options} = {}) {
  const adapter = adapters[provider];
  if (!adapter) throw new Error(`Unknown DELIVERY_PROVIDER "${provider}". Available: ${Object.keys(adapters).join(', ')}.`);
  return adapter(options);
}
