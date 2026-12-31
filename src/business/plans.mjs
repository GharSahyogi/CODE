// Plans the founder writes and publishes. Families see only published ones. An agreement copies the plan's terms,
// so changing a plan never changes what an existing family agreed to.
import { requireRole } from '../auth.mjs';
import { fail } from '../http.mjs';
import { category, field, integer, recordId } from '../validation.mjs';
import { paise } from '../money.mjs';
import { notifier } from '../notifications.mjs';
import { tellWaiting } from './open-areas.mjs';

export const periods = ['visit', 'week', 'month'];
const optional = (body, name, max, label) => {
  if (body[name] === '' || body[name] == null) return null;
  if (!/^\d{1,4}$/.test(String(body[name])) || Number(body[name]) < 1 || Number(body[name]) > max) fail(400, `${label}: enter a number from 1 to ${max}, or leave it empty.`);
  return Number(body[name]);
};
// Shared by plans and agreements.
export function readTerms(body) {
  if (!periods.includes(body.period)) fail(400, 'Choose whether the price is per visit, week or month.');
  const price = paise(body, 'price');
  if (price < 100) fail(400, 'Enter a price of at least ₹1.');
  const includes = listed(field(body, 'includes', 1200, true));
  const months = optional(body, 'months', 12, 'Months covered by one price');
  if (months !== null && (months < 2 || body.period !== 'month')) fail(400, 'One price can cover 2 to 12 months. Choose Month, or leave the number of months empty.');
  return { price_paise:price, period:body.period, months, includes, visits:optional(body, 'visits', 60, 'Visits'),
    visit_minutes:optional(body, 'visit_minutes', 1440, 'Minutes per visit'), notice_days:optional(body, 'notice_days', 90, 'Days of notice') };
}
// The plan a request was made for, as it was that day. r is the request. Requests from before this was kept use the plan's name now.
export const chosenPlan = `coalesce(json_extract(r.plan_terms,'$.name'),(SELECT p.name FROM plans p WHERE p.id=r.plan_id)) AS plan_name,json_extract(r.plan_terms,'$.price_paise') AS plan_price_paise,json_extract(r.plan_terms,'$.months') AS plan_months`;
// hindi: the team's own Hindi where it has written some. Each part that it hasn't stays in English.
const words = (name, hindi) => hindi ? `coalesce(nullif(${name}_hi,''),${name}) AS ${name}` : name;
export const publishedPlans = (all, hindi = false) => all(`SELECT id,revision,category,${words('name', hindi)},${words('summary', hindi)},${words('includes', hindi)},${words('kind', hindi)},visits,visit_minutes,price_paise,period,months,notice_days
  FROM plans WHERE status='published' ORDER BY category,price_paise,id`);
const listed = text => text.split('\n').map(line => line.trim().replace(/^-\s*/, '')).filter(Boolean).slice(0, 12).join('\n');

export function planRoutes(deps) {
  const { get, all, run, transaction, audit, now = Date.now } = deps;
  const notices = notifier(deps);
  return {
    'POST /api/admin/plans': ({ user }) => {
      requireRole(user, 'admin');
      return { plans: all(`SELECT p.*,(SELECT count(*) FROM agreements a WHERE a.plan_id=p.id AND a.status='active') AS agreements
        FROM plans p ORDER BY p.status='retired',p.category,p.id`) };
    },
    'POST /api/admin/plans/save': ({ body, user }) => {
      requireRole(user, 'admin');
      const service = category(body);
      const name = field(body, 'name', 80);
      const summary = field(body, 'summary', 200, true);
      const terms = readTerms(body);
      // A single visit is over when it ends, so there is nothing to give notice on.
      if (terms.period === 'visit') terms.notice_days = null;
      const hindi = [field(body, 'name_hi', 80, true), field(body, 'summary_hi', 200, true), listed(field(body, 'includes_hi', 1200, true)), field(body, 'kind', 60, true), field(body, 'kind_hi', 60, true)];
      const id = body.id === undefined || body.id === '' ? null : recordId(body);
      transaction(() => {
        if (id) {
          const plan = get('SELECT * FROM plans WHERE id=?', id);
          if (!plan) fail(404, 'Plan unavailable.');
          if (plan.revision !== integer(body, 'revision', 1_000_000)) fail(409, 'Someone else changed this plan. Refresh before saving.');
          run(`UPDATE plans SET category=?,name=?,summary=?,includes=?,visits=?,visit_minutes=?,price_paise=?,period=?,months=?,notice_days=?,name_hi=?,summary_hi=?,includes_hi=?,kind=?,kind_hi=?,revision=revision+1,updated_at=? WHERE id=?`,
            service, name, summary, terms.includes, terms.visits, terms.visit_minutes, terms.price_paise, terms.period, terms.months, terms.notice_days, ...hindi, now(), id);
        } else {
          run(`INSERT INTO plans(category,name,summary,includes,visits,visit_minutes,price_paise,period,months,notice_days,name_hi,summary_hi,includes_hi,kind,kind_hi,status,revision,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'draft',1,?)`,
            service, name, summary, terms.includes, terms.visits, terms.visit_minutes, terms.price_paise, terms.period, terms.months, terms.notice_days, ...hindi, now());
        }
        audit(user.id, 'plan_saved', id ?? Number(get('SELECT max(id) AS id FROM plans').id));
      });
    },
    'POST /api/admin/plans/status': ({ body, user }) => {
      requireRole(user, 'admin');
      const id = recordId(body);
      if (!['published', 'draft', 'retired'].includes(body.status)) fail(400, 'Choose publish, hide or retire.');
      transaction(() => {
        const plan = get('SELECT * FROM plans WHERE id=?', id);
        if (!plan) fail(404, 'Plan unavailable.');
        if (body.status === 'published' && plan.revision !== integer(body, 'revision', 1_000_000)) fail(409, 'This plan changed. Read it again before publishing.');
        run('UPDATE plans SET status=?,updated_at=? WHERE id=?', body.status, now(), id);
        if (body.status === 'published') tellWaiting(deps, notices, now());
        audit(user.id, 'plan_' + body.status, id);
      });
    }
  };
}
