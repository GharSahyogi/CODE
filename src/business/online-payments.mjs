// Online payment, switched off until a provider is chosen and PAYMENT_PROVIDER is set. A real provider needs an
// adapter with the same two functions as the test one below. A payment counts only when the provider's signed
// message arrives: nothing is ever granted because a browser came back from a payment page.
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { requireRole } from '../auth.mjs';
import { fail } from '../http.mjs';
import { paise } from '../money.mjs';
import { notifier } from '../notifications.mjs';
import { integer } from '../validation.mjs';
import { issueReceipt } from './agreements.mjs';
import { indiaDate } from '../../public/agreement-terms.js';

const adapters = {
  // For tests and local development only.
  test(env) {
    if (env.COOKIE_SECURE === '1' || env.RAILWAY_ENVIRONMENT || env.NODE_ENV === 'production') throw new Error('The test payment provider cannot run on the live site.');
    const secret = env.PAYMENT_WEBHOOK_SECRET || 'local-test-secret';
    return {
      name:'test',
      createOrder: async ({ amount }) => ({ id:'test_' + randomBytes(8).toString('hex'), amount }),
      // Returns {id, order, amount} for a payment, null for messages that don't matter, or throws if the signature is wrong.
      read(raw, headers) {
        const given = Buffer.from(String(headers['x-signature'] ?? ''));
        const expected = Buffer.from(createHmac('sha256', secret).update(raw).digest('hex'));
        if (given.length !== expected.length || !timingSafeEqual(given, expected)) fail(401, 'Signature does not match.');
        const event = JSON.parse(raw);
        return event.type === 'paid' ? { id:String(event.id), order:String(event.order), amount:Number(event.amount) } : null;
      }
    };
  }
};
export function paymentProvider(env = process.env) {
  const name = env.PAYMENT_PROVIDER?.trim();
  if (!name) return null;
  if (!Object.hasOwn(adapters, name)) throw new Error(`Unknown PAYMENT_PROVIDER "${name}".`);
  return adapters[name](env);
}

export function onlinePaymentRoutes(deps) {
  const { get, run, transaction, payments:provider, now = Date.now } = deps;
  return {
    'POST /api/payments/online': async ({ body, user }) => {
      requireRole(user, 'family');
      if (!provider) fail(409, 'Online payment isn’t available yet.');
      const agreement = get("SELECT * FROM agreements WHERE id=? AND family_id=? AND status='active'", integer(body, 'agreement', Number.MAX_SAFE_INTEGER), user.id);
      if (!agreement) fail(404, 'Agreement unavailable.');
      const amount = paise(body, 'amount');
      if (amount < 100) fail(400, 'Enter an amount of at least ₹1.');
      const order = await provider.createOrder({ amount, reference:'agreement-' + agreement.id });
      transaction(() => run(`INSERT INTO payment_orders(provider,provider_order,agreement_id,amount_paise,created_at) VALUES (?,?,?,?,?)`, provider.name, order.id, agreement.id, amount, now()));
      return { order:order.id, amount };
    }
  };
}

// Handles the provider's signed message. The raw body is needed because the signature covers its exact bytes.
export function paymentWebhook(deps) {
  const { get, run, transaction, audit, payments:provider, now = Date.now } = deps;
  const notices = notifier(deps);
  return function webhook(raw, headers) {
    if (!provider) fail(404, 'Page unavailable.');
    let event;
    try { event = provider.read(raw, headers); }
    catch (error) { throw error.status ? error : Object.assign(new Error('Unreadable message.'), { status:400 }); }
    if (!event) return { ok:true };
    transaction(() => {
      // Providers repeat messages until they get an answer. Each one counts once.
      if (!run('INSERT OR IGNORE INTO payment_events(provider,event_id,received_at) VALUES (?,?,?)', provider.name, event.id, now()).changes) return;
      const order = get('SELECT o.*,a.family_id FROM payment_orders o JOIN agreements a ON a.id=o.agreement_id WHERE o.provider=? AND o.provider_order=?', provider.name, event.order);
      if (!order) fail(404, 'Unknown order.');
      if (order.paid_at) return;
      if (event.amount !== order.amount_paise) fail(409, 'The amount does not match the order.');
      run('UPDATE payment_orders SET paid_at=? WHERE id=?', now(), order.id);
      const id = Number(run(`INSERT INTO payments(agreement_id,kind,status,method,amount_paise,reference,paid_on,created_by,created_at) VALUES (?,'payment','reported','online',?,?,?,?,?)`,
        order.agreement_id, order.amount_paise, event.order, indiaDate(now()), order.family_id, now()).lastInsertRowid);
      issueReceipt(deps, id, null, now());
      audit(order.family_id, 'payment_recorded', id);
      notices.notify(order.family_id, 'payment_recorded', id);
    });
    return { ok:true };
  };
}
