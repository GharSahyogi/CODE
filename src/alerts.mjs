// Emails the team when something breaks. Alerts carry where and what failed, never request bodies.
const hour = 3_600_000;
export const alertsPerHour = 10;

export const redact = text => String(text ?? '')
  .replace(/[^\s@<>"',;]+@[^\s@<>"',;]+/g, '[email]')
  .replace(/\b[a-f0-9]{24,}\b/gi, '[token]')
  .replace(/\d{6,}/g, '[number]')
  .slice(0, 300);

export function createAlerts({delivery, to = process.env.ALERT_EMAIL?.trim(), now = Date.now, log = console.error} = {}) {
  const seen = new Map();
  let recent = [];
  // Never throws: a failing alert must not break the request or job that raised it.
  return async function report(error, where) {
    log(`[${where}]`, error);
    if (!to) return false;
    const time = now();
    const frames = String(error?.stack ?? '').split('\n').filter(line => /^\s+at /.test(line)).slice(0, 6).map(line => line.trim());
    const key = [where, error?.name, frames[0]].join('|');
    for (const [name, item] of seen) if (item.until <= time && !item.repeats) seen.delete(name);
    const known = seen.get(key);
    if (known && known.until > time) { known.repeats++; return false; }
    recent = recent.filter(sent => sent > time - hour);
    if (recent.length >= alertsPerHour) return false;
    recent.push(time);
    seen.set(key, {until:time + hour, repeats:0});
    try {
      await delivery.sendNotice({to, subject:`GharSahyogi problem: ${where}`.slice(0, 120), text:[
        `Where: ${where}`,
        `When: ${new Date(time).toLocaleString('en-IN', {timeZone:'Asia/Kolkata'})} IST`,
        `What: ${error?.name ?? 'Error'}: ${redact(error?.message ?? error)}`,
        ...(known?.repeats ? [`It happened ${known.repeats} more times since the last email.`] : []),
        '', ...frames, '', 'The same problem is emailed at most once an hour. The server log has the full history.'
      ].join('\n')});
      return true;
    } catch (failure) {
      log('[alert email]', failure?.message);
      return false;
    }
  };
}
