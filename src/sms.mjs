// Sends one-time codes by text. Off until a provider's keys are set. Only Indian numbers: texts abroad cost far more,
// and invite people who make money from sending them.
function msg91({ key, template, request = fetch }) {
  return {
    name:'msg91',
    async send({ phone, code, minutes }) {
      const url = new URL('https://control.msg91.com/api/v5/otp');
      // realTimeResponse makes MSG91 report a wrong template or key now instead of after accepting the request.
      url.search = new URLSearchParams({ template_id:template, mobile:phone.slice(1), otp:code, otp_expiry:String(minutes), realTimeResponse:'1' });
      const response = await request(url, { method:'POST', redirect:'error', signal:AbortSignal.timeout(8000), headers:{ authkey:key, 'Content-Type':'application/json' }, body:'{}' })
        .catch(() => { throw new Error('MSG91 request failed.'); });
      // It answers 200 for most mistakes, so the body decides.
      const receipt = await response.json().catch(() => null);
      if (!response.ok || receipt?.type !== 'success') throw new Error(`MSG91 did not send the text (HTTP ${response.status}).`);
    }
  };
}
const outbox = [];
const stub = { name:'stub', outbox, async send(text) { outbox.push(text); if (outbox.length > 50) outbox.shift(); console.log(`[delivery:stub] sms to ${text.phone}: ${text.code}`); } };

// null when texts are not set up.
export function smsProvider(env = process.env) {
  const live = env.NODE_ENV === 'production' || env.COOKIE_SECURE === '1' || env.RAILWAY_ENVIRONMENT;
  if (env.SMS_PROVIDER === 'stub' && !live) return stub;
  const key = env.MSG91_AUTH_KEY?.trim();
  const template = env.MSG91_TEMPLATE_ID?.trim();
  return key && template ? msg91({ key, template }) : null;
}
