// Records every required check for a professional in tests and browser checks.
import { checks } from '../public/checks.js';
export async function passChecks(post, id) {
  const issued = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
  for (const check of checks) await post('admin/check', {id, kind:check.id, outcome:'passed', method:check.methods[0], ...(check.days ? {issued} : {})});
}
